"use server";

import { ObjectId } from "mongodb";
import { refresh, revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { signIn as naSignIn, signOut as naSignOut } from "@/auth";
import { getSessionUser } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { passwordProblem } from "@/lib/passwordRules";
import { issueAuthToken } from "@/lib/authTokens";
import { NO_PHOTO } from "@/lib/avatar";
import { COUNTRIES, INDIAN_STATES } from "@/lib/regions";
import { isHostedImage, signUpload, uploadImage } from "@/lib/cloudinary";
import { collections, connect } from "@/lib/db";
import { DEFAULT_BEAT_CONFIG, DEFAULT_BEAT_DATA } from "@/lib/authorBeats";
import { deliverLetterNow } from "@/lib/delivery";
import {
  sendContactInboxEmail,
  sendNewsletterConfirmEmail,
  sendPasswordChangedEmail,
  sendVerificationEmail,
  sendWelcomeEmail,
} from "@/lib/email";
import { EMAIL_FORMATS, NEWSLETTERS } from "@/lib/newsletters";
import { normalizeFormatId, normalizeFormatList } from "@/lib/newsletterFormats";
import { PLANS } from "@/lib/plans";
import { isEditorial, type Role } from "@/lib/roles";
import { configuredPaymentProvider } from "@/lib/paymentProvider";
import { initiatePayment } from "@/lib/paymentProviderService";
import { safeInternalPath } from "@/lib/paymentStatus";
import { clearReadHistory, recordRead, recordView, toggleBookmark } from "@/lib/reading";
import { sanitizeLayoutInput, type LayoutBlock, type PageLayoutSlug } from "@/lib/layouts";
import {
  deleteArticle,
  deleteCategory,
  fetchArticles,
  fetchPicksArticles,
  fetchSectionBundle,
  fetchSectionTree,
  insertArticle,
  insertCategory,
  insertLocation,
  insertSeries,
  insertSubscriber,
  moveCategory,
  resetLayoutConfig,
  resetPageLayoutConfig,
  saveEditorsPicksConfig,
  saveLayoutConfig,
  savePageLayoutConfig,
  searchArticles as searchArticleDocs,
  setNewsletterSubscription,
  setSubscriberFormat,
  setSubscriberLetterTime,
  setSubscriberSendTime,
  setCategoryStatus,
  setLocationStatus,
  setSeriesStatus,
  updateArticle,
  updateCategory,
  updateLocation,
  updateSeries,
  type CategoryInput,
} from "@/lib/queries";
import type { ArticleInput } from "@/lib/queries";
import { enqueueJob } from "@/lib/notifications/engine";
import { sanitizeNotifySpec } from "@/lib/notifications/publishNotify";
import type { Section } from "@/lib/api";
import {
  cancelAiGeneration,
  generateAiDraft,
  getAiGeneration,
  getAiGenerationProgress,
  saveAiModel,
  saveAiSettings,
  type AiGeneration,
  type AiGenerationProgress,
  type AiGenerationOptions,
} from "@/lib/ai";
import {
  addStoryEditorialNote,
  confirmStoryBreaking,
  createDiscoverySource,
  dismissStoryCluster,
  findDiscoveryStoryImages,
  getNewsroomNotificationPreference,
  markDiscoveryStoryConverted,
  mergeStoryClusters,
  runDiscoveryFetch,
  searchDiscoveryImages,
  selectDiscoveryImage,
  saveNewsroomNotificationPreference,
  saveNewsroomSettings,
  splitStoryCluster,
  setDiscoveryStoryImageStatus,
  testDiscoverySource,
  updateDiscoverySource,
  updateStoryAssignment,
  updateStoryEditorial,
  updateDiscoveryStoryStatus,
  type NewsroomSettings,
  type DiscoveryImageCandidate,
  type DiscoveryImageProvider,
  type DiscoveryStory,
  type FetchSummary,
  type NewsSource,
} from "@/lib/discovery";

export type { ArticleInput };
export type RelatedPick = { slug: string; title: string; sectionName: string };
export type FormState = {
  ok: boolean;
  message: string;
  errors?: Record<string, string>;
} | null;

function accountEmailError(accountEmail: string | undefined, submittedEmail: string) {
  if (!accountEmail) {
    return "Add an email address to your account before subscribing.";
  }
  if (submittedEmail !== accountEmail.trim().toLowerCase()) {
    return "Only your signed-up email can receive newsletters.";
  }
  return null;
}

export async function subscribe(_previous: FormState, formData: FormData): Promise<FormState> {
  const user = await getSessionUser();
  if (!user) {
    return { ok: false, message: "Sign in to subscribe to the Morning Briefing." };
  }
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const emailError = accountEmailError(user.email, email);
  if (emailError) return { ok: false, message: emailError };
  try {
    const result = await insertSubscriber(email, "briefing");
    if ("error" in result) {
      return { ok: false, message: result.error };
    }
    if (result.added) {
      try {
        await sendNewsletterConfirmEmail(email, "briefing");
      } catch {}
    }
    return {
      ok: true,
      message: "You're subscribed. The first briefing arrives tomorrow.",
    };
  } catch {
    return {
      ok: false,
      message: "Can't reach the news server. Try again shortly.",
    };
  }
}

// Server-side guard for newsletter-card subscriptions; guests are prompted to sign in.
export async function subscribeLetter(_previous: FormState, formData: FormData): Promise<FormState> {
  const user = await getSessionUser();
  if (!user) {
    return { ok: false, message: "Sign in to subscribe to newsletters." };
  }
  const letter = String(formData.get("letter") ?? "");
  const found = NEWSLETTERS.find((item) => item.id === letter);
  if (!found) {
    return { ok: false, message: "Pick a newsletter to subscribe to." };
  }
  if (found.premium) {
    return {
      ok: false,
      message: `${found.name} is a Premium edition — sign in and pick a plan to subscribe.`,
    };
  }
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const emailError = accountEmailError(user.email, email);
  if (emailError) return { ok: false, message: emailError };
  try {
    const result = await insertSubscriber(email, letter);
    if ("error" in result) {
      return { ok: false, message: result.error };
    }
    if (result.added) {
      try {
        await sendNewsletterConfirmEmail(email, letter);
      } catch {}
    }
    return { ok: true, message: `You're subscribed to ${found.name}.` };
  } catch {
    return {
      ok: false,
      message: "Can't reach the news server. Try again shortly.",
    };
  }
}

// Toggles one newsletter for the signed-in reader, keyed on their email.
export async function setNewsletter(
  letter: string,
  on: boolean,
): Promise<{ ok: true } | { error: string }> {
  const user = await getSessionUser();
  if (!user) return { error: "Sign in to manage newsletters." };
  if (!user.email) return { error: "Add an email address before managing newsletters." };
  const found = NEWSLETTERS.find((item) => item.id === letter);
  // Desk editions are a paid-plan perk; unsubscribing stays free for readers
  // who subscribed before their plan lapsed.
  if (on && found?.premium && user.plan !== "premium" && user.plan !== "premium-plus") {
    return { error: `${found.name} is a Premium edition — upgrade your plan to subscribe.` };
  }
  try {
    const result = await setNewsletterSubscription(user.email, letter, on);
    if ("error" in result) return result;
    if (result.added) {
      if (found) {
        try {
          await sendNewsletterConfirmEmail(user.email, letter);
        } catch {}
      }
    }
    return result;
  } catch {
    return { error: "Couldn't update your newsletters. Try again." };
  }
}

// Picks the reader's preferred email template. Premium formats require a paid
// plan — the same gate is enforced client-side, but this is the real check.
export async function chooseEmailFormat(
  letter: string,
  format: string,
): Promise<{ ok: true } | { error: string }> {
  const user = await getSessionUser();
  if (!user) return { error: "Sign in to choose a format." };
  if (!user.email) return { error: "Add an email address before choosing newsletter formats." };
  if (!NEWSLETTERS.some((item) => item.id === letter)) {
    return { error: "Unknown newsletter." };
  }
  const formatId = normalizeFormatId(format);
  const found = EMAIL_FORMATS.find((item) => item.id === formatId);
  if (!found) return { error: "Unknown format." };
  if (found.premium && user.plan !== "premium" && user.plan !== "premium-plus") {
    return { error: "That's a premium format — upgrade your plan to use it." };
  }
  try {
    // The newsletter's template decides which formats subscribers may pick —
    // the modal hides the rest, this is the real check.
    const { getTemplates } = await import("@/lib/deliveryEngine");
    const template = (await getTemplates().catch(() => [])).find((t) => t.id === letter);
    if (template && !normalizeFormatList(template.formats).includes(formatId)) {
      return { error: "That format isn't enabled for this newsletter." };
    }
    const result = await setSubscriberFormat(user.email, letter, formatId);
    if ("ok" in result) refresh();
    return result;
  } catch {
    return { error: "Couldn't save your format. Try again." };
  }
}

// Saves the reader's preferred delivery time for one newsletter. An empty
// time clears the override so the letter's own cadence stands alone again.
// `timeZone` is the reader's IANA zone, resolved by the browser.
export async function setLetterTime(
  letter: string,
  time: string,
  timeZone?: string,
): Promise<{ ok: true } | { error: string }> {
  const user = await getSessionUser();
  if (!user) return { error: "Sign in to set a delivery time." };
  if (!user.email) return { error: "Add an email address before setting delivery times." };
  if (!NEWSLETTERS.some((item) => item.id === letter)) {
    return { error: "Unknown newsletter." };
  }
  const value = String(time ?? "").trim();
  if (value && !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    return { error: "Pick a valid time." };
  }
  const zone = String(timeZone ?? "").trim();
  try {
    if (zone) new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return await setSubscriberLetterTime(user.email, letter, value || null, zone || undefined);
  } catch {
    return { error: "Couldn't save your time. Try again." };
  }
}

// One delivery time for every newsletter — the reader's own pick or an empty
// value to restore the default. Time is expressed in the browser's zone.
export async function setGlobalSendTime(
  time: string,
  timeZone?: string,
): Promise<{ ok: true } | { error: string }> {
  const user = await getSessionUser();
  if (!user) return { error: "Sign in to set a delivery time." };
  if (!user.email) return { error: "Add an email address before setting delivery times." };
  const value = String(time ?? "").trim();
  if (value && !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    return { error: "Pick a valid time." };
  }
  const zone = String(timeZone ?? "").trim();
  try {
    if (zone) new Intl.DateTimeFormat("en-US", { timeZone: zone });
    const result = await setSubscriberSendTime(user.email, value || null, zone || undefined);
    revalidatePath("/newsletters");
    return result;
  } catch {
    return { error: "Couldn't save your time. Try again." };
  }
}

// Legacy mandate statuses where automatic billing has stopped.
const TERMINAL_MANDATE = new Set(["CANCELLED", "COMPLETED", "EXPIRED"]);

// Saves the reader's chosen plan; signed-out readers go to sign in first.
// Paid plans must go through verified Cashfree checkout.
export async function choosePlan(formData: FormData): Promise<void> {
  const plan = String(formData.get("plan") ?? "");
  if (!PLANS.some((p) => p.id === plan)) return;
  if (plan !== "free") {
    redirect(`/subscribe/checkout?plan=${encodeURIComponent(plan)}`);
  }
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  // A legacy autopay mandate may still debit outside this application.
  const sub = user.subscription;
  if (
    PLANS.some((p) => p.id === user.plan && p.amount > 0) &&
    sub?.id &&
    !TERMINAL_MANDATE.has(sub.status ?? "")
  ) {
    redirect("/subscribe");
  }
  await connect();
  const update: Record<string, unknown> = { plan, planSince: new Date() };
  // A paid plan makes a reader a subscriber; editorial roles are untouched.
  if (!isEditorial(user.role)) update.role = plan === "free" ? "reader" : "subscriber";
  await collections.users.updateOne({ _id: new ObjectId(user.id) }, { $set: update });
  redirect("/subscribe");
}

export async function startSubscription(
  planId: string,
  returnPath?: string,
): Promise<{ sessionId: string; subscriptionId: string; mode: string } | { error: string }> {
  const user = await getSessionUser();
  if (!user) return { error: "Sign in to choose a plan." };
  if (!user.email || !user.emailVerifiedAt) {
    return { error: "Verify an email address in account security before starting a subscription." };
  }
  const plan = PLANS.find((item) => item.id === planId && item.amount > 0);
  if (!plan) return { error: "That plan can't be purchased online." };
  if (configuredPaymentProvider() !== "cashfree") {
    return { error: "Cashfree Autopay isn't the selected payment provider." };
  }
  try {
    const checkout = await initiatePayment("cashfree", {
      userId: user.id,
      planId: plan.id,
      returnPath: safeInternalPath(returnPath),
      customer: {
        name: user.name,
        email: user.email,
      },
    });
    if (checkout.provider !== "cashfree") {
      return { error: "Cashfree checkout is unavailable." };
    }
    return {
      sessionId: checkout.sessionId,
      subscriptionId: checkout.subscriptionId,
      mode: checkout.mode,
    };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Couldn't start the payment. Try again.",
    };
  }
}

export async function signIn(_previous: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!/^\S+@\S+\.\S+$/.test(email)) {
    return { ok: false, message: "", errors: { email: "Enter a valid email address." } };
  }
  try {
    await connect();
    const user = await collections.users.findOne({ email });
    if (!user) {
      return { ok: false, message: "", errors: { email: "No account uses this email yet." } };
    }
    if (!user.passwordHash) {
      return {
        ok: false,
        message: "",
        errors: { email: "This account uses Google sign-in. Continue with Google instead." },
      };
    }
    if (!(await verifyPassword(password, user.passwordHash))) {
      return { ok: false, message: "", errors: { password: "Incorrect password." } };
    }
    if (
      process.env.AUTH_EMAIL_VERIFICATION_ENABLED === "true"
      && user.emailVerificationRequired
      && !user.emailVerifiedAt
    ) {
      return {
        ok: false,
        message: "",
        errors: { email: "Please verify your email address before signing in." },
      };
    }
  } catch {
    return { ok: false, message: "Can't reach the news server. Try again shortly." };
  }
  // The actual sign-in happens client-side (next-auth/react) so the session
  // cookie is set on a real navigation — a server-action redirect leaves the
  // intercepted sign-in modal mounted.
  return { ok: true, message: "Signing you in…" };
}

export async function signInWithProvider(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  if (formData.get("provider") !== "apple") {
    const next = String(formData.get("next") ?? "");
    await naSignIn("google", {
      redirectTo: next.startsWith("/") && !next.startsWith("//") ? next : "/",
    });
    return null;
  }
  // Apple sign-in isn't configured yet, so the attempt is declined politely.
  return {
    ok: false,
    message: "Apple sign-in isn't connected yet. Until then, the daily briefing is free to everyone.",
  };
}

export async function signOutUser(): Promise<void> {
  await naSignOut({ redirectTo: "/" });
}

export async function signUp(_previous: FormState, formData: FormData): Promise<FormState> {
  const username = String(formData.get("username") ?? "").trim();
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  const errors: Record<string, string> = {};
  if (username.length < 2 || username.length > 20) {
    errors.username = "Username must be 2–20 characters.";
  } else if (!/^[A-Za-z0-9_.]+$/.test(username)) {
    errors.username = "Username can only use letters, numbers, dots and underscores.";
  }
  if (!/^\S+@\S+\.\S+$/.test(email)) {
    errors.email = "Enter a valid email address.";
  }
  const weakness = passwordProblem(password);
  if (weakness) {
    errors.password = weakness;
  }
  if (password !== confirm) {
    errors.confirm = "Passwords don't match.";
  }
  if (Object.keys(errors).length) {
    return { ok: false, message: "", errors };
  }
  let insertedId: ObjectId;
  try {
    await connect();
    const result = await collections.users.insertOne({
      email,
      username,
      name: username,
      passwordHash: await hashPassword(password),
      createdAt: new Date(),
      updatedAt: new Date(),
      role: "reader",
      beat: "general",
      secondaryBeats: [],
      beatConfig: DEFAULT_BEAT_CONFIG,
      beatData: DEFAULT_BEAT_DATA,
      emailVerificationRequired: true,
      sessionVersion: 0,
    });
    insertedId = result.insertedId;
  } catch (error) {
    const dup = (error as { code?: number; keyPattern?: Record<string, unknown> })?.code === 11000;
    if (dup) {
      const field = (error as { keyPattern?: Record<string, unknown> }).keyPattern;
      return field && "username" in field
        ? { ok: false, message: "", errors: { username: "That username is taken." } }
        : {
            ok: false,
            message: "",
            errors: { email: "An account with this email already exists. Sign in instead." },
          };
    }
    return {
      ok: false,
      message: "Can't reach the news server. Try again shortly.",
    };
  }
  try {
    const token = await issueAuthToken(
      insertedId,
      "email-verification",
      Number(process.env.AUTH_EMAIL_VERIFICATION_TTL_MINUTES ?? 1440),
    );
    await sendVerificationEmail(email, username, token);
  } catch (error) {
    console.error("[auth] Verification email could not be sent.", error);
  }
  return { ok: true, message: "Check your inbox to verify your email." };
}

// Changes the signed-in reader's password. Accounts created through Google
// have no password stored here, so there's nothing to change.
export async function changePassword(input: {
  current: string;
  next: string;
  confirm: string;
}): Promise<{ ok: true } | { ok: false; errors: Record<string, string> }> {
  const user = await getSessionUser();
  if (!user) return { ok: false, errors: { form: "Sign in to change your password." } };
  const current = String(input.current ?? "");
  const next = String(input.next ?? "");
  const confirm = String(input.confirm ?? "");

  const errors: Record<string, string> = {};
  if (!current) errors.current = "Enter your current password.";
  const weakness = passwordProblem(next);
  if (weakness) errors.next = weakness;
  if (next !== confirm) errors.confirm = "Passwords don't match.";
  if (!errors.next && current && next === current) {
    errors.next = "Choose a password different from your current one.";
  }
  if (Object.keys(errors).length) return { ok: false, errors };

  try {
    await connect();
    const _id = new ObjectId(user.id);
    const doc = await collections.users.findOne({
      _id,
    }, { projection: { passwordHash: 1, email: 1, name: 1 } });
    if (!doc?.passwordHash) {
      return {
        ok: false,
        errors: { form: "Your credentials are managed by your sign-in provider." },
      };
    }
    if (!(await verifyPassword(current, doc.passwordHash))) {
      return { ok: false, errors: { current: "Current password is incorrect." } };
    }
    await collections.users.updateOne(
      { _id },
      {
        $set: { passwordHash: await hashPassword(next), passwordChangedAt: new Date() },
        $inc: { sessionVersion: 1 },
      },
    );
    try {
      await sendPasswordChangedEmail(String(doc.email ?? ""), String(doc.name ?? ""));
    } catch (error) {
      console.error("[auth] Password changed, but the notification email could not be sent.", error);
    }
  } catch {
    return { ok: false, errors: { form: "Couldn't update your password. Try again." } };
  }
  return { ok: true };
}

// Admin manual send from the subscriber dashboard — fires one issue email
// for an address regardless of its cadence schedule. A "skipped" result means
// Brevo isn't configured, so surface that instead of pretending it went out.
export async function sendLetterNow(
  email: string,
  letter: string,
): Promise<{ ok: true } | { error: string }> {
  const user = await getSessionUser();
  if (user?.role !== "admin") return { error: "Only admins can send newsletters." };
  try {
    const result = await deliverLetterNow(String(email ?? ""), String(letter ?? ""));
    if ("error" in result) return result;
    if (result.status === "failed") {
      return { error: "The mail provider rejected the send." };
    }
    if (result.status === "skipped") {
      return { error: "Email is off — BREVO_API_KEY isn't configured." };
    }
    return { ok: true };
  } catch {
    return { error: "Couldn't send the newsletter. Try again." };
  }
}

// Toggles a story in the signed-in reader's saved list. Guests get an error
// so the button can send them to sign-in instead.
export async function toggleSave(
  slug: string,
  section: string,
): Promise<{ saved: boolean } | { error: string }> {
  const user = await getSessionUser();
  if (!user) return { error: "Sign in to save stories." };
  try {
    return {
      saved: await toggleBookmark(new ObjectId(user.id), slug, section),
    };
  } catch {
    return { error: "Couldn't update your saved stories. Try again." };
  }
}

// Removes the signed-in reader's whole reading history. Called from the
// profile's Reading history tab after the reader confirms.
export async function clearReadingHistory(): Promise<{ ok: true } | { error: string }> {
  const user = await getSessionUser();
  if (!user) return { error: "Sign in to manage your reading history." };
  try {
    await clearReadHistory(new ObjectId(user.id));
    revalidatePath("/profile");
    return { ok: true };
  } catch {
    return { error: "Couldn't clear your reading history. Try again." };
  }
}

// Logs that the signed-in reader opened a story. No-ops for guests.
export async function markArticleRead(slug: string, section: string): Promise<void> {
  const user = await getSessionUser();
  try {
    await recordView(slug);
    if (user) await recordRead(new ObjectId(user.id), slug, section);
  } catch {}
}

export async function searchArticles(query: string): Promise<RelatedPick[]> {
  try {
    return await searchArticleDocs(String(query ?? ""));
  } catch {
    return [];
  }
}

// Legacy entry points kept for older callers — they now route through the
// approval workflow: admins may still publish directly (audited), everyone
// else's stories go into the review queue.
export async function createArticle(input: ArticleInput): Promise<{ message: string } | void> {
  const user = await getSessionUser();
  if (!user || !isEditorial(user.role)) {
    return { message: "Only editorial staff can publish stories." };
  }
  return saveStory(input, user.role === "admin" ? "publish" : "submit");
}

// Saves edits to a story the signed-in editor wrote. Ownership is checked in
// the service; live stories keep serving the approved version until the edit
// is reviewed (admins may still save live edits directly).
export async function updateStory(slug: string, input: ArticleInput): Promise<{ message: string } | void> {
  const user = await getSessionUser();
  if (!user || !isEditorial(user.role)) return { message: "Only editorial staff can edit stories." };
  return saveStoryEdits(slug, input, user.role === "admin" ? "publish" : "submit");
}

// Deletes a story the signed-in editor wrote, then returns to the front page.
export async function deleteStory(slug: string): Promise<{ message: string } | void> {
  const user = await getSessionUser();
  if (!user || !isEditorial(user.role)) return { message: "Only editorial staff can delete stories." };
  const result = await deleteArticle(slug, user.id);
  if ("error" in result) return { message: result.error };
  revalidatePath("/", "layout");
  redirect("/");
}

// Category management — the /admin/categories dashboard. Admins only, same
// gate as the subscriber dashboard. Every write passes the actor through for
// the taxonomy audit log.
export async function createCategory(
  input: CategoryInput,
): Promise<{ ok: true; id: string } | { error: string }> {
  const user = await getSessionUser();
  if (user?.role !== "admin") return { error: "Only admins can manage categories." };
  try {
    const result = await insertCategory(input, { id: user.id, email: user.email });
    if ("error" in result) return result;
    revalidatePath("/", "layout");
    return { ok: true, id: result.id };
  } catch {
    return { error: "Couldn't save the category. Try again." };
  }
}

export async function editCategory(
  id: string,
  input: CategoryInput,
): Promise<{ ok: true } | { error: string }> {
  const user = await getSessionUser();
  if (user?.role !== "admin") return { error: "Only admins can manage categories." };
  try {
    const result = await updateCategory(id, input, { id: user.id, email: user.email });
    if ("ok" in result) revalidatePath("/", "layout");
    return result;
  } catch {
    return { error: "Couldn't update the category. Try again." };
  }
}

export async function reorderCategory(
  id: string,
  direction: -1 | 1,
): Promise<{ ok: true } | { error: string }> {
  const user = await getSessionUser();
  if (user?.role !== "admin") return { error: "Only admins can manage categories." };
  try {
    const result = await moveCategory(id, direction, { id: user.id, email: user.email });
    if ("ok" in result) revalidatePath("/", "layout");
    return result;
  } catch {
    return { error: "Couldn't reorder categories. Try again." };
  }
}

export async function setCategoryFlags(
  id: string,
  flags: {
    active?: boolean;
    showInNav?: boolean;
    showInMegaMenu?: boolean;
    showOnHomepage?: boolean;
    showInFooter?: boolean;
    newsletter?: boolean;
    featured?: boolean;
    archived?: boolean;
  },
): Promise<{ ok: true } | { error: string }> {
  const user = await getSessionUser();
  if (user?.role !== "admin") return { error: "Only admins can manage categories." };
  try {
    const result = await setCategoryStatus(id, flags, { id: user.id, email: user.email });
    if ("ok" in result) revalidatePath("/", "layout");
    return result;
  } catch {
    return { error: "Couldn't update the category. Try again." };
  }
}

export async function removeCategory(id: string): Promise<{ ok: true } | { error: string }> {
  const user = await getSessionUser();
  if (user?.role !== "admin") return { error: "Only admins can manage categories." };
  try {
    const result = await deleteCategory(id, { id: user.id, email: user.email });
    if ("ok" in result) revalidatePath("/", "layout");
    return result;
  } catch {
    return { error: "Couldn't delete the category. Try again." };
  }
}

// Series management — editorial collections a story can be filed under.
export async function createSeries(
  input: import("@/lib/queries").SeriesInput,
): Promise<{ ok: true; id: string } | { error: string }> {
  const user = await getSessionUser();
  if (user?.role !== "admin") return { error: "Only admins can manage series." };
  try {
    const result = await insertSeries(input, { id: user.id, email: user.email });
    if ("error" in result) return result;
    revalidatePath("/", "layout");
    return { ok: true, id: result.id };
  } catch {
    return { error: "Couldn't save the series. Try again." };
  }
}

export async function editSeries(
  id: string,
  input: import("@/lib/queries").SeriesInput,
): Promise<{ ok: true } | { error: string }> {
  const user = await getSessionUser();
  if (user?.role !== "admin") return { error: "Only admins can manage series." };
  try {
    const result = await updateSeries(id, input, { id: user.id, email: user.email });
    if ("ok" in result) revalidatePath("/", "layout");
    return result;
  } catch {
    return { error: "Couldn't update the series. Try again." };
  }
}

export async function setSeriesActive(
  id: string,
  active: boolean,
): Promise<{ ok: true } | { error: string }> {
  const user = await getSessionUser();
  if (user?.role !== "admin") return { error: "Only admins can manage series." };
  try {
    const result = await setSeriesStatus(id, active, { id: user.id, email: user.email });
    if ("ok" in result) revalidatePath("/", "layout");
    return result;
  } catch {
    return { error: "Couldn't update the series. Try again." };
  }
}

// Managed locations — extra cities/districts admins add to the catalogue.
export async function createLocation(
  input: import("@/lib/queries").LocationInput,
): Promise<{ ok: true; id: string } | { error: string }> {
  const user = await getSessionUser();
  if (user?.role !== "admin") return { error: "Only admins can manage locations." };
  try {
    const result = await insertLocation(input, { id: user.id, email: user.email });
    if ("error" in result) return result;
    revalidatePath("/", "layout");
    return { ok: true, id: result.id };
  } catch {
    return { error: "Couldn't save the location. Try again." };
  }
}

export async function editLocation(
  id: string,
  input: import("@/lib/queries").LocationInput,
): Promise<{ ok: true } | { error: string }> {
  const user = await getSessionUser();
  if (user?.role !== "admin") return { error: "Only admins can manage locations." };
  try {
    const result = await updateLocation(id, input, { id: user.id, email: user.email });
    if ("ok" in result) revalidatePath("/", "layout");
    return result;
  } catch {
    return { error: "Couldn't update the location. Try again." };
  }
}

export async function setLocationActive(
  id: string,
  active: boolean,
): Promise<{ ok: true } | { error: string }> {
  const user = await getSessionUser();
  if (user?.role !== "admin") return { error: "Only admins can manage locations." };
  try {
    const result = await setLocationStatus(id, active, { id: user.id, email: user.email });
    if ("ok" in result) revalidatePath("/", "layout");
    return result;
  } catch {
    return { error: "Couldn't update the location. Try again." };
  }
}

// ── News discovery ─────────────────────────────────────────────────────────

const discoveryEditor = async () => {
  const user = await getSessionUser();
  if (!user || !isEditorial(user.role)) return null;
  return { id: user.id, name: user.name || user.email, role: user.role };
};

const imageSearchActor = async () => {
  const user = await getSessionUser();
  if (!user || !isEditorial(user.role)) return null;
  return { id: user.id, name: user.name || user.email, role: user.role };
};

const discoveryAdmin = async () => {
  const user = await getSessionUser();
  if (user?.role !== "admin") return null;
  return { id: user.id, name: user.name || user.email, role: user.role };
};

const discoveryMessage = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback;

export async function setDiscoveryStoryStatus(
  id: string,
  status: "new" | "saved" | "dismissed" | "duplicate",
  duplicateOf?: string,
): Promise<{ ok: true } | { error: string }> {
  const actor = await discoveryEditor();
  if (!actor) return { error: "Only editorial staff can triage discoveries." };
  try {
    await updateDiscoveryStoryStatus(id, status, actor, duplicateOf);
    refresh();
    return { ok: true };
  } catch (error) {
    return { error: discoveryMessage(error, "Couldn't update the story.") };
  }
}

export async function refreshDiscoverySources(): Promise<
  { ok: true; summary: FetchSummary } | { error: string }
> {
  const actor = await discoveryEditor();
  if (!actor) return { error: "Only editorial staff can refresh discovery feeds." };
  try {
    const summary = await runDiscoveryFetch(actor, "manual");
    refresh();
    return { ok: true, summary };
  } catch (error) {
    return { error: discoveryMessage(error, "Couldn't refresh the feeds.") };
  }
}

export async function saveNewsSource(input: {
  id?: string;
  name?: string;
  feedUrl?: string;
  homepageUrl?: string;
  enabled?: boolean;
  desk?: string;
  subsection?: string;
  fetchIntervalMinutes?: number;
  issuer?: string;
  officialAnnouncement?: boolean;
  credibilityScore?: number;
}): Promise<{ ok: true; source?: NewsSource } | { error: string }> {
  const actor = await discoveryAdmin();
  if (!actor) return { error: "Only admins can manage sources." };
  const payload = {
    name: String(input.name ?? "").trim(),
    feedUrl: String(input.feedUrl ?? "").trim(),
    homepageUrl: String(input.homepageUrl ?? "").trim(),
    enabled: Boolean(input.enabled ?? true),
    desk: String(input.desk ?? "").trim(),
    subsection: String(input.subsection ?? "").trim(),
    fetchIntervalMinutes: Number(input.fetchIntervalMinutes ?? 30),
    issuer: String(input.issuer ?? "").trim(),
    officialAnnouncement: Boolean(input.officialAnnouncement),
    credibilityScore: Number(input.credibilityScore ?? 50),
  };
  try {
    const result = input.id
      ? await updateDiscoverySource(input.id, payload, actor)
      : await createDiscoverySource(payload, actor);
    refresh();
    return { ok: true, source: result.source };
  } catch (error) {
    return { error: discoveryMessage(error, "Couldn't save the source.") };
  }
}

export async function setNewsSourceEnabled(
  id: string,
  enabled: boolean,
): Promise<{ ok: true } | { error: string }> {
  const actor = await discoveryAdmin();
  if (!actor) return { error: "Only admins can manage sources." };
  try {
    await updateDiscoverySource(id, { enabled }, actor);
    refresh();
    return { ok: true };
  } catch (error) {
    return { error: discoveryMessage(error, "Couldn't update the source.") };
  }
}

export async function testNewsSource(
  id: string,
): Promise<{ ok: true; feedTitle?: string; itemCount?: number } | { error: string }> {
  const actor = await discoveryAdmin();
  if (!actor) return { error: "Only admins can test sources." };
  try {
    const result = await testDiscoverySource(id, actor);
    refresh();
    if (!result.ok) return { error: result.error || "Source test failed." };
    return { ok: true, feedTitle: result.feedTitle, itemCount: result.itemCount };
  } catch (error) {
    return { error: discoveryMessage(error, "Couldn't test the source.") };
  }
}

export async function generateAiArticle(
  storyId: string,
  options: AiGenerationOptions,
  sourceIds?: string[],
): Promise<{ ok: true; generation: AiGeneration; reused: boolean } | { error: string }> {
  const actor = await discoveryEditor();
  if (!actor) return { error: "Only editorial staff can generate AI drafts." };
  try {
    const result = await generateAiDraft(String(storyId ?? ""), options, actor, sourceIds);
    revalidatePath("/admin/discovery", "page");
    revalidatePath("/admin/ai-settings", "page");
    return { ok: true, generation: result.generation, reused: result.reused };
  } catch (error) {
    return { error: discoveryMessage(error, "Couldn't generate the AI draft.") };
  }
}

export async function updateAiModel(
  model: string,
): Promise<{ ok: true } | { error: string }> {
  const actor = await discoveryAdmin();
  if (!actor) return { error: "Only admins can change AI settings." };
  try {
    await saveAiModel(String(model ?? ""), actor);
    revalidatePath("/admin/ai-settings", "page");
    return { ok: true };
  } catch (error) {
    return { error: discoveryMessage(error, "Couldn't update the AI model.") };
  }
}

export async function updateAiGenerationSettings(settings: {
  model?: string;
  fallbackModels?: string[];
  automaticFallback?: boolean;
  maxAttempts?: number;
  requestTimeoutMs?: number;
  dailyGenerationLimit?: number;
  maxOutputTokens?: number;
}): Promise<{ ok: true } | { error: string }> {
  const actor = await discoveryAdmin();
  if (!actor) return { error: "Only admins can change AI settings." };
  try {
    await saveAiSettings(settings, actor);
    revalidatePath("/admin/ai-settings", "page");
    return { ok: true };
  } catch (error) {
    return { error: discoveryMessage(error, "Couldn't update AI settings.") };
  }
}

export async function getAiArticleGenerationProgress(
  storyId: string,
): Promise<{ ok: true; generation: AiGenerationProgress | null } | { error: string }> {
  const actor = await discoveryEditor();
  if (!actor) return { error: "Only editorial staff can check AI generation progress." };
  try {
    const result = await getAiGenerationProgress(String(storyId ?? ""), actor);
    return { ok: true, generation: result.generation };
  } catch (error) {
    return { error: discoveryMessage(error, "Couldn't load AI generation progress.") };
  }
}

export async function getAiArticleGenerationStatus(
  generationId: string,
): Promise<{
  ok: true;
  generation: Pick<AiGeneration, "id" | "status" | "stage" | "error">;
} | { error: string }> {
  const actor = await discoveryEditor();
  if (!actor) return { error: "Only editorial staff can check AI generation status." };
  try {
    const { generation } = await getAiGeneration(String(generationId ?? ""), actor);
    return {
      ok: true,
      generation: {
        id: generation.id,
        status: generation.status,
        stage: generation.stage,
        error: generation.error,
      },
    };
  } catch (error) {
    return { error: discoveryMessage(error, "Couldn't load AI generation status.") };
  }
}

export async function cancelAiArticleGeneration(
  generationId: string,
): Promise<{ ok: true; cancelled: boolean } | { error: string }> {
  const actor = await discoveryEditor();
  if (!actor) return { error: "Only editorial staff can cancel AI generation." };
  try {
    const result = await cancelAiGeneration(String(generationId ?? ""), actor);
    return { ok: true, cancelled: result.cancelled };
  } catch (error) {
    return { error: discoveryMessage(error, "Couldn't cancel the AI generation.") };
  }
}

export async function assignDiscoveryStory(
  clusterId: string,
  userId: string,
): Promise<{ ok: true } | { error: string }> {
  const actor = await discoveryEditor();
  if (!actor) return { error: "Only editorial staff can assign stories." };
  try {
    await updateStoryAssignment(clusterId, userId, actor);
    revalidatePath("/admin/discovery", "page");
    return { ok: true };
  } catch (error) {
    return { error: discoveryMessage(error, "Couldn't assign the story.") };
  }
}

export async function markDiscoveryBreaking(
  clusterId: string,
  confirmed: boolean,
): Promise<{ ok: true } | { error: string }> {
  const actor = await discoveryEditor();
  if (!actor) return { error: "Only editorial staff can confirm breaking coverage." };
  try {
    await confirmStoryBreaking(clusterId, confirmed, actor);
    revalidatePath("/admin/discovery", "page");
    return { ok: true };
  } catch (error) {
    return { error: discoveryMessage(error, "Couldn't update breaking status.") };
  }
}

export async function dismissDiscoveryCluster(clusterId: string): Promise<{ ok: true } | { error: string }> {
  const actor = await discoveryEditor();
  if (!actor) return { error: "Only editorial staff can dismiss story clusters." };
  try {
    await dismissStoryCluster(clusterId, actor);
    revalidatePath("/admin/discovery", "page");
    return { ok: true };
  } catch (error) {
    return { error: discoveryMessage(error, "Couldn't dismiss the story cluster.") };
  }
}

export async function saveDiscoveryEditorial(
  clusterId: string,
  input: {
    verificationStatus: "unverified" | "partially-verified" | "verified";
    confirmedFacts: string[];
    unverifiedClaims: string[];
    editorialPriority: number;
  },
): Promise<{ ok: true } | { error: string }> {
  const actor = await discoveryEditor();
  if (!actor) return { error: "Only editorial staff can update editorial status." };
  try {
    await updateStoryEditorial(clusterId, input, actor);
    revalidatePath("/admin/discovery", "page");
    return { ok: true };
  } catch (error) {
    return { error: discoveryMessage(error, "Couldn't update verification details.") };
  }
}

export async function addDiscoveryEditorialNote(
  clusterId: string,
  note: string,
): Promise<{ ok: true } | { error: string }> {
  const actor = await discoveryEditor();
  if (!actor) return { error: "Only editorial staff can add editorial notes." };
  try {
    await addStoryEditorialNote(clusterId, note, actor);
    revalidatePath("/admin/discovery", "page");
    return { ok: true };
  } catch (error) {
    return { error: discoveryMessage(error, "Couldn't save the editorial note.") };
  }
}

export async function mergeDiscoveryClusters(
  clusterIds: string[],
): Promise<{ ok: true } | { error: string }> {
  const actor = await discoveryEditor();
  if (!actor) return { error: "Only editorial staff can merge clusters." };
  try {
    await mergeStoryClusters(clusterIds, actor);
    revalidatePath("/admin/discovery", "page");
    return { ok: true };
  } catch (error) {
    return { error: discoveryMessage(error, "Couldn't merge the clusters.") };
  }
}

export async function splitDiscoveryCluster(
  clusterId: string,
  articleIds: string[],
): Promise<{ ok: true } | { error: string }> {
  const actor = await discoveryEditor();
  if (!actor) return { error: "Only editorial staff can split clusters." };
  try {
    await splitStoryCluster(clusterId, articleIds, actor);
    revalidatePath("/admin/discovery", "page");
    return { ok: true };
  } catch (error) {
    return { error: discoveryMessage(error, "Couldn't split the cluster.") };
  }
}

export async function saveNewsroomConfiguration(
  settings: NewsroomSettings,
): Promise<{ ok: true } | { error: string }> {
  const actor = await discoveryAdmin();
  if (!actor) return { error: "Only admins can change newsroom settings." };
  try {
    await saveNewsroomSettings(settings, actor);
    revalidatePath("/admin/discovery", "page");
    revalidatePath("/admin/discovery/settings", "page");
    return { ok: true };
  } catch (error) {
    return { error: discoveryMessage(error, "Couldn't save newsroom settings.") };
  }
}

export async function newsroomNotificationPreference(): Promise<
  { ok: true; enabled: boolean } | { error: string }
> {
  const actor = await discoveryEditor();
  if (!actor) return { error: "Only editorial staff can manage newsroom alerts." };
  try {
    const preference = await getNewsroomNotificationPreference(actor);
    return { ok: true, enabled: preference.enabled };
  } catch (error) {
    return { error: discoveryMessage(error, "Couldn't load newsroom notification settings.") };
  }
}

export async function setNewsroomNotificationPreference(
  enabled: boolean,
): Promise<{ ok: true } | { error: string }> {
  const actor = await discoveryEditor();
  if (!actor) return { error: "Only editorial staff can manage newsroom alerts." };
  try {
    await saveNewsroomNotificationPreference(enabled, actor);
    return { ok: true };
  } catch (error) {
    return { error: discoveryMessage(error, "Couldn't save newsroom notification settings.") };
  }
}

// ── Feature-image discovery ────────────────────────────────────────────────

export async function findStoryImages(
  storyId: string,
): Promise<
  { ok: true; story: DiscoveryStory; keywords: string[]; providers: DiscoveryImageProvider[] } | { error: string }
> {
  const actor = await discoveryEditor();
  if (!actor) return { error: "Only editorial staff can find images." };
  try {
    const result = await findDiscoveryStoryImages(String(storyId ?? ""), actor);
    revalidatePath("/admin/discovery", "page");
    return { ok: true, ...result };
  } catch (error) {
    return { error: discoveryMessage(error, "Couldn't search for images.") };
  }
}

export async function updateStoryImageUsage(
  storyId: string,
  status: "unverified" | "cleared" | "rejected",
): Promise<{ ok: true; story: DiscoveryStory } | { error: string }> {
  const actor = await discoveryEditor();
  if (!actor) return { error: "Only editorial staff can update image rights." };
  try {
    const result = await setDiscoveryStoryImageStatus(String(storyId ?? ""), status, actor);
    revalidatePath("/admin/discovery", "page");
    return { ok: true, story: result.story };
  } catch (error) {
    return { error: discoveryMessage(error, "Couldn't update the image status.") };
  }
}

export async function searchFeatureImages(
  query: string,
): Promise<{ ok: true; providers: DiscoveryImageProvider[]; candidates: DiscoveryImageCandidate[] } | { error: string }> {
  const actor = await imageSearchActor();
  if (!actor) return { error: "Only editorial staff can search images." };
  try {
    const result = await searchDiscoveryImages(String(query ?? ""), actor);
    return { ok: true, providers: result.providers, candidates: result.candidates };
  } catch (error) {
    return { error: discoveryMessage(error, "Couldn't search for images.") };
  }
}

// Fires the provider's selection bookkeeping (e.g. Unsplash download ping).
export async function confirmImageSelection(input: {
  url?: string;
  provider?: string;
  downloadUrl?: string;
}): Promise<{ ok: true } | { error: string }> {
  const actor = await imageSearchActor();
  if (!actor) return { error: "Only editorial staff can select images." };
  try {
    await selectDiscoveryImage(input, actor);
    return { ok: true };
  } catch {
    return { ok: true };
  }
}

// Previously published/uploaded feature images — the picker's media library.
export async function fetchMediaLibrary(): Promise<
  | {
      ok: true;
      images: {
        url: string;
        title: string;
        slug: string;
        caption: string;
        credit: string;
        alt: string;
      }[];
    }
  | { error: string }
> {
  const user = await getSessionUser();
  if (!isEditorial(user?.role)) return { error: "Only editors can browse the media library." };
  try {
    await connect();
    const docs = await collections.articles
      .find(
        { image: { $type: "string", $ne: "" } },
        {
          projection: {
            title: 1,
            slug: 1,
            image: 1,
            imageAlt: 1,
            imageCaption: 1,
            imageCredit: 1,
            imageMeta: 1,
            updatedAt: 1,
          },
        },
      )
      .sort({ updatedAt: -1 })
      .limit(48)
      .toArray();
    return {
      ok: true,
      images: docs.map((doc) => ({
        url: String(doc.image ?? ""),
        title: String(doc.title ?? ""),
        slug: String(doc.slug ?? ""),
        caption: String(doc.imageCaption ?? ""),
        credit: String(doc.imageCredit ?? ""),
        alt: String(doc.imageAlt ?? ""),
      })),
    };
  } catch {
    return { error: "Couldn't load the media library." };
  }
}

// Signed params for uploading a story image straight from the browser, so the
// image never travels through the server action body (Next caps it at 4 MB).
export async function signArticleUpload() {
  const user = await getSessionUser();
  if (!isEditorial(user?.role)) return { message: "Only editors can upload story images." };
  return signUpload("gmi/articles") ?? { message: "Photo uploads aren't available right now." };
}

const AVATAR_FOLDER = "gmi/avatars";

// Signed params for uploading a profile photo straight from the browser.
export async function signAvatarUpload() {
  const user = await getSessionUser();
  if (!user) return { message: "Sign in to edit your profile." };
  return signUpload(AVATAR_FOLDER) ?? { message: "Photo uploads aren't available right now." };
}

// Updates the signed-in reader's display name and profile photo. `avatar`
// is a hosted URL from signAvatarUpload or a data URL for a new upload, an
// empty string to remove a custom photo (falls back to the Google one),
// NO_PHOTO to show the default avatar, or omitted to leave it alone.
export async function updateProfile(input: {
  name?: string;
  firstName?: string;
  lastName?: string;
  dob?: string;
  gender?: string;
  country?: string;
  state?: string;
  about?: string;
  avatar?: string;
}): Promise<{ message: string } | void> {
  const user = await getSessionUser();
  if (!user) return { message: "Sign in to edit your profile." };

  const name = String(input.name ?? "").trim();
  if (name.length < 2 || name.length > 80) {
    return { message: "Your display name needs to be 2–80 characters." };
  }

  const update: Record<string, unknown> = { name };
  const unset: Record<string, ""> = {};

  for (const key of ["firstName", "lastName"] as const) {
    if (typeof input[key] === "string") {
      const value = input[key].trim();
      if (value.length > 80) return { message: "Names can be up to 80 characters." };
      update[key] = value;
    }
  }

  if (typeof input.dob === "string") {
    const dob = input.dob.trim();
    if (!dob) {
      unset.dob = "";
    } else {
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(dob) ||
        dob < "1900-01-01" ||
        dob > new Date().toISOString().slice(0, 10)
      ) {
        return { message: "Enter a valid date of birth." };
      }
      update.dob = dob;
    }
  }

  if (typeof input.gender === "string") {
    if (!input.gender) {
      unset.gender = "";
    } else if (input.gender === "male" || input.gender === "female") {
      update.gender = input.gender;
    } else {
      return { message: "Choose a valid gender option." };
    }
  }

  if (typeof input.country === "string") {
    const country = input.country.trim();
    if (!COUNTRIES.includes(country)) return { message: "Choose a valid country." };
    update.country = country;

    const state = String(input.state ?? "").trim();
    if (!state) {
      unset.state = "";
    } else if (
      state.length > 80 ||
      (country === "India" && !INDIAN_STATES.includes(state))
    ) {
      return { message: "Choose a valid state." };
    } else {
      update.state = state;
    }
  }

  // Short "About" text is public: it feeds the reader profile and the
  // /author/[slug] page, so it's stored under profile.bio — never the login
  // document's private fields.
  if (typeof input.about === "string") {
    const about = input.about.trim();
    if (!about) {
      unset["profile.bio"] = "";
    } else if (about.length > 600) {
      return { message: "Keep your about text under 600 characters." };
    } else {
      update["profile.bio"] = about;
    }
  }

  if (typeof input.avatar === "string") {
    if (!input.avatar) {
      unset.avatar = "";
    } else if (input.avatar === NO_PHOTO) {
      update.avatar = NO_PHOTO;
    } else if (isHostedImage(input.avatar, AVATAR_FOLDER)) {
      update.avatar = input.avatar;
    } else {
      if (!/^data:image\//.test(input.avatar) || input.avatar.length > 6_000_000) {
        return { message: "Choose an image under ~4 MB." };
      }
      const uploaded = await uploadImage(input.avatar, AVATAR_FOLDER);
      if (!uploaded) return { message: "The photo couldn't be uploaded. Try again." };
      update.avatar = uploaded;
    }
  }

  try {
    await connect();
    await collections.users.updateOne(
      { _id: new ObjectId(user.id) },
      { $set: update, ...(Object.keys(unset).length ? { $unset: unset } : {}) },
    );
  } catch {
    return { message: "Couldn't save your profile. Try again." };
  }
}

// ── Section layout management ──────────────────────────────────────────────
// Admins and editors edit the block program of a section or subsection.

const layoutRole = (role?: string) => role === "admin";

const cleanSectionSlug = (value: unknown) =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .slice(0, 80);

// Resolves and validates the target scope against the live category tree.
async function layoutScope(
  sectionSlug: string,
  subsectionSlug: string | null,
): Promise<{ section: Section; subsectionSlug: string | null } | { error: string }> {
  const tree = await fetchSectionTree();
  const section = tree.find((item) => item.slug === sectionSlug);
  if (!section) return { error: "Unknown section." };
  if (subsectionSlug && !section.children?.some((child) => child.slug === subsectionSlug)) {
    return { error: "Unknown subsection." };
  }
  return { section, subsectionSlug };
}

const isPageLayoutSlug = (value: unknown): value is PageLayoutSlug =>
  value === "home" || value === "latest";

export async function savePageLayout(input: {
  page: PageLayoutSlug;
  blocks: unknown;
  collections: unknown;
}): Promise<{ ok: true } | { error: string }> {
  const user = await getSessionUser();
  if (!layoutRole(user?.role)) return { error: "Only admins can manage layouts." };
  if (!isPageLayoutSlug(input.page)) return { error: "Unknown page." };
  const clean = sanitizeLayoutInput({ blocks: input.blocks, collections: input.collections }, []);
  if ("error" in clean) return clean;
  if (clean.blocks.some((block) => block.sportsWidgetType)) {
    return { error: "Sports components are only available on the Sports section." };
  }
  if (input.page === "home" && clean.blocks.some((block) => !block.homepageBlockType)) {
    return { error: "Homepage blocks must use a supported homepage component." };
  }
  try {
    await savePageLayoutConfig(input.page, clean);
    revalidatePath(input.page === "home" ? "/" : "/latest");
    return { ok: true };
  } catch {
    return { error: "Couldn't save the page layout. Try again." };
  }
}

export async function resetPageLayout(input: {
  page: PageLayoutSlug;
}): Promise<{ ok: true } | { error: string }> {
  const user = await getSessionUser();
  if (!layoutRole(user?.role)) return { error: "Only admins can manage layouts." };
  if (!isPageLayoutSlug(input.page)) return { error: "Unknown page." };
  try {
    await resetPageLayoutConfig(input.page);
    revalidatePath(input.page === "home" ? "/" : "/latest");
    return { ok: true };
  } catch {
    return { error: "Couldn't reset the page layout. Try again." };
  }
}

export async function previewPageLayout(input: {
  page: PageLayoutSlug;
  blocks: unknown;
  collections: unknown;
  articleCount: number;
}): Promise<{ error: string } | { blocks: LayoutBlock[]; articles: Awaited<ReturnType<typeof fetchArticles>>["articles"] }> {
  const user = await getSessionUser();
  if (!layoutRole(user?.role)) return { error: "Only admins can manage layouts." };
  if (!isPageLayoutSlug(input.page)) return { error: "Unknown page." };
  const clean = sanitizeLayoutInput({ blocks: input.blocks, collections: input.collections }, []);
  if ("error" in clean) return clean;
  if (clean.blocks.some((block) => block.sportsWidgetType)) {
    return { error: "Sports components are only available on the Sports section." };
  }
  if (input.page === "home" && clean.blocks.some((block) => !block.homepageBlockType)) {
    return { error: "Homepage blocks must use a supported homepage component." };
  }
  const requestedCount = Number.isFinite(input.articleCount)
    ? Math.max(0, Math.min(24, Math.floor(input.articleCount)))
    : 6;
  try {
    const result = await fetchArticles({ limit: 24 });
    return { blocks: clean.blocks, articles: result.articles.slice(0, requestedCount) };
  } catch {
    return { error: "Couldn't load the preview." };
  }
}

export async function saveSectionLayout(input: {
  sectionSlug: string;
  subsectionSlug?: string | null;
  blocks: unknown;
  collections: unknown;
  sportsExplore?: unknown;
  heroBanner?: unknown;
}): Promise<{ ok: true } | { error: string }> {
  const user = await getSessionUser();
  if (!layoutRole(user?.role)) {
    return { error: "Only admins can manage layouts." };
  }
  const sectionSlug = cleanSectionSlug(input.sectionSlug);
  const subsectionSlug = input.subsectionSlug ? cleanSectionSlug(input.subsectionSlug) : null;
  const scope = await layoutScope(sectionSlug, subsectionSlug);
  if ("error" in scope) return scope;
  const validSubs = (scope.section.children ?? []).map((child) => child.slug);
  const clean = sanitizeLayoutInput(
    {
      blocks: input.blocks,
      collections: input.collections,
      sportsExplore: input.sportsExplore,
      heroBanner: input.heroBanner,
    },
    validSubs,
  );
  if ("error" in clean) return clean;
  if (sectionSlug !== "sports" && clean.blocks.some((block) => block.sportsWidgetType)) {
    return { error: "Sports components are only available on the Sports section." };
  }
  try {
    const result = await saveLayoutConfig(sectionSlug, subsectionSlug, clean);
    if ("ok" in result) {
      revalidatePath(`/${sectionSlug}`, "page");
      // A subsection override lives at /section/sub — revalidate it too.
      if (subsectionSlug) revalidatePath(`/${sectionSlug}/${subsectionSlug}`, "page");
    }
    return result;
  } catch {
    return { error: "Couldn't save the layout. Try again." };
  }
}

export async function resetSectionLayout(input: {
  sectionSlug: string;
  subsectionSlug?: string | null;
}): Promise<{ ok: true } | { error: string }> {
  const user = await getSessionUser();
  if (!layoutRole(user?.role)) {
    return { error: "Only admins can manage layouts." };
  }
  const sectionSlug = cleanSectionSlug(input.sectionSlug);
  const subsectionSlug = input.subsectionSlug ? cleanSectionSlug(input.subsectionSlug) : null;
  const scope = await layoutScope(sectionSlug, subsectionSlug);
  if ("error" in scope) return scope;
  try {
    const result = await resetLayoutConfig(sectionSlug, subsectionSlug);
    if ("ok" in result) {
      revalidatePath(`/${sectionSlug}`, "page");
      if (subsectionSlug) revalidatePath(`/${sectionSlug}/${subsectionSlug}`, "page");
    }
    return result;
  } catch {
    return { error: "Couldn't reset the layout. Try again." };
  }
}

// The resolved block program for the admin preview pane — same pipeline the
// public page uses, so what editors see is what readers get.
export async function previewSectionLayout(input: {
  sectionSlug: string;
  subsectionSlug?: string | null;
  blocks?: unknown;
  collections?: unknown;
  articleCount?: number;
}): Promise<{ error: string } | Awaited<ReturnType<typeof fetchSectionBundle>>> {
  const user = await getSessionUser();
  if (!layoutRole(user?.role)) return { error: "Only admins can manage layouts." };
  const sectionSlug = cleanSectionSlug(input.sectionSlug);
  const subsectionSlug = input.subsectionSlug ? cleanSectionSlug(input.subsectionSlug) : undefined;
  try {
    // A submitted draft is validated then resolved directly — the preview
    // shows exactly what saving would publish.
    if (input.blocks !== undefined) {
      const scope = await layoutScope(sectionSlug, subsectionSlug ?? null);
      if ("error" in scope) return scope;
      const validSubs = (scope.section.children ?? []).map((child) => child.slug);
      const clean = sanitizeLayoutInput(
        { blocks: input.blocks, collections: input.collections },
        validSubs,
      );
      if ("error" in clean) return clean;
      const bundle = await fetchSectionBundle({
        sectionSlug,
        subsectionSlug,
        page: 1,
        config: { sectionSlug, ...(subsectionSlug ? { subsectionSlug } : {}), ...clean },
      });
      if (!bundle || input.articleCount === undefined) return bundle;
      const count = Math.max(0, Math.min(24, Math.floor(input.articleCount)));
      return {
        ...bundle,
        blocks: bundle.blocks.map((entry) => ({ ...entry, articles: entry.articles.slice(0, count) })),
        feed: bundle.feed
          ? { ...bundle.feed, articles: bundle.feed.articles.slice(0, count) }
          : null,
      };
    }
    return await fetchSectionBundle({ sectionSlug, subsectionSlug, page: 1 });
  } catch {
    return { error: "Couldn't load the preview." };
  }
}

// ── Editor's picks management ──────────────────────────────────────────────
// Admins and editors maintain the hand-picked homepage strip. Only slugs and
// their order are stored — stories resolve live at render time.

const PICK_SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;

const cleanPickSlugs = (input: unknown): string[] =>
  [
    ...new Set(
      (Array.isArray(input) ? input : [])
        .map((slug) => String(slug).trim().toLowerCase())
        .filter((slug) => PICK_SLUG.test(slug)),
    ),
  ].slice(0, 12);

export async function saveEditorsPicks(input: {
  enabled: boolean;
  slugs: unknown;
}): Promise<{ ok: true } | { error: string }> {
  const user = await getSessionUser();
  if (!layoutRole(user?.role)) {
    return { error: "Only admins can manage editor's picks." };
  }
  try {
    await saveEditorsPicksConfig({ enabled: Boolean(input.enabled), slugs: cleanPickSlugs(input.slugs) });
    revalidatePath("/");
    revalidatePath("/editors-picks", "page");
    return { ok: true };
  } catch {
    return { error: "Couldn't save editor's picks. Try again." };
  }
}

// Resolves a draft slug list through the same published-only pipeline the
// homepage uses — scheduled or missing stories drop out of the preview too.
export async function previewEditorsPicks(
  slugs: unknown,
): Promise<{ error: string } | Awaited<ReturnType<typeof fetchPicksArticles>>> {
  const user = await getSessionUser();
  if (!layoutRole(user?.role)) {
    return { error: "Only admins can manage editor's picks." };
  }
  try {
    return await fetchPicksArticles(cleanPickSlugs(slugs));
  } catch {
    return { error: "Couldn't load the preview." };
  }
}

// ── Newsletter unsubscribe (public, token-authenticated) ───────────────────

// Validates the HMAC in the List-Unsubscribe link and removes the letter from
// that address's picks. No session needed — the signed link IS the auth.
export async function unsubscribeLetter(input: {
  email: string;
  letter: string;
  token: string;
}): Promise<{ ok: true; message: string } | { error: string }> {
  const email = String(input.email ?? "").trim().toLowerCase();
  const letter = String(input.letter ?? "").trim();
  const token = String(input.token ?? "");
  if (!email || !letter || !token) return { error: "This unsubscribe link is incomplete." };
  const { unsubscribeToken } = await import("@/lib/email");
  if (token !== unsubscribeToken(email, letter)) return { error: "This unsubscribe link is invalid." };
  try {
    const result = await setNewsletterSubscription(email, letter, false);
    if ("error" in result) return result;
    await collections.auditLog.insertOne({
      action: "unsubscribe",
      target: `${email}/${letter}`,
      detail: "Via List-Unsubscribe link.",
      at: new Date(),
    } as never);
    return { ok: true, message: "You're unsubscribed. No more emails from this newsletter." };
  } catch {
    return { error: "Couldn't unsubscribe right now — try again shortly." };
  }
}

// ── Newsletter delivery centre (admin/editor) ─────────────────────────────

const newsletterRole = (role?: string) => role === "admin";

async function recordAudit(user: { id: string; email?: string } | null, action: string, target: string, detail?: string) {
  await collections.auditLog
    .insertOne({
      userId: user?.id,
      userEmail: user?.email,
      action,
      target,
      detail,
      at: new Date(),
    } as never)
    .catch(() => {});
}

// Save (create or update) a newsletter template.
export async function saveLetterTemplate(input: unknown): Promise<{ ok: true } | { error: string }> {
  const user = await getSessionUser();
  if (!newsletterRole(user?.role)) return { error: "Only admins manage newsletters." };
  const { sanitizeTemplateInput } = await import("@/lib/letterTemplates");
  const clean = sanitizeTemplateInput(input);
  if ("error" in clean) return clean;
  try {
    const { upsertLetterTemplate } = await import("@/lib/newsletterAdmin");
    const result = await upsertLetterTemplate(clean);
    if ("ok" in result) {
      await recordAudit(user, "template.save", clean.id, clean.name);
      revalidatePath("/admin/newsletters", "page");
      revalidatePath("/newsletters", "page");
    }
    return result;
  } catch {
    return { error: "Couldn't save the newsletter. Try again." };
  }
}

export async function setLetterTemplateActive(input: {
  id: string;
  active: boolean;
}): Promise<{ ok: true } | { error: string }> {
  const user = await getSessionUser();
  if (!newsletterRole(user?.role)) return { error: "Only admins manage newsletters." };
  try {
    const { setTemplateActive } = await import("@/lib/newsletterAdmin");
    const result = await setTemplateActive(String(input.id), Boolean(input.active));
    if ("ok" in result) {
      await recordAudit(user, input.active ? "template.activate" : "template.deactivate", String(input.id));
      revalidatePath("/admin/newsletters", "page");
      revalidatePath("/newsletters", "page");
    }
    return result;
  } catch {
    return { error: "Couldn't update the newsletter. Try again." };
  }
}

// Rendered preview of the next edition for a template (admin only). `format`
// selects which of the eight renderers to use.
export async function previewLetterTemplate(input: {
  id: string;
  format?: string;
}): Promise<{ error: string } | { ok: true; subject: string; html: string }> {
  const user = await getSessionUser();
  if (!newsletterRole(user?.role)) return { error: "Only admins manage newsletters." };
  try {
    const { previewTemplate } = await import("@/lib/newsletterAdmin");
    return await previewTemplate(String(input.id), input.format ? String(input.format) : undefined);
  } catch {
    return { error: "Couldn't build the preview." };
  }
}

// Renders a newsletter's canned sample edition through the production email
// and web renderers so the format gallery can show real previews — sandboxed
// into iframes by the caller. Sample content only, so no sign-in required;
// premium formats preview identically but stay locked at save time.
export async function previewSampleEdition(input: {
  letterId: string;
  format: string;
}): Promise<{ ok: true; emailHtml: string; webHtml: string } | { error: string }> {
  try {
    const letter = NEWSLETTERS.find((item) => item.id === input.letterId);
    if (!letter) return { error: "Unknown newsletter." };
    const format = normalizeFormatId(input.format);
    const siteUrl = (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
    const [{ renderToStaticMarkup }, { createElement }, { sampleEditionContent }] = await Promise.all([
      import("react-dom/server"),
      import("react"),
      import("@/lib/sampleEditionContent"),
    ]);
    const [{ default: EditionEmail }, { RESPONSIVE_CSS }, { default: WebEdition, WEB_STYLESHEET }] =
      await Promise.all([
        import("@/components/email/formats"),
        import("@/components/email/shared"),
        import("@/components/edition/WebEdition"),
      ]);
    const content = sampleEditionContent(letter, siteUrl);
    const unsubscribe = `${siteUrl}/newsletters`;
    const emailBody = renderToStaticMarkup(
      createElement(EditionEmail, {
        format,
        c: content,
        logoSrc: `${siteUrl}/logo.png`,
        unsubscribeUrl: unsubscribe,
        webUrl: `${siteUrl}/newsletters`,
      }),
    );
    const emailHtml = `<!doctype html><html><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><style>${RESPONSIVE_CSS}</style></head><body style="margin:0;padding:0;background:#E9E7E1">${emailBody}</body></html>`;
    const webBody = renderToStaticMarkup(
      createElement(WebEdition, { format, c: content, unsubscribeUrl: unsubscribe }),
    );
    const webHtml = `<!doctype html><html><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><style>${WEB_STYLESHEET}</style></head><body style="margin:0">${webBody}</body></html>`;
    return { ok: true, emailHtml, webHtml };
  } catch {
    return { error: "Couldn't build the preview." };
  }
}

// How a template's subscribers are split across formats — admin only.
export async function fetchFormatDistribution(input: {
  id: string;
}): Promise<{ ok: true; rows: { format: string; count: number }[] } | { error: string }> {
  const user = await getSessionUser();
  if (!newsletterRole(user?.role)) return { error: "Only admins manage newsletters." };
  try {
    const { formatDistribution } = await import("@/lib/newsletterAdmin");
    return { ok: true, rows: await formatDistribution(String(input.id)) };
  } catch {
    return { error: "Couldn't load the format breakdown." };
  }
}

// Send the current draft edition to one authorised test address.
export async function sendTestLetter(input: {
  id: string;
  email: string;
  format?: string;
}): Promise<{ ok: true; message: string } | { error: string }> {
  const user = await getSessionUser();
  if (!newsletterRole(user?.role)) return { error: "Only admins manage newsletters." };
  const email = String(input.email ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Enter a valid test address." };
  try {
    const { sendTestEdition } = await import("@/lib/newsletterAdmin");
    const result = await sendTestEdition(
      String(input.id),
      email,
      input.format ? String(input.format) : undefined,
    );
    if ("ok" in result) await recordAudit(user, "template.test-send", String(input.id), email);
    return result;
  } catch {
    return { error: "Couldn't send the test email." };
  }
}

// Add published articles to an insufficient-content edition after review.
export async function reviewEditionArticles(input: {
  editionId: string;
  slugs: string[];
}): Promise<{ ok: true; articleCount: number } | { error: string }> {
  const user = await getSessionUser();
  if (!newsletterRole(user?.role)) return { error: "Only admins manage newsletters." };
  try {
    const { updateEditionArticles } = await import("@/lib/newsletterAdmin");
    const slugs = Array.isArray(input.slugs) ? input.slugs.map(String) : [];
    const result = await updateEditionArticles(String(input.editionId), slugs);
    if ("ok" in result) {
      await recordAudit(user, "edition.review", String(input.editionId), slugs.join(","));
      revalidatePath("/admin/newsletters", "page");
    }
    return result;
  } catch {
    return { error: "Couldn't update the edition. Try again." };
  }
}

// One delivery → back into the queue.
export async function retryDelivery(input: {
  deliveryId: string;
}): Promise<{ ok: true } | { error: string }> {
  const user = await getSessionUser();
  if (!newsletterRole(user?.role)) return { error: "Only admins manage deliveries." };
  try {
    const { retryDeliveries } = await import("@/lib/deliveryEngine");
    const { ObjectId } = await import("mongodb");
    if (!ObjectId.isValid(input.deliveryId)) return { error: "Unknown delivery." };
    const result = await retryDeliveries({ _id: new ObjectId(input.deliveryId) }, { userId: user?.id });
    if ("ok" in result) {
      await recordAudit(user, "delivery.retry", input.deliveryId);
      revalidatePath("/admin/newsletters", "page");
    }
    return result;
  } catch {
    return { error: "Couldn't queue the retry." };
  }
}

// Every eligible delivery matching a filter — placed into the queue, never
// sent synchronously from this request.
export async function retryDeliveriesBulk(input: {
  editionId?: string;
  templateId?: string;
  status?: string;
  date?: string;
  email?: string;
}): Promise<{ ok: true; queued: number } | { error: string }> {
  const user = await getSessionUser();
  if (!newsletterRole(user?.role)) return { error: "Only admins manage deliveries." };
  try {
    const { retryDeliveries } = await import("@/lib/deliveryEngine");
    const { buildDeliveryFilter } = await import("@/lib/newsletterAdmin");
    const { ObjectId } = await import("mongodb");
    const filter = buildDeliveryFilter(input);
    if (input.editionId && ObjectId.isValid(input.editionId)) {
      filter.editionId = new ObjectId(input.editionId);
    }
    const result = await retryDeliveries(filter, { userId: user?.id });
    if ("ok" in result) {
      await recordAudit(user, "delivery.bulk-retry", JSON.stringify(input), `${result.queued} queued`);
      revalidatePath("/admin/newsletters", "page");
    }
    return result;
  } catch {
    return { error: "Couldn't queue the retries." };
  }
}

// "Run scheduler now" — same code path as the cron trigger.
export async function runSchedulerNow(): Promise<
  { ok: true; sent: number; failed: number; queued: number; missedMarked: number } | { error: string }
> {
  const user = await getSessionUser();
  if (!newsletterRole(user?.role)) return { error: "Only admins run the scheduler." };
  try {
    const { runSchedulerTick } = await import("@/lib/deliveryEngine");
    const result = await runSchedulerTick("manual");
    if ("error" in result) return { error: result.error };
    await recordAudit(user, "scheduler.run-now", "manual", `${result.sent} sent`);
    revalidatePath("/admin/newsletters", "page");
    return { ok: true, sent: result.sent, failed: result.failed, queued: result.queued, missedMarked: result.missedMarked };
  } catch {
    return { error: "The scheduler run failed." };
  }
}

export async function refreshSchedulerDashboard() {
  const user = await getSessionUser();
  if (!newsletterRole(user?.role)) return { error: "Only admins can view scheduler status." } as const;
  const { fetchMissedDeliveriesPreview, fetchSchedulerStatus } = await import("@/lib/newsletterAdmin");
  const [status, missed] = await Promise.all([fetchSchedulerStatus(), fetchMissedDeliveriesPreview()]);
  return { status, missed } as const;
}

export async function retryMissedNewsletterDeliveries(input: {
  deliveryIds: string[];
}): Promise<{ ok: true; queued: number } | { error: string }> {
  const user = await getSessionUser();
  if (!newsletterRole(user?.role)) return { error: "Only admins can retry missed deliveries." };
  const deliveryIds = [...new Set(input.deliveryIds)].filter((id) => ObjectId.isValid(id)).slice(0, 200);
  if (!deliveryIds.length) return { error: "Select at least one recoverable delivery." };
  try {
    const { retryDeliveries } = await import("@/lib/deliveryEngine");
    const result = await retryDeliveries(
      { _id: { $in: deliveryIds.map((id) => new ObjectId(id)) }, status: "MISSED" },
      { userId: user?.id },
    );
    if ("ok" in result) {
      await recordAudit(user, "delivery.missed-retry", deliveryIds.join(","), `${result.queued} queued`);
      revalidatePath("/admin/newsletters", "page");
    }
    return result;
  } catch {
    return { error: "Couldn't queue the selected missed deliveries." };
  }
}

// Reconciliation: rebuild missing delivery rows without resending anything.
export async function reconcileDeliveries(): Promise<{ ok: true; created: number } | { error: string }> {
  const user = await getSessionUser();
  if (!newsletterRole(user?.role)) return { error: "Only admins reconcile deliveries." };
  try {
    const { reconcileNow } = await import("@/lib/deliveryEngine");
    const result = await reconcileNow();
    await recordAudit(user, "scheduler.reconcile", "manual", `${result.created} planned`);
    revalidatePath("/admin/newsletters", "page");
    return { ok: true, created: result.created };
  } catch {
    return { error: "Reconciliation failed." };
  }
}

// ── Follow-notification admin controls ─────────────────────────────────────
// Same role gate as the rest of the notification centre.

export async function saveFollowSettings(input: {
  enabled?: boolean;
  cooldownMinutes?: number;
  authorPushDailyLimit?: number;
}): Promise<{ ok: true } | { error: string }> {
  const user = await getSessionUser();
  if (user?.role !== "admin") return { error: "Admins only." };
  const { saveFollowNotifySettings } = await import("@/lib/follows");
  await saveFollowNotifySettings(input);
  await recordAudit(user, "follows.settings", "manual", JSON.stringify(input).slice(0, 200));
  revalidatePath("/admin/notifications");
  return { ok: true };
}

export async function toggleAuthorNotify(slug: string, disabled: boolean): Promise<{ ok: true } | { error: string }> {
  const user = await getSessionUser();
  if (user?.role !== "admin") return { error: "Admins only." };
  const { setAuthorNotifyDisabled } = await import("@/lib/follows");
  await setAuthorNotifyDisabled(slug, disabled);
  await recordAudit(user, "follows.author-mute", slug, disabled ? "muted" : "unmuted");
  revalidatePath("/admin/notifications");
  return { ok: true };
}

// Requeue FAILED article-notify jobs — the fan-out itself is idempotent, so
// rerunning never duplicates a notification that already went out.
export async function retryFailedFollowJobs(): Promise<{ ok: true; retried: number } | { error: string }> {
  const user = await getSessionUser();
  if (user?.role !== "admin") return { error: "Admins only." };
  const result = await collections.notificationJobs.updateMany(
    { status: "FAILED", kind: "article-notify" },
    { $set: { status: "QUEUED", attempts: 0, lastError: null, runAt: new Date() } },
  );
  await recordAudit(user, "follows.retry-jobs", "manual", `${result.modifiedCount} requeued`);
  if (result.modifiedCount) {
    import("@/lib/notifications/worker")
      .then(({ runNotificationTick }) => runNotificationTick("manual"))
      .catch(() => {});
  }
  revalidatePath("/admin/notifications");
  return { ok: true, retried: result.modifiedCount };
}

// ── /contact-us ────────────────────────────────────────────────────────────

const CONTACT_CATEGORIES = new Set([
  "general",
  "editorial",
  "news-tip",
  "correction",
  "advertising",
  "subscription",
  "privacy",
]);

// Public contact form — validates, rate-limits, stores, and delivers to the
// newsroom inbox via Brevo. Reports the true delivery outcome; never claims
// success when the email didn't leave.
export async function submitContactMessage(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const honeypot = String(formData.get("website") ?? "");
  if (honeypot) {
    // Bot filled the invisible field — pretend success, store nothing.
    return { ok: true, message: "Message received. Thank you." };
  }

  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const category = String(formData.get("category") ?? "").trim();
  const subject = String(formData.get("subject") ?? "").trim();
  const message = String(formData.get("message") ?? "").trim();

  const errors: Record<string, string> = {};
  if (name.length < 2 || name.length > 120) errors.name = "Enter your name.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Enter a valid email.";
  if (!CONTACT_CATEGORIES.has(category)) errors.category = "Choose a category.";
  if (subject.length < 4 || subject.length > 200) errors.subject = "Enter a subject (4+ characters).";
  if (message.length < 10 || message.length > 5000)
    errors.message = "Message must be 10-5000 characters.";
  if (Object.keys(errors).length) return { ok: false, message: "Fix the highlighted fields.", errors };

  const ip = (await headers())
    .get("x-forwarded-for")
    ?.split(",")[0]
    .trim() ?? "unknown";

  try {
    await connect();
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
    // Rate limits: 5/hour per IP, 3/hour per address.
    const [byIp, byEmail] = await Promise.all([
      collections.contactMessages.countDocuments({ ip, createdAt: { $gt: hourAgo } }),
      collections.contactMessages.countDocuments({ email, createdAt: { $gt: hourAgo } }),
    ]);
    if (byIp >= 5 || byEmail >= 3) {
      return { ok: false, message: "Too many messages — please try again later." };
    }

    const doc = {
      name,
      email,
      category,
      subject,
      message,
      ip,
      delivery: "pending" as const,
      createdAt: new Date(),
    };
    const insert = await collections.contactMessages.insertOne(doc);

    const configuredInboxes = (process.env.CONTACT_INBOX_EMAIL ?? "")
      .split(/[,;\n]/)
      .map((address) => address.trim())
      .filter((address) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address));
    const adminUsers = await collections.users
      .find({ role: "admin" }, { projection: { email: 1 } })
      .toArray();
    const recipients = new Set(configuredInboxes);
    for (const admin of adminUsers) {
      const address = String(admin.email ?? "").trim();
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) recipients.add(address);
    }

    if (!recipients.size) {
      await collections.contactMessages.updateOne(
        { _id: insert.insertedId },
        { $set: { delivery: "skipped" } },
      );
      return {
        ok: false,
        message:
          "Your message was recorded but our inbox isn't configured — please reach us via the listed contacts.",
      };
    }

    const result = await sendContactInboxEmail({
      inboxes: [...recipients],
      name,
      email,
      category,
      subject,
      message,
    });
    await collections.contactMessages.updateOne(
      { _id: insert.insertedId },
      { $set: { delivery: result.outcome } },
    );
    if (result.outcome === "sent") {
      return { ok: true, message: "Message sent to the newsroom. We read every note." };
    }
    return {
      ok: false,
      message: "Your message was recorded but delivery failed — please try again shortly.",
    };
  } catch {
    return { ok: false, message: "Couldn't send — please try again shortly." };
  }
}

// ── Editorial approval workflow ────────────────────────────────────────────
// Journalists and editors file stories into a review queue; editors and
// admins approve, schedule, send back or reject them. The state machine and
// permissions live in lib/review.ts, the atomic transitions in
// lib/reviewService.ts — these actions only add session + cache plumbing.

const toActor = (user: { id: string; role: Role; name: string; email?: string; desks?: string[] }) => ({
  id: user.id,
  role: user.role,
  name: user.name,
  email: user.email ?? "",
  desks: user.desks,
});

const actorOr = async () => {
  const user = await getSessionUser();
  return user ? toActor(user) : null;
};

// Creates a new story. `intent`:
//  - "draft"  → saved unpublished, editable any time
//  - "submit" → straight into the approval queue
//  - "publish"→ admin-only direct publish (recorded); everyone else is
//               redirected into the review flow instead
export async function saveStory(
  input: ArticleInput,
  intent: "draft" | "submit" | "publish",
): Promise<{ message: string } | void> {
  const user = await getSessionUser();
  if (!user || !isEditorial(user.role)) {
    return { message: "Only editorial staff can file stories." };
  }
  const actor = toActor(user);
  const notify = sanitizeNotifySpec(input.notify, user.role);
  const clean = notify ? { ...input, notify } : input;

  if (intent === "publish" && user.role === "admin") {
    let result: { slug: string; scheduled: boolean };
    try {
      const inserted = await insertArticle(clean, user.id);
      if ("error" in inserted) return { message: inserted.error };
      result = inserted;
      if (clean.discoveryId && isEditorial(user.role)) {
        await markDiscoveryStoryConverted(
          clean.discoveryId,
          { slug: result.slug },
          { id: user.id, name: user.name || user.email, role: user.role },
        ).catch(() => {});
      }
      const { recordAuditNote } = await import("@/lib/reviewActions");
      await recordAuditNote(actor, "admin.direct_publish", result.slug);
      await enqueueJob({
        kind: "article-notify",
        idempotencyKey: `article-notify:${result.slug}`,
        runAt: new Date(),
        payload: { slug: result.slug },
      });
      if (!result.scheduled) {
        import("@/lib/notifications/worker")
          .then(({ runNotificationTick }) => runNotificationTick("manual"))
          .catch(() => {});
      }
    } catch {
      return { message: "Can't reach the news server. Try again shortly." };
    }
    revalidatePath("/", "layout");
    redirect(`/article/${result.slug}${result.scheduled ? "?scheduled=1" : ""}`);
  }
  if (intent === "publish") {
    return { message: "Stories need editorial approval before they publish — submit for review instead." };
  }

  try {
    const { createSubmission } = await import("@/lib/reviewService");
    const created = await createSubmission(clean, actor, { submit: intent === "submit" });
    if ("error" in created) return { message: created.error };
    if (clean.discoveryId && isEditorial(user.role)) {
      await markDiscoveryStoryConverted(
        clean.discoveryId,
        { id: created.id, slug: created.slug },
        { id: user.id, name: user.name || user.email, role: user.role },
      ).catch(() => {});
    }
    revalidatePath("/profile/submissions", "page");
    revalidatePath("/admin/discovery", "page");
    if (intent === "submit") {
      redirect(`/profile/submissions/${created.id}/submitted`);
    }
    redirect(`/profile/submissions`);
  } catch (error) {
    if (error instanceof Error && error.message === "NEXT_REDIRECT") throw error;
    return { message: "Can't reach the news server. Try again shortly." };
  }
}

// Saves edits to an existing story — draft fields directly, or a stored
// revision when the story is already live. `intent` "submit" also sends the
// result back into the queue.
export async function saveStoryEdits(
  slug: string,
  input: ArticleInput,
  intent: "draft" | "submit" | "publish",
): Promise<{ message: string } | void> {
  const user = await getSessionUser();
  if (!user || !isEditorial(user.role)) return { message: "Only editorial staff can edit stories." };
  const actor = toActor(user);
  const notify = sanitizeNotifySpec(input.notify, user.role);
  const clean = notify ? { ...input, notify } : input;

  // Admins keep the direct publish path on their own live stories (audited);
  // everyone else's edits go through review.
  if (intent === "publish") {
    if (user.role !== "admin") {
      return { message: "Stories need editorial approval before they publish — submit for review instead." };
    }
    const result = await updateArticle(slug, clean, user.id);
    if ("error" in result) return { message: result.error };
    const { recordAuditNote } = await import("@/lib/reviewActions");
    await recordAuditNote(actor, "admin.direct_edit_publish", slug);
    await enqueueJob({
      kind: "article-notify",
      idempotencyKey: `article-notify:${result.slug}`,
      runAt: new Date(),
      payload: { slug: result.slug },
    });
    revalidatePath("/", "layout");
    redirect(`/article/${result.slug}`);
  }

  try {
    const { saveEdits, submitForReview } = await import("@/lib/reviewService");
    const saved = await saveEdits(slug, clean, actor);
    if ("error" in saved) return { message: saved.error };
    if (intent === "submit") {
      const submitted = await submitForReview(slug, actor);
      if ("error" in submitted) return { message: submitted.error };
      revalidatePath("/profile/submissions", "page");
      redirect(`/profile/submissions/${submitted.id}/submitted`);
    }
    revalidatePath("/profile/submissions", "page");
    redirect(`/profile/submissions`);
  } catch (error) {
    if (error instanceof Error && error.message === "NEXT_REDIRECT") throw error;
    return { message: "Can't reach the news server. Try again shortly." };
  }
}

// Sends a saved draft (or the draft revision on a live story) into the queue
// without changing its content.
export async function submitForReviewAction(
  articleId: string,
): Promise<{ ok: true; id?: string } | { error: string }> {
  const actor = await actorOr();
  if (!actor) return { error: "Sign in to submit stories." };
  try {
    const { submitForReview } = await import("@/lib/reviewService");
    const result = await submitForReview(articleId, actor);
    if ("error" in result) return result;
    revalidatePath("/profile/submissions", "page");
    revalidatePath("/newsroom/approvals", "page");
    return { ok: true, id: result.id };
  } catch {
    return { error: "Couldn't submit the story. Try again." };
  }
}

export async function withdrawSubmissionAction(
  articleId: string,
): Promise<{ ok: true } | { error: string }> {
  const actor = await actorOr();
  if (!actor) return { error: "Sign in to withdraw submissions." };
  try {
    const { withdrawSubmission } = await import("@/lib/reviewService");
    const result = await withdrawSubmission(articleId, actor);
    if ("error" in result) return result;
    revalidatePath("/profile/submissions", "page");
    revalidatePath("/newsroom/approvals", "page");
    return { ok: true };
  } catch {
    return { error: "Couldn't withdraw the submission. Try again." };
  }
}

// ── Reviewer actions ───────────────────────────────────────────────────────

const reviewerOr = async () => {
  const user = await getSessionUser();
  if (!user || (user.role !== "admin" && user.role !== "editor")) return null;
  return toActor(user);
};

export async function startReviewAction(articleId: string): Promise<{ ok: true } | { error: string }> {
  const actor = await reviewerOr();
  if (!actor) return { error: "Only editors and admins can review stories." };
  try {
    const { startReview } = await import("@/lib/reviewService");
    const result = await startReview(articleId, actor);
    if ("error" in result) return result;
    refresh();
    return { ok: true };
  } catch {
    return { error: "Couldn't start the review. Try again." };
  }
}

export async function saveReviewChecklistAction(
  articleId: string,
  items: Record<string, boolean>,
): Promise<{ ok: true } | { error: string }> {
  const actor = await reviewerOr();
  if (!actor) return { error: "Only editors and admins can review stories." };
  try {
    const { saveChecklist } = await import("@/lib/reviewService");
    const result = await saveChecklist(articleId, items, actor);
    if ("error" in result) return result;
    return { ok: true };
  } catch {
    return { error: "Couldn't save the checklist. Try again." };
  }
}

export async function approveSubmissionAction(
  articleId: string,
  publishAt?: string,
): Promise<{ ok: true; scheduledFor?: string } | { error: string }> {
  const actor = await reviewerOr();
  if (!actor) return { error: "Only editors and admins can approve stories." };
  try {
    const { approveSubmission } = await import("@/lib/reviewService");
    const result = await approveSubmission(articleId, actor, { publishAt: publishAt || null });
    if ("error" in result) return result;
    revalidatePath("/", "layout");
    refresh();
    return { ok: true, scheduledFor: result.scheduledFor };
  } catch {
    return { error: "Couldn't approve the story. Try again." };
  }
}

export async function requestChangesAction(
  articleId: string,
  feedback: string,
): Promise<{ ok: true } | { error: string }> {
  const actor = await reviewerOr();
  if (!actor) return { error: "Only editors and admins can review stories." };
  try {
    const { requestChanges } = await import("@/lib/reviewService");
    const result = await requestChanges(articleId, feedback, actor);
    if ("error" in result) return result;
    refresh();
    return { ok: true };
  } catch {
    return { error: "Couldn't send the feedback. Try again." };
  }
}

export async function rejectSubmissionAction(
  articleId: string,
  reason: string,
): Promise<{ ok: true } | { error: string }> {
  const actor = await reviewerOr();
  if (!actor) return { error: "Only editors and admins can reject stories." };
  try {
    const { rejectSubmission } = await import("@/lib/reviewService");
    const result = await rejectSubmission(articleId, reason, actor);
    if ("error" in result) return result;
    refresh();
    return { ok: true };
  } catch {
    return { error: "Couldn't reject the story. Try again." };
  }
}

export async function assignReviewerAction(
  articleId: string,
  reviewerId: string | null,
): Promise<{ ok: true } | { error: string }> {
  const actor = await reviewerOr();
  if (!actor || actor.role !== "admin") return { error: "Only admins can assign reviewers." };
  try {
    const { assignReviewer } = await import("@/lib/reviewService");
    const result = await assignReviewer(articleId, reviewerId, actor);
    if ("error" in result) return result;
    refresh();
    return { ok: true };
  } catch {
    return { error: "Couldn't assign the reviewer. Try again." };
  }
}

export async function publishNowAction(articleId: string): Promise<{ ok: true } | { error: string }> {
  const actor = await reviewerOr();
  if (!actor || actor.role !== "admin") return { error: "Only admins can publish directly." };
  try {
    const { publishNow } = await import("@/lib/reviewService");
    const result = await publishNow(articleId, actor);
    if ("error" in result) return result;
    revalidatePath("/", "layout");
    refresh();
    return { ok: true };
  } catch {
    return { error: "Couldn't publish the story. Try again." };
  }
}

// Admin: which checklist items block approval.
export async function saveChecklistConfigAction(
  items: string[],
): Promise<{ ok: true } | { error: string }> {
  const actor = await reviewerOr();
  if (!actor || actor.role !== "admin") return { error: "Only admins manage the checklist." };
  try {
    const { saveRequiredChecklist } = await import("@/lib/reviewService");
    const result = await saveRequiredChecklist(items, actor);
    if ("error" in result) return result;
    return { ok: true };
  } catch {
    return { error: "Couldn't save the checklist. Try again." };
  }
}


// Set the locale cookie for guest users
export async function setLocaleCookie(lang: string): Promise<{ ok: true }> {
  const { cookies } = await import("next/headers");
  const cookieStore = await cookies();
  cookieStore.set("locale", lang, {
    path: "/",
    maxAge: 31536000, // 1 year
    sameSite: "lax",
  });
  return { ok: true };
}
