// Small audit hook for admin overrides — writes to the shared auditLog
// collection so direct publishes (which bypass the approval queue) are still
// attributable.
import { collections, connect } from "./db";

export async function recordAuditNote(
  actor: { id: string; email?: string; role?: string; name?: string },
  action: string,
  target: string,
  detail?: string,
): Promise<void> {
  try {
    await connect();
    await collections.auditLog.insertOne({
      userId: actor.id,
      userEmail: actor.email,
      action,
      target,
      detail,
      at: new Date(),
    } as never);
  } catch {}
}
