import { COUNTRIES, DEFAULT_COUNTRY, INDIAN_STATES } from "@/lib/regions";

export type PersonalFields = {
  dob: string;
  gender: string;
  country: string;
  state: string;
};

const LockIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
    <rect
      x="5"
      y="10.5"
      width="14"
      height="9"
      rx="1.8"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    />
    <path
      d="M8 10.5V8a4 4 0 0 1 8 0v2.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    />
  </svg>
);

// Private account fields — never shown on the public profile. Two columns on
// desktop, one on mobile (see .settings-fields).
export default function PersonalInformationForm({
  fields,
  dobError,
  disabled,
  onChange,
}: {
  fields: PersonalFields;
  dobError: string | null;
  disabled: boolean;
  onChange: (key: keyof PersonalFields, value: string) => void;
}) {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <section className="settings-card" aria-labelledby="settings-personal">
      <h2 id="settings-personal">Personal information</h2>
      <p className="settings-private">
        <LockIcon />
        <span>
          Only you can see this information. It helps us personalise your reading
          experience — it never appears on your public profile.
        </span>
      </p>
      <div className="settings-fields">
        <label className="cms-field" data-invalid={dobError ? "" : undefined}>
          <span className="cms-label">Date of birth</span>
          <input
            type="date"
            value={fields.dob}
            min="1900-01-01"
            max={today}
            autoComplete="bday"
            disabled={disabled}
            onChange={(e) => onChange("dob", e.target.value)}
          />
          {dobError && <p className="field-error">{dobError}</p>}
        </label>
        <label className="cms-field">
          <span className="cms-label">Gender</span>
          <select
            value={fields.gender}
            disabled={disabled}
            onChange={(e) => onChange("gender", e.target.value)}
          >
            <option value="">Prefer not to say</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
          </select>
        </label>
        <label className="cms-field">
          <span className="cms-label">Country</span>
          <select
            value={fields.country}
            disabled={disabled}
            onChange={(e) => onChange("country", e.target.value)}
          >
            {COUNTRIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="cms-field">
          <span className="cms-label">State</span>
          {fields.country === DEFAULT_COUNTRY ? (
            <select
              value={fields.state}
              disabled={disabled}
              onChange={(e) => onChange("state", e.target.value)}
            >
              <option value="">Select state</option>
              {INDIAN_STATES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          ) : (
            <input
              value={fields.state}
              maxLength={80}
              autoComplete="address-level1"
              disabled={disabled}
              onChange={(e) => onChange("state", e.target.value)}
            />
          )}
        </label>
      </div>
    </section>
  );
}
