export type StoryStatus = "draft" | "pending" | "rejected" | "approved" | "published" | "unpublished";

export function canPublishWebStory(status: StoryStatus, role: string): boolean {
  if (role === "admin" && ["draft", "rejected"].includes(status)) return true;
  return ["admin", "editor"].includes(role) && ["approved", "unpublished"].includes(status);
}
