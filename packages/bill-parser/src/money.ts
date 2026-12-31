import type { EvidenceRef, Paise, SourceAmount } from "@claimguard/irdai-catalog";

// Signed paise are intermediate values. Domain Paise always holds a magnitude.
export function parseMoneyToPaise(input: string | number): number | null {
  let value = String(input).trim().replace(/\s+/g, " ").replace(/\u2212/g, "-");
  const accounting = value.startsWith("(") && value.endsWith(")");
  if (accounting) value = value.slice(1, -1).trim();

  const parts = /^([+-]?)\s*(?:₹|rs\.?|inr)?\s*([+-]?)\s*([\d,]+)(?:\.(\d{1,2}))?(?:\s*\/-)?$/i.exec(value);
  if (!parts) return null;
  const [, before, after, whole = "", fraction = ""] = parts;
  if ((before && after) || (accounting && (before || after))) return null;
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})$/.test(whole)) return null;

  const paise = Number(whole.replaceAll(",", "") + fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(paise)) return null;
  return paise && (accounting || before === "-" || after === "-") ? -paise : paise;
}

export function readAmount(
  value: unknown,
  source: EvidenceRef,
  inPaise = false,
  allowCredit = false,
): SourceAmount {
  if (typeof value === "object" && value !== null && "raw" in value) {
    return readAmount(value.raw, source, false, allowCredit);
  }
  if (typeof value !== "number" && typeof value !== "string") throw new Error("Invalid amount");
  const raw = String(value).trim();
  const amount = inPaise ? (/^-?\d+$/.test(raw) ? Number(raw) : null) : parseMoneyToPaise(raw);
  if (amount === null || !Number.isSafeInteger(amount) || (!allowCredit && amount < 0)) {
    throw new Error("Invalid or out-of-range amount");
  }
  return { raw, paise: Math.abs(amount) as Paise, source };
}
