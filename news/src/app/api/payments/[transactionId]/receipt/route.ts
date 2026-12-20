import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { BUSINESS_DETAILS } from "@/lib/business";
import { collections, connect } from "@/lib/db";
import { PLANS } from "@/lib/plans";

function pdfText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/[()\\]/g, "\\$&")
    .slice(0, 150);
}

function createReceiptPdf(lines: string[]): string {
  const wrappedLines = lines.flatMap((line) => {
    const text = pdfText(line);
    const parts: string[] = [];
    for (let start = 0; start < text.length; start += 80) {
      parts.push(text.slice(start, start + 80));
    }
    return parts.length ? parts : [""];
  });
  const commands = [
    "BT",
    "/F1 12 Tf",
    "50 790 Td",
    ...wrappedLines.flatMap((line, index) => [
      ...(index ? ["0 -24 Td"] : []),
      `(${pdfText(line)}) Tj`,
    ]),
    "ET",
  ].join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(commands, "ascii")} >>\nstream\n${commands}\nendstream`,
  ];
  let document = "%PDF-1.4\n";
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(document, "ascii"));
    document += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(document, "ascii");
  document += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) {
    document += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  document += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return document;
}

function receiptDate(value: Date): string | undefined {
  if (!Number.isFinite(value.getTime())) return undefined;
  return value.toISOString();
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ transactionId: string }> },
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const { transactionId } = await params;
  if (!transactionId || transactionId.length > 160) {
    return NextResponse.json({ error: "Receipt not found." }, { status: 404 });
  }

  await connect();
  const payment = await collections.payments.findOne({
    provider: "cashfree",
    $or: [{ transactionId }, { providerPaymentId: transactionId }],
    ...(user.role === "admin" ? {} : { userId: new ObjectId(user.id) }),
  });
  const validStatus = ["success", "paid", "completed"].includes(
    String(payment?.status ?? "").toLowerCase(),
  );
  if (
    !payment ||
    payment.verified !== true ||
    !validStatus ||
    typeof payment.amount !== "number" ||
    !Number.isFinite(payment.amount) ||
    payment.amount <= 0
  ) {
    return NextResponse.json({ error: "A verified receipt is not available." }, { status: 404 });
  }

  const customer = payment.userId
    ? await collections.users.findOne({ _id: payment.userId }, { projection: { name: 1, email: 1 } })
    : null;
  const plan = PLANS.find((item) => item.id === payment.planId);
  const currency = /^[A-Z]{3}$/.test(payment.currency ?? "") ? payment.currency! : "INR";
  const paymentReference = payment.providerPaymentId ?? transactionId;
  const paymentMethod = payment.paymentMethod?.trim().toUpperCase();
  const method = paymentMethod && [
    "UPI",
    "CARD",
    "NETBANKING",
    "NET BANKING",
    "WALLET",
    "ENACH",
    "CASHFREE",
  ].includes(paymentMethod)
    ? paymentMethod
    : undefined;
  const amount = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(payment.amount);
  const paymentDate = payment.paidAt ? receiptDate(payment.paidAt) : undefined;
  const lines = [
    "GOOD MORNING INDIAN - PAYMENT RECEIPT",
    "Informational receipt; not a GST tax invoice.",
    `Business: ${BUSINESS_DETAILS.name}`,
    `Proprietor: ${BUSINESS_DETAILS.proprietor}`,
    `Support: ${BUSINESS_DETAILS.email}`,
    `Customer: ${customer?.name ?? "Account holder"}`,
    `Customer email: ${customer?.email ?? "Not available"}`,
    `Transaction ID: ${payment.transactionId ?? transactionId}`,
    `Cashfree payment reference: ${paymentReference}`,
    `Plan: ${plan?.name ?? payment.planId ?? "Subscription"}`,
    `Amount: ${currency} ${amount}`,
    `Payment method: ${method ?? "Not recorded"}`,
    ...(paymentDate ? [`Payment date: ${paymentDate}`] : []),
  ];
  const pdf = createReceiptPdf(lines);
  return new Response(pdf, {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="gmi-receipt-${encodeURIComponent(transactionId)}.pdf"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
