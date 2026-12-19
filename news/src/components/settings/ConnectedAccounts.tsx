import ChangePasswordForm from "@/components/ChangePasswordForm";
import ResendVerification from "@/components/auth/ResendVerification";
import EmailChangeForm from "./EmailChangeForm";
import PhoneAccountSettings from "./PhoneAccountSettings";

const GoogleIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path
      d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
      fill="currentColor"
    />
  </svg>
);

const KeyIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <circle cx="8" cy="15" r="4.2" fill="none" stroke="currentColor" strokeWidth="1.8" />
    <path
      d="m11.2 11.8 8.3-8.3M16 7l2.4 2.4M13 10l2.4 2.4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </svg>
);

const joinedFormat = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  year: "numeric",
});

// Sign-in methods for the Account & security page. Renders each method the
// account actually has — Google shows its connected card, a local password
// shows the credential row and the change-password form. Accounts linked to
// both providers see both.
export default function ConnectedAccounts({
  google,
  hasPassword,
  passwordChangedAt,
  email,
  emailVerifiedAt,
  emailVerificationRequired,
  phone,
  phoneVerified,
  phoneVerificationEnabled,
}: {
  google: boolean;
  hasPassword: boolean;
  passwordChangedAt?: Date;
  email?: string;
  emailVerifiedAt?: Date;
  emailVerificationRequired?: boolean;
  phone?: string;
  phoneVerified: boolean;
  phoneVerificationEnabled: boolean;
}) {
  return (
    <>
      <section className="settings-card" aria-labelledby="settings-email">
        <h2 id="settings-email">Email and security</h2>
        <p className="settings-card-desc">{email ?? "No email address is linked."}</p>
        <p className="settings-card-desc">
          {email
            ? emailVerifiedAt
              ? "Email verified."
              : "Email not verified."
            : "Add an email to receive account notices and reset links."}
        </p>
        {email && emailVerificationRequired && !emailVerifiedAt && (
          <ResendVerification email={email} />
        )}
        <EmailChangeForm email={email} />
      </section>
      <PhoneAccountSettings
        phone={phone}
        verified={phoneVerified}
        verificationEnabled={phoneVerificationEnabled}
      />
      <section className="settings-card" aria-labelledby="settings-methods">
        <h2 id="settings-methods">Sign-in methods</h2>
        <p className="settings-card-desc">How you access your account.</p>
        {google && (
          <div className="settings-method">
            <span className="settings-method-icon">
              <GoogleIcon />
            </span>
            <div>
              <strong>Connected with Google</strong>
              <p>Your sign-in credentials are managed through Google.</p>
              <a
                className="more"
                href="https://myaccount.google.com/security"
                target="_blank"
                rel="noreferrer"
              >
                Manage Google account security →
              </a>
            </div>
          </div>
        )}
        {hasPassword && (
          <div className="settings-method">
            <span className="settings-method-icon">
              <KeyIcon />
            </span>
            <div>
              <strong>Email and password</strong>
              <p>
                {passwordChangedAt
                  ? `Password last changed ${joinedFormat.format(passwordChangedAt)}.`
                  : "Password set when you joined."}
              </p>
            </div>
          </div>
        )}
        {phoneVerified && (
          <div className="settings-method">
            <span className="settings-method-icon">
              <KeyIcon />
            </span>
            <div>
              <strong>Phone number and one-time code</strong>
              <p>
                Reader accounts can use this number for phone sign-in when it identifies a single account.
                Editorial accounts continue to use their protected sign-in.
              </p>
            </div>
          </div>
        )}
        {!google && !hasPassword && !phoneVerified && (
          <p className="settings-card-desc">
            No sign-in method is linked to this account — contact support.
          </p>
        )}
      </section>
      {hasPassword && (
        <section className="settings-card" aria-labelledby="settings-password">
          <h2 id="settings-password">Change password</h2>
          <ChangePasswordForm />
        </section>
      )}
    </>
  );
}
