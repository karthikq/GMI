const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function inclusiveGst(total: number) {
  const baseAmount = money(total / 1.18);
  const gst = money(total - baseAmount);
  const cgstAmount = money(gst / 2);
  return { baseAmount, cgstAmount, sgstAmount: money(gst - cgstAmount) };
}

export function billingPeriodEnd(value: Date): Date {
  const date = new Date(value);
  const day = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + 1);
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  date.setDate(Math.min(day, lastDay));
  return date;
}
