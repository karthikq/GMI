import { collections, connect } from "./db";

export type AdminAuditActor = {
  id: string;
  name?: string;
  role?: string;
};

export async function recordAdminAction(input: {
  actor: AdminAuditActor;
  action: string;
  targetType: string;
  targetId?: string;
  details?: Record<string, string | number | boolean | null>;
}): Promise<void> {
  await connect();
  await collections.adminAuditLog.insertOne({
    actorId: input.actor.id,
    actorName: String(input.actor.name ?? "Administrator").slice(0, 160),
    ...(input.actor.role ? { actorRole: input.actor.role.slice(0, 40) } : {}),
    action: input.action.slice(0, 80),
    targetType: input.targetType.slice(0, 80),
    ...(input.targetId ? { targetId: input.targetId.slice(0, 120) } : {}),
    ...(input.details ? { details: input.details } : {}),
    createdAt: new Date(),
  });
}
