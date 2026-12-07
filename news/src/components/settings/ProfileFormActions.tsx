// Cancel / Save row shared by the profile form. `canSave` rolls up "something
// changed" and "fields are valid" so the parent decides both in one place.
export default function ProfileFormActions({
  canSave,
  pending,
  uploading,
  error,
  notice,
  onCancel,
}: {
  canSave: boolean;
  pending: boolean;
  uploading: boolean;
  error: string | null;
  notice: string | null;
  onCancel: () => void;
}) {
  return (
    <div className="settings-actions">
      {error && (
        <p className="form-note settings-note error" role="alert">
          {error}
        </p>
      )}
      {!error && notice && (
        <p className="form-note settings-note ok" role="status">
          {notice}
        </p>
      )}
      <button
        type="button"
        className="button outline"
        onClick={onCancel}
        disabled={pending || uploading}
      >
        Cancel
      </button>
      <button type="submit" className="button" disabled={!canSave || pending || uploading}>
        {(pending || uploading) && <span className="spinner" aria-hidden="true" />}
        {uploading ? "Uploading…" : pending ? "Saving…" : "Save changes"}
      </button>
    </div>
  );
}
