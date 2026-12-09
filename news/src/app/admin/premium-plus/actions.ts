"use server";

import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { setPremiumPlusFeature } from "@/lib/featureFlags";
import { setAudioConfig, AUDIO_PROVIDERS, type AudioProvider } from "@/lib/audio/config";
import {
  createArchiveCollection,
  updateArchiveCollection,
  deleteArchiveCollection,
} from "@/lib/archives";
import { isToggleableFeature } from "@/lib/entitlements";

export type FormState = { ok: boolean; message: string } | null;

const adminOnly = async () => {
  const user = await getSessionUser();
  if (user?.role !== "admin") return null;
  return user;
};

// Individual Premium Plus feature switches — stored in the settings doc,
// enforced by every server-side viewerCan() check.
export async function togglePremiumFeature(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await adminOnly())) return { ok: false, message: "Admins only." };
  const feature = String(formData.get("feature") ?? "");
  const enabled = String(formData.get("enabled") ?? "") === "1";
  if (!isToggleableFeature(feature)) return { ok: false, message: "Unknown feature." };
  const result = await setPremiumPlusFeature(feature, enabled);
  if ("error" in result) return { ok: false, message: result.error };
  revalidatePath("/admin/premium-plus");
  return { ok: true, message: `${feature} ${enabled ? "enabled" : "disabled"}.` };
}

// TTS pipeline configuration — provider/voice/rate/budget. Credentials stay
// in env vars; nothing secret is stored here.
export async function saveAudioConfig(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await adminOnly())) return { ok: false, message: "Admins only." };
  const provider = String(formData.get("provider") ?? "") as AudioProvider;
  const result = await setAudioConfig({
    enabled: formData.get("enabled") === "on",
    provider: AUDIO_PROVIDERS.includes(provider) ? provider : "google",
    voice: String(formData.get("voice") ?? ""),
    language: String(formData.get("language") ?? "en-IN"),
    speed: Number(formData.get("speed") ?? 1),
    autoGenerate: formData.get("autoGenerate") === "on",
    monthlyCharBudget: Number(formData.get("monthlyCharBudget") ?? 0),
  });
  revalidatePath("/admin/premium-plus");
  return {
    ok: true,
    message: `Audio ${result.enabled ? "enabled" : "disabled"} — provider ${result.provider}.`,
  };
}

// Archive collection management (curated lists + On This Day rules).
export async function saveCollection(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await adminOnly();
  if (!user) return { ok: false, message: "Admins only." };
  const input = {
    name: formData.get("name"),
    description: formData.get("description"),
    kind: formData.get("kind"),
    slugs: String(formData.get("slugs") ?? "")
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean),
    month: formData.get("month"),
    day: formData.get("day"),
    premiumOnly: formData.get("premiumOnly") === "on",
    active: formData.get("active") !== null ? formData.get("active") === "on" : true,
  };
  const id = String(formData.get("id") ?? "");
  const result = id
    ? await updateArchiveCollection(id, input)
    : await createArchiveCollection(input, user.id);
  if ("error" in result) return { ok: false, message: result.error };
  revalidatePath("/admin/premium-plus");
  revalidatePath("/archive");
  return { ok: true, message: id ? "Collection updated." : "Collection created." };
}

export async function removeCollection(id: string): Promise<{ ok: boolean; message: string }> {
  if (!(await adminOnly())) return { ok: false, message: "Admins only." };
  const result = await deleteArchiveCollection(id);
  if ("error" in result) return { ok: false, message: result.error };
  revalidatePath("/admin/premium-plus");
  revalidatePath("/archive");
  return { ok: true, message: "Collection removed." };
}
