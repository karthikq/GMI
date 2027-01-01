"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { signUp } from "@/app/actions";
import PasswordInput, { PasswordRules } from "@/components/PasswordInput";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/passwordRules";
import PhoneOtpPanel from "@/components/auth/PhoneOtpPanel";

export default function SignUpForm({
  phoneRegistrationEnabled,
  returnTo,
}: {
  phoneRegistrationEnabled: boolean;
  returnTo: string;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState(signUp, null);
  const [phoneMode, setPhoneMode] = useState(false);
  // Controlled inputs keep everything the reader typed if validation fails.
  const [fields, setFields] = useState({ username: "", email: "", password: "", confirm: "" });
  const update = (event: React.ChangeEvent<HTMLInputElement>) =>
    setFields((current) => ({ ...current, [event.target.name]: event.target.value }));

  useEffect(() => {
    if (!state?.ok) return;
    const params = new URLSearchParams({ email: fields.email, next: returnTo });
    router.replace(`/check-email?${params}`);
  }, [state, fields.email, returnTo, router]);

  const busy = pending || state?.ok === true;
  const message = state?.ok === false ? state.message : undefined;

  return (
    <>
    {!phoneMode ? (
    <form action={action} className="auth-form">
      <input type="hidden" name="next" value={returnTo} />
      <label>
        <span>Username</span>
        <input
          type="text"
          name="username"
          required
          minLength={2}
          maxLength={20}
          pattern="[A-Za-z0-9_.]+"
          title="2–20 letters, numbers, dots or underscores"
          autoComplete="username"
          value={fields.username}
          onChange={update}
        />
        {state?.errors?.username && <p className="field-error">{state.errors.username}</p>}
      </label>
      <label>
        <span>Email</span>
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          placeholder="you@example.com"
          value={fields.email}
          onChange={update}
        />
        {state?.errors?.email && <p className="field-error">{state.errors.email}</p>}
      </label>
      <label>
        <span>Password</span>
        <PasswordInput
          name="password"
          required
          minLength={PASSWORD_MIN}
          maxLength={PASSWORD_MAX}
          autoComplete="new-password"
          value={fields.password}
          onChange={update}
        />
        {fields.password && <PasswordRules password={fields.password} />}
        {state?.errors?.password && <p className="field-error">{state.errors.password}</p>}
      </label>
      <label>
        <span>Confirm password</span>
        <PasswordInput
          name="confirm"
          required
          minLength={PASSWORD_MIN}
          maxLength={PASSWORD_MAX}
          autoComplete="new-password"
          value={fields.confirm}
          onChange={update}
        />
        {fields.confirm && fields.confirm !== fields.password ? (
          <p className="field-error">Passwords don&rsquo;t match.</p>
        ) : (
          state?.errors?.confirm && <p className="field-error">{state.errors.confirm}</p>
        )}
      </label>
      <button type="submit" className="button" disabled={busy} aria-busy={busy}>
        {busy && <span className="spinner" aria-hidden="true" />}
        {busy ? "Creating account…" : "Create account"}
      </button>
      {message && (
        <p className="form-note error" role="status">
          {message}
        </p>
      )}
    </form>
    ) : <PhoneOtpPanel mode="register" next={returnTo} />}
    {phoneRegistrationEnabled && (
      <p className="auth-foot">
        <button type="button" onClick={() => setPhoneMode((current) => !current)}>
          {phoneMode ? "Create an account with email" : "Create an account with a phone number"}
        </button>
      </p>
    )}
    </>
  );
}
