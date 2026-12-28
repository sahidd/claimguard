import type { Balance, Paise } from "@claimguard/irdai-catalog";

export function valid(value: unknown): value is Paise {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function money(value: number | bigint): Paise {
  const amount = Number(value);
  if (!valid(amount)) throw new RangeError("Expected nonnegative safe integer paise");
  return amount;
}

export function sum(values: readonly number[]): Paise {
  return money(values.reduce((total, value) => total + BigInt(money(value)), 0n));
}

export function halfUp(n: bigint, d: bigint): Paise {
  if (n < 0n || d <= 0n) throw new RangeError("Invalid monetary fraction");
  return money((2n * n + d) / (2n * d));
}

export function extension(quantity: string, unit: number): Paise {
  if (!/^\d+(?:\.\d+)?$/.test(quantity) || quantity.length > 100) throw new RangeError("Invalid quantity");
  const digits = quantity.split(".")[1]?.length ?? 0;
  return halfUp(BigInt(quantity.replace(".", "")) * BigInt(unit), 10n ** BigInt(digits));
}

export function balance(billed: number, deducted: number): Balance {
  return { billed: money(billed), deducted: money(deducted), approved: money(billed - deducted) };
}

// Residual paise go to the largest fractional shares, then the smallest stable ID.
export function allocate(amount: Paise, rows: readonly { id: string; approved: Paise }[]) {
  const total = sum(rows.map(row => row.approved));
  if (amount > total) throw new RangeError("Allocation exceeds available balance");
  const divisor = BigInt(total || 1);
  const shares = rows.map(({ id, approved }) => {
    const product = BigInt(amount) * BigInt(approved);
    return { id, share: money(product / divisor), remainder: product % divisor };
  });
  shares.sort((a, b) => a.remainder === b.remainder ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    : a.remainder > b.remainder ? -1 : 1);
  const residual = amount - sum(shares.map(row => row.share));
  return new Map(shares.map(({ id, share }, i) => [id, money(share + (i < residual ? 1 : 0))]));
}
