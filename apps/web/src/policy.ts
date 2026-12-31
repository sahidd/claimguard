import { parseMoneyToPaise } from "@claimguard/bill-parser";
import { matchCatalogItem } from "@claimguard/irdai-catalog";
import type { BasisPoints, EvidenceRef, IsoDate, LineItem, Paise, PolicyCitation, PolicyStep, PolicyTerms } from "@claimguard/irdai-catalog";

export const reviewSource = (locator: string): EvidenceRef => ({ documentId: "local-review", locator });
export const moneyText = (paise?: number) => paise === undefined ? "" :
  (BigInt(paise) / 100n) + "." + String(BigInt(paise) % 100n).padStart(2, "0");
export const rupees = (paise?: number) => paise === undefined ? "Unresolved" :
  "₹" + moneyText(paise).replace(/(\d+)(\d{3})\./, (_, prefix: string, last: string) =>
    prefix.replace(/\B(?=(\d{2})+$)/g, ",") + "," + last + ".");

export function amount(value: string, label: string): Paise | undefined {
  if (!value.trim()) return;
  const parsed = parseMoneyToPaise(value);
  if (parsed === null || parsed < 0) throw new Error("Enter a valid nonnegative amount for " + label + ".");
  return parsed as Paise;
}
export function date(value: string, label: string): IsoDate | undefined {
  if (!value) return;
  const parsed = new Date(value);
  if (!/^\d{4}-\d\d-\d\d$/.test(value) || !Number.isFinite(+parsed) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error("Enter a valid " + label + ".");
  }
  return value as IsoDate;
}

export const policyDefaults = {
  edition: "auto", legacyBasis: "", version: "", sumInsured: "", limit: "unknown", roomCap: "", actual: "",
  icuCap: "", icuActual: "", copay: "", deductible: "", sublimit: "", coverage: "unknown",
  optionalClause: "", deductibleClause: "", sublimitClause: "", copayClause: "",
  capClause: "", proportionateClause: "", confirmed: false, claimType: "unknown",
};
export type PolicyForm = typeof policyDefaults;

export function makePolicy(form: PolicyForm, lines: readonly LineItem[], admission?: IsoDate, discharge?: IsoDate): PolicyTerms {
  const verified = form.confirmed;
  const terms: PolicyTerms = {
    version: form.version.trim(), edition: { kind: "unresolved" }, claimType: form.claimType === "cashless" || form.claimType === "reimbursement" ? form.claimType : "unknown",
    stay: [], conditions: { status: "unknown" },
  };
  if (form.edition === "legacy") {
    if (!form.legacyBasis.trim()) throw new Error("Record the basis for the legacy edition.");
    terms.edition = { kind: "legacy-override", version: "IRDAI-2020-07-22", source: { ...reviewSource("Legacy edition"), excerpt: form.legacyBasis.trim() } };
  } else if (form.edition === "2024" || form.edition === "2020") {
    terms.edition = { kind: "manual", version: form.edition === "2020" ? "IRDAI-2020-07-22" : "IRDAI-2024-05-29" };
  }
  if (!verified) return terms;
  if (!terms.version) throw new Error("Enter the reviewed policy version before confirming terms.");
  terms.source = reviewSource("Reviewed policy " + terms.version);
  const clause = (value: string, label: string): PolicyCitation => {
    if (!value.trim()) throw new Error("Enter the policy clause for " + label + ".");
    return { kind: "policy-clause", version: terms.version, clause: value.trim(), source: reviewSource(label) };
  };
  const sumInsured = amount(form.sumInsured, "sum insured");
  let cap = amount(form.roomCap, "room limit");
  if (form.limit === "percent") {
    if (cap === undefined || cap > 10000 || !sumInsured) throw new Error("A percentage room limit needs a percentage from 0 to 100 and the sum insured.");
    cap = Number((BigInt(sumInsured) * BigInt(cap) + 5000n) / 10000n) as Paise;
  }
  const actual = amount(form.actual, "actual room rate");
  const icuCap = amount(form.icuCap, "ICU limit");
  const icuActual = amount(form.icuActual, "actual ICU rate");
  const stay: PolicyTerms["stay"][number][] = [];
  if (form.limit !== "unknown") {
    if (!admission) throw new Error("Confirm an admission date for the room limit.");
    const evidence = clause(form.capClause, "room limit").source;
    const base = { id: "room", unit: "room" as const, from: admission, through: discharge ?? admission, evidence: [evidence] };
    if (form.limit === "uncapped") stay.push({ ...base, limit: { kind: "uncapped" } });
    else {
      if (cap === undefined || !actual) throw new Error("Enter the verified daily room cap and actual rate.");
      terms.roomRentCapPerDayPaise = cap;
      stay.push({ ...base, actualRoomRatePerDayPaise: actual, resolvedCapPerDayPaise: cap, limit: { kind: "amount", dailyPaise: cap } });
    }
  }
  if (icuCap !== undefined || icuActual !== undefined) {
    if (!admission || icuCap === undefined || !icuActual) throw new Error("ICU requires admission, cap and actual daily rate.");
    const evidence = clause(form.capClause, "ICU limit").source;
    terms.icuCapPerDayPaise = icuCap;
    stay.push({ id: "icu", unit: "icu", from: admission, through: discharge ?? admission, actualRoomRatePerDayPaise: icuActual, evidence: [evidence] });
  }
  terms.stay = stay;
  if (form.proportionateClause.trim()) terms.proportionate = {
    enabled: true, associated: { categories: ["doctor", "nursing", "anesthetist", "ot", "procedure", "surgeon"] },
    source: clause(form.proportionateClause, "associated expense clause"),
  };
  const orderedSteps: PolicyStep[] = [];
  const deductible = amount(form.deductible, "deductible");
  const sublimit = amount(form.sublimit, "sub-limit");
  const copay = amount(form.copay, "co-pay percentage");
  if (deductible) orderedSteps.push({ kind: "deductible", id: "deductible", scope: "claim", remaining: deductible, source: clause(form.deductibleClause, "deductible") });
  if (sublimit !== undefined) orderedSteps.push({ kind: "sub-limit", id: "sub-limit", scope: "claim", remaining: sublimit, source: clause(form.sublimitClause, "sub-limit") });
  if (copay) {
    if (copay > 10000) throw new Error("Enter a co-pay percentage from 0 to 100.");
    orderedSteps.push({ kind: "co-pay", id: "co-pay", scope: "claim", rate: Number(copay) as BasisPoints, source: clause(form.copayClause, "co-pay") });
  }
  terms.conditions = { status: "confirmed", orderedSteps };
  if (form.coverage === "covered" || form.coverage === "excluded") {
    const status = form.coverage;
    const source = clause(form.optionalClause, "verified List I items");
    const matched = new Map<number, NonNullable<PolicyTerms["optionalCover"]>[number]>();
    for (const line of lines) {
      const item = matchCatalogItem(line.description)?.listCitation;
      if (item?.list === "I") matched.set(item.itemNumber, { item: { ...item, list: "I" }, status, source });
    }
    terms.optionalCover = [...matched.values()];
  }
  return terms;
}
