const PLACEHOLDER_BIO_RE = /(JSsbsb|test|placeholder)/i;

export function stripByPrefix(value: string): string {
  let name = value.trim();
  while (/^By\s+/i.test(name)) name = name.replace(/^By\s+/i, "").trim();
  return name;
}

export function cleanPublicBio(value: unknown): string {
  const bio = typeof value === "string" ? value.trim() : "";
  if (!bio || PLACEHOLDER_BIO_RE.test(bio)) return "";
  return bio.slice(0, 1200);
}
