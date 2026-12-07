"use client";

import { useActionState } from "react";
import { submitContactMessage } from "@/app/actions";

// Public contact form — the `website` field is an invisible honeypot: real
// users never see it, bots fill it and get silently dropped server-side.
export default function ContactForm() {
  const [state, action, pending] = useActionState(submitContactMessage, null);

  return (
    <form action={action} className="contact-form">
      <div className="contact-row">
        <label>
          Name
          <input type="text" name="name" required maxLength={120} autoComplete="name" />
        </label>
        <label>
          Email
          <input type="email" name="email" required autoComplete="email" />
        </label>
      </div>
      <label>
        Category
        <select name="category" required defaultValue="general">
          <option value="general">General enquiry</option>
          <option value="editorial">Editorial</option>
          <option value="news-tip">News tip</option>
          <option value="correction">Article correction</option>
          <option value="advertising">Advertising</option>
          <option value="subscription">Subscription support</option>
          <option value="privacy">Privacy request</option>
        </select>
      </label>
      <label>
        Subject
        <input type="text" name="subject" required minLength={4} maxLength={200} />
      </label>
      <label>
        Message
        <textarea name="message" required minLength={10} maxLength={5000} rows={8} />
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
        <p className={state.ok ? "form-note ok" : "form-note error"} role="status">
          {state.message}
        </p>
      )}
    </form>
  );
}
