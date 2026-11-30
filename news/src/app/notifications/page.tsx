import type { Metadata } from "next";
import { Suspense } from "react";
import NotificationsClient from "./NotificationsClient";

export const metadata: Metadata = { title: "Notifications" };

export default function NotificationsPage() {
  return (
    <Suspense>
      <NotificationsClient />
    </Suspense>
  );
}
