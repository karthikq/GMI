"use client";

import { useState, type FormEvent } from "react";

type ContactResponse = {
  ok: boolean;
  message: string;
  errors?: Record<string, string>;
};

// Public contact form — the `website` field is an invisible honeypot: real
// users never see it, bots fill it and get silently dropped server-side.
export default function ContactForm() {
  const [state, setState] = useState<ContactResponse | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setPending(true);
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        body: new FormData(form),
      });
      const payload: unknown = await response.json();
      if (
        typeof payload !== "object" ||
        payload === null ||
        !("ok" in payload) ||
        !("message" in payload) ||
        typeof payload.ok !== "boolean" ||
        typeof payload.message !== "string"
      ) {
        setState({ ok: false, message: "The newsroom returned an invalid response. Please try again." });
        return;
      }
      const result: ContactResponse = {
        ok: payload.ok,
        message: payload.message,
        ...("errors" in payload &&
        typeof payload.errors === "object" &&
        payload.errors !== null
          ? {
              errors: Object.fromEntries(
                Object.entries(payload.errors).filter(
                  (entry): entry is [string, string] => typeof entry[1] === "string",
                ),
              ),
            }
          : {}),
      };
      setState(result);
      if (response.ok && result.ok) form.reset();
    } catch {
      setState({ ok: false, message: "Couldn't reach the newsroom. Please try again shortly." });
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="contact-form">
      <div className="contact-row">
        <label>
          Name
          <input
            type="text"
            name="name"
            required
            maxLength={120}
            autoComplete="name"
            aria-invalid={Boolean(state?.errors?.name)}
            aria-describedby={state?.errors?.name ? "contact-name-error" : undefined}
          />
          {state?.errors?.name && (
            <small id="contact-name-error" className="form-note error">{state.errors.name}</small>
          )}
        </label>
        <label>
          Email
          <input
            type="email"
            name="email"
            required
            autoComplete="email"
            aria-invalid={Boolean(state?.errors?.email)}
            aria-describedby={state?.errors?.email ? "contact-email-error" : undefined}
          />
          {state?.errors?.email && (
            <small id="contact-email-error" className="form-note error">{state.errors.email}</small>
          )}
        </label>
      </div>
      <label>
        Category
        <select
          name="category"
          required
          defaultValue="general"
          aria-invalid={Boolean(state?.errors?.category)}
          aria-describedby={state?.errors?.category ? "contact-category-error" : undefined}
        >
          <option value="general">General enquiry</option>
          <option value="editorial">Editorial</option>
          <option value="news-tip">News tip</option>
          <option value="correction">Article correction</option>
          <option value="advertising">Advertising</option>
          <option value="subscription">Subscription support</option>
          <option value="privacy">Privacy request</option>
        </select>
        {state?.errors?.category && (
          <small id="contact-category-error" className="form-note error">{state.errors.category}</small>
        )}
      </label>
      <label>
        Subject
        <input
          type="text"
          name="subject"
          required
          minLength={4}
          maxLength={200}
          aria-invalid={Boolean(state?.errors?.subject)}
          aria-describedby={state?.errors?.subject ? "contact-subject-error" : undefined}
        />
        {state?.errors?.subject && (
          <small id="contact-subject-error" className="form-note error">{state.errors.subject}</small>
        )}
      </label>
      <label>
        Message
        <textarea
          name="message"
          required
          minLength={10}
          maxLength={5000}
          rows={8}
          aria-invalid={Boolean(state?.errors?.message)}
          aria-describedby={state?.errors?.message ? "contact-message-error" : undefined}
        />
        {state?.errors?.message && (
          <small id="contact-message-error" className="form-note error">{state.errors.message}</small>
        )}
      </label>
      {/* honeypot — hidden from users, filled by bots */}
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        className="contact-honeypot"
        aria-hidden="true"
      />
      <button type="submit" className="button" disabled={pending}>
        {pending ? "Sending…" : "Send message"}
      </button>
      {state && (
        <p className={state.ok ? "form-note ok" : "form-note error"} role={state.ok ? "status" : "alert"}>
          {state.message}
        </p>
      )}
    </form>
  );
}
