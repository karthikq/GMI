import { collections, connect } from "@/lib/db";
import { sendContactInboxEmail } from "@/lib/email";

const CONTACT_CATEGORIES = new Set([
  "general",
  "editorial",
  "news-tip",
  "correction",
  "advertising",
  "subscription",
  "privacy",
]);

export type ContactSubmissionResult = {
  ok: boolean;
  message: string;
  errors?: Record<string, string>;
  httpStatus: number;
};

export async function submitContactMessageData(
  formData: FormData,
  ip: string,
): Promise<ContactSubmissionResult> {
  if (String(formData.get("website") ?? "")) {
    return { ok: true, message: "Message received. Thank you.", httpStatus: 200 };
  }

  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const category = String(formData.get("category") ?? "").trim();
  const subject = String(formData.get("subject") ?? "").trim();
  const message = String(formData.get("message") ?? "").trim();
  const errors: Record<string, string> = {};

  if (name.length < 2 || name.length > 120) errors.name = "Enter your name.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Enter a valid email.";
  if (!CONTACT_CATEGORIES.has(category)) errors.category = "Choose a category.";
  if (subject.length < 4 || subject.length > 200) {
    errors.subject = "Enter a subject (4+ characters).";
  }
  if (message.length < 10 || message.length > 5000) {
    errors.message = "Message must be 10-5000 characters.";
  }
  if (Object.keys(errors).length) {
    return {
      ok: false,
      message: "Fix the highlighted fields.",
      errors,
      httpStatus: 400,
    };
  }

  try {
    const requestIp = ip.slice(0, 64) || "unknown";
    await connect();
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const [byIp, byEmail] = await Promise.all([
      collections.contactMessages.countDocuments({ ip: requestIp, createdAt: { $gt: hourAgo } }),
      collections.contactMessages.countDocuments({ email, createdAt: { $gt: hourAgo } }),
    ]);
    if (byIp >= 5 || byEmail >= 3) {
      return {
        ok: false,
        message: "Too many messages — please try again later.",
        httpStatus: 429,
      };
    }

    const insert = await collections.contactMessages.insertOne({
      name,
      email,
      category,
      subject,
      message,
      ip: requestIp,
      delivery: "pending" as const,
      createdAt: new Date(),
    });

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
        httpStatus: 503,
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
      return {
        ok: true,
        message: "Message sent to the newsroom. We read every note.",
        httpStatus: 200,
      };
    }
    return {
      ok: false,
      message: "Your message was recorded but delivery failed — please try again shortly.",
      httpStatus: 502,
    };
  } catch (error) {
    console.error("[contact] contact submission failed", error);
    return { ok: false, message: "Couldn't send — please try again shortly.", httpStatus: 503 };
  }
}
