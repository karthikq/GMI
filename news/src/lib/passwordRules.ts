// Password strength rules shared by the sign-up / change-password forms (live
// checklist) and the server actions (authoritative check). Keep this module
// free of Node imports so client components can use it.

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

export const PASSWORD_RULES: { id: string; label: string; test: (password: string) => boolean }[] = [
  { id: "length", label: `At least ${PASSWORD_MIN} characters`, test: (p) => p.length >= PASSWORD_MIN },
  { id: "uppercase", label: "At least one uppercase letter", test: (p) => /\p{Lu}/u.test(p) },
  { id: "special", label: "At least one special character", test: (p) => /[\p{P}\p{S}]/u.test(p) },
];

// Returns the first unmet rule as a message, or null when the password is valid.
export function passwordProblem(password: string): string | null {
  if (password.length > PASSWORD_MAX) return `Password can be at most ${PASSWORD_MAX} characters.`;
  const failed = PASSWORD_RULES.find((rule) => !rule.test(password));
  return failed ? `Password needs: ${failed.label.toLowerCase()}.` : null;
}
