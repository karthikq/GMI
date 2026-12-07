export const BIO_MAX = 250;

// The public-facing half of the profile form — photo, display name and bio.
// `photoEditor` is supplied by the parent so upload state stays in one place.
export default function PublicProfileForm({
  photoEditor,
  name,
  bio,
  disabled,
  onName,
  onBio,
}: {
  photoEditor: React.ReactNode;
  name: string;
  bio: string;
  disabled: boolean;
  onName: (value: string) => void;
  onBio: (value: string) => void;
}) {
  const tooLong = bio.length > BIO_MAX;
  return (
    <section className="settings-card" aria-labelledby="settings-public">
      <h2 id="settings-public">Public profile</h2>
      <p className="settings-card-desc">This information may appear on your public profile.</p>
      {photoEditor}
      <div className="settings-fields">
        <label className="cms-field wide">
          <span className="cms-label">Display name</span>
          <input
            value={name}
            maxLength={80}
            autoComplete="nickname"
            disabled={disabled}
            onChange={(e) => onName(e.target.value)}
          />
        </label>
        <label className="cms-field wide" data-invalid={tooLong ? "" : undefined}>
          <span className="cms-label">About</span>
          <textarea
            value={bio}
            maxLength={BIO_MAX}
            rows={4}
            placeholder="A short bio shown on your profile and author page."
            disabled={disabled}
            onChange={(e) => onBio(e.target.value)}
          />
          <span
            className={`char-count${tooLong ? " over" : ""}`}
            aria-live="polite"
          >
            {bio.length}/{BIO_MAX}
          </span>
          {tooLong && (
            <p className="field-error">Shorten your bio to {BIO_MAX} characters to save.</p>
          )}
        </label>
      </div>
    </section>
  );
}
