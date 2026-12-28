import type {
  Bill, Category, DeductionKind, EvidenceRef, IsoDate, LineItem, Paise, PolicyCitation, PolicyTerms,
  TpaSettlement,
} from "@claimguard/irdai-catalog";

export const p = (n: number) => n as Paise;
export const day = "2025-01-01" as IsoDate;
export const ref: EvidenceRef = { documentId: "policy", locator: "p.4" };
export const clause: PolicyCitation = { kind: "policy-clause", clause: "4.2", version: "v1", source: ref };
export const source = (n: number) => ({ raw: n + " paise", paise: p(n), source: ref });
export const terms: PolicyTerms = {
  version: "v1", edition: { kind: "unresolved" }, claimType: "cashless", source: ref,
  roomRentCapPerDayPaise: p(400000), icuCapPerDayPaise: p(450000),
  stay: (["room", "icu"] as const).map(unit => ({
    id: unit, from: day, through: day, unit, actualRoomRatePerDayPaise: p(500000), evidence: [ref],
  })),
  conditions: { status: "confirmed", orderedSteps: [] },
  proportionate: { enabled: true, associated: { categories: ["surgeon", "doctor", "nursing", "ot", "procedure", "anesthetist"] }, source: clause },
};
export function line(id: string, category: Category = "doctor", amount = 10000, description: string = category): LineItem {
  return { id, category, description, statedAmount: source(amount), serviceDate: day, encounterRef: "A",
    kind: "charge", taxTreatment: "none", pricing: "unknown", separateCharge: "yes",
    source: { documentId: "bill", locator: id } };
}
export function linked(item: LineItem, linked = true): LineItem {
  return { ...item, tariffLinkedToRoom: linked, tariffEvidence: { origin: "bill", source: item.source } };
}
export function bill(...lines: LineItem[]): Bill {
  return { schemaVersion: 1, id: "bill", admission: day, currency: "INR", lines };
}
export function entry(item: LineItem, cut: number, kind: DeductionKind = "proportionate", citation?: string): TpaSettlement["entries"][number] {
  const amount = item.statedAmount!.paise!;
  return {
    id: "t-" + item.id, billLineRefs: [item.id], source: { documentId: "TPA", locator: item.id },
    billed: source(amount), approved: source(amount - cut), deductions: [{
      id: "d-" + item.id, amount: source(cut), kind, ...(citation && { reportedCitation: citation }),
    }],
  };
}
export function sheet(...entries: TpaSettlement["entries"]): TpaSettlement {
  return { schemaVersion: 1, id: "TPA", currency: "INR", stated: {}, entries };
}
