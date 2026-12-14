import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import PaymentManagement from "@/components/admin/PaymentManagement";
import { getSessionUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Payment management", robots: { index: false } };

export default async function PaymentManagementPage() {
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  if (user.role !== "admin") redirect("/");
  return (
    <>
      <header className="page-head">
        <p className="kicker">Admin</p>
        <h1>Payments</h1>
        <p>PayU transactions and read-only historical Cashfree records.</p>
        <p><Link href="/admin" className="more">← Admin dashboard</Link></p>
      </header>
      <PaymentManagement />
    </>
  );
}
