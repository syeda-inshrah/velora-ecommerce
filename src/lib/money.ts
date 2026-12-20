export function formatCents(cents: number): string {
  const whole = Math.trunc(cents / 100).toLocaleString("en-US");
  const rest = cents % 100;
  return rest ? `$${whole}.${String(rest).padStart(2, "0")}` : `$${whole}`;
}

/** "64", "64.5" or "$64.50" to integer cents, without floating-point arithmetic. */
export function parseDollars(input: string): number | null {
  const m = /^\$?\s*(\d{1,6})(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}
