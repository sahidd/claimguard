import { selectCircularVersion } from "@claimguard/irdai-catalog";
import type {
  AuditFinding, AuditReport, Balance, Bill, CatalogRuleId, Citation, DeductionKind,
  EditionSelection, EvidenceRef, LineItem, ListCitation, OtherRuleId, Paise, PolicyCitation,
  PolicyTerms, Scope, SourceAmount, TpaSettlement,
} from "@claimguard/irdai-catalog";
import { money, valid } from "./money.js";

export type Entry = TpaSettlement["entries"][number];
export interface AuditOptions {
  edition?: EditionSelection;
  confirmedImport?: boolean;
  incompleteImport?: boolean;
  reviewedSettlement?: boolean;
  // Explicit evidence for facts that cannot be inferred from amount or category.
  verified2020Norms?: EvidenceRef;
  verified2024SettlementRule?: EvidenceRef;
  packageInclusions?: readonly { packageId: string; lineId: string; source: EvidenceRef }[];
  duplicateReviews?: readonly { originalId: string; repeatId: string; sameService: boolean; source: EvidenceRef }[];
  confirmedGroups?: readonly { entryId: string; lineIds: readonly string[] }[];
  verifiedClauses?: readonly { kind: DeductionKind; scope: Scope; source: PolicyCitation }[];
  conflictingTariffIds?: readonly string[];
}

type EvidenceStatus = "CONFIRMED" | "REVIEW" | "NEEDS_TARIFF_PROOF" | "NEEDS_PACKAGE_SCHEDULE";
export type Finding = AuditFinding & {
  disputeTarget: AuditFinding["recipient"];
  evidenceStatus: EvidenceStatus;
  deductionId?: string;
  reportedCitation?: string;
  billItems?: readonly { id: string; description: string; billedPaise?: Paise }[];
  disputedCharge?: { key: string; paise: Paise };
};
export interface Step extends Balance {
  kind: DeductionKind | "hospital";
  lineIds: string[];
  calculation: string;
  citations: readonly Citation[];
  evidence: readonly EvidenceRef[];
}
export interface AuditLine extends Balance {
  id: string;
  hospitalDisputablePaise: Paise;
  adjustments: Partial<Record<Step["kind"], Paise>>;
}
export interface Waterfall {
  totalBilledPaise?: Paise;
  invoiceOverstatementPaise: Paise;
  hospitalDisputablePaise: Paise;
  policyValidDeductionsPaise?: Paise;
  insurerDisputablePaise?: Paise;
  expectedNetPayablePaise?: Paise;
  actualTpaApprovedPaise?: Paise;
  potentialRecoveryPaise?: Paise;
  steps: readonly Step[];
}
export interface EngineReport extends AuditReport {
  findings: readonly Finding[];
  lines: readonly AuditLine[];
  observedEntries: readonly (Balance & { id: string })[];
  waterfall: Waterfall;
  policy: Pick<PolicyTerms, "version" | "productUin" | "from" | "through" | "endorsements" | "source">;
}

type Issue = {
  message: string;
  lines?: readonly LineItem[];
  entries?: readonly Entry[];
  evidence?: readonly EvidenceRef[];
  insurer?: boolean;
  confirmed?: boolean;
  severity?: AuditFinding["severity"];
  packageReview?: boolean;
  reportedAmount?: SourceAmount | undefined;
  expectedPaise?: Paise | undefined;
  calculation?: string;
  deductionId?: string;
  reportedCitation?: string | undefined;
  disputedCharge?: Finding["disputedCharge"] | undefined;
} & (
  | { rule: CatalogRuleId; citations: [ListCitation, ...Citation[]] }
  | { rule: OtherRuleId | "CG-PROP-001" | "CG-PROP-002" | "CG-PKG-001"; citations?: readonly Citation[] }
);

export function date(value?: string): boolean {
  if (!value || !/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const parsed = new Date(value);
  return parsed.getUTCFullYear() > 0 && parsed.toISOString().startsWith(value);
}
export function evidence(value?: EvidenceRef): value is EvidenceRef {
  return Boolean(value?.documentId?.trim() && value.locator?.trim());
}
export function covers(scope: Scope, line: LineItem) {
  return scope === "claim" || ("lineIds" in scope ? scope.lineIds.includes(line.id) : scope.categories.includes(line.category));
}
export function fixed(line: LineItem) {
  return line.isPackage === true && line.pricing === "fixed";
}
export function trusted(row: LineItem | Entry) {
  return !("confidence" in row) || row.confidence === "HIGH";
}
export const emptyPolicy: PolicyTerms = {
  version: "", edition: { kind: "unresolved" }, claimType: "unknown", stay: [], conditions: { status: "unknown" },
};

export class Audit {
  readonly edition: EditionSelection;
  readonly findings: Finding[] = [];
  readonly reasons = new Set<string>();
  readonly lines = new Map<string, AuditLine>();
  readonly steps: Step[] = [];
  readonly observedEntries: (Balance & { id: string })[] = [];
  readonly matches: AuditReport["matches"][number][] = [];
  readonly items = new Map<string, LineItem>();
  readonly cover = new Map<string, NonNullable<PolicyTerms["optionalCover"]>[number]>();
  readonly reviewed: boolean;
  readonly inTerm: boolean;
  expectedKnown = true;
  invoiceOverstatement = money(0);
  total: Paise | undefined;

  constructor(readonly bill: Bill, readonly policy: PolicyTerms, readonly options: AuditOptions,
              readonly settlement?: TpaSettlement) {
    for (const doc of [bill, settlement]) {
      if (doc && (doc.schemaVersion !== 1 || doc.currency !== "INR" || !doc.id.trim())) {
        throw new TypeError("Expected an INR document with schema version 1 and an ID");
      }
    }
    for (const records of [bill.lines, settlement?.entries ?? [], policy.stay,
      policy.conditions.status === "confirmed" ? policy.conditions.orderedSteps : []]) {
      const ids = new Set<string>();
      for (const row of records) {
        if (!row.id.trim() || ids.has(row.id)) throw new TypeError("Missing or duplicate ID");
        ids.add(row.id);
        if (("deductions" in row || "description" in row) && !evidence(row.source)) throw new TypeError("Missing row evidence");
      }
    }
    for (const item of bill.lines) {
      if (!item.description.trim() || !["charge", "included", "credit"].includes(item.kind)) throw new TypeError("Invalid bill line");
      for (const value of [item.unitPaise, item.taxPaise, item.discountPaise]) if (value !== undefined) money(value);
      this.items.set(item.id, item);
    }
    for (const value of [policy.roomRentCapPerDayPaise, policy.icuCapPerDayPaise]) if (value !== undefined) money(value);
    for (const s of policy.stay) {
      if (s.actualRoomRatePerDayPaise !== undefined) money(s.actualRoomRatePerDayPaise);
      if (s.resolvedCapPerDayPaise !== undefined) money(s.resolvedCapPerDayPaise);
      if (s.limit?.kind === "amount") money(s.limit.dailyPaise);
      if (s.limit?.kind === "percent" && (!valid(s.limit.rate) || s.limit.rate > 10000)) throw new RangeError("Invalid room rate");
    }
    const selection = options.edition ?? policy.edition;
    this.edition = selection.kind === "unresolved" || selection.kind === "admission-default"
      ? date(bill.admission) ? { kind: "admission-default", version: selectCircularVersion(bill.admission) }
        : { kind: "unresolved" }
      : selection;
    if (this.edition.kind !== "unresolved" && !["IRDAI-2020-07-22", "IRDAI-2024-05-29"].includes(this.edition.version)) {
      throw new TypeError("Invalid edition");
    }
    if (this.edition.kind === "legacy-override" && (!evidence(this.edition.source) ||
        this.edition.version !== "IRDAI-2020-07-22")) throw new TypeError("Missing legacy basis");
    this.reviewed = !options.incompleteImport && (options.confirmedImport === true ||
      (bill.lines.every(trusted) && (settlement?.entries.every(trusted) ?? true)));
    if (!this.reviewed) this.block("Confirm incomplete or low-confidence imports.");
    this.inTerm = (!policy.from && !policy.through) || Boolean(date(bill.admission) &&
      (!policy.from || (date(policy.from) && policy.from <= bill.admission!)) &&
      (!policy.through || (date(policy.through) && policy.through >= bill.admission!)));
    if (!this.inTerm) this.block("Confirm the policy period for this admission.");
  }

  verified(clause?: PolicyCitation): clause is PolicyCitation {
    return this.inTerm && clause?.kind === "policy-clause" && !!clause.version.trim() &&
      clause.version === this.policy.version && !!clause.clause.trim() &&
      !/^(?:none|n\/?a|unknown|[-–—]+)$/i.test(clause.clause.trim()) && evidence(clause.source);
  }

  block(reason: string) {
    this.reasons.add(reason);
    this.expectedKnown = false;
  }

  add(issue: Issue) {
    const { rule, lines = [], entries = [], reportedAmount, expectedPaise } = issue;
    const confirmed = !!issue.confirmed && this.reviewed;
    const recipient = issue.insurer || entries.length ? "INSURER_GRO" : "HOSPITAL";
    const severity = issue.severity ?? "warning";
    const extra = issue.evidence ?? [];
    const citations = issue.citations ?? [];
    const common = {
      id: "finding-" + (this.findings.length + 1), recipient, disputeTarget: recipient, severity,
      message: issue.message, exportable: severity !== "info",
      status: confirmed ? "confirmed" : "review",
      evidenceStatus: confirmed ? "CONFIRMED" : issue.packageReview ? "NEEDS_PACKAGE_SCHEDULE" :
        rule === "CG-PROP-002" ? "NEEDS_TARIFF_PROOF" : "REVIEW",
      billLineIds: lines.map(line => line.id), settlementEntryIds: entries.map(entry => entry.id),
      billItems: lines.map(line => ({
        id: line.id, description: line.description,
        ...(valid(line.statedAmount?.paise) && { billedPaise: line.statedAmount.paise }),
      })),
      ...(confirmed && issue.disputedCharge && issue.disputedCharge.paise > 0 && { disputedCharge: issue.disputedCharge }),
      evidence: [...lines.map(line => line.source), ...entries.map(entry => entry.source), ...extra,
        ...(reportedAmount ? [reportedAmount.source] : [])],
      ...(reportedAmount && { reportedAmount: valid(reportedAmount.paise) ? reportedAmount :
        { raw: reportedAmount.raw, source: reportedAmount.source } }),
      ...(expectedPaise !== undefined && { expectedPaise }),
      ...(issue.calculation && { calculation: issue.calculation }),
      ...(issue.deductionId && { deductionId: issue.deductionId }),
      ...(issue.reportedCitation && { reportedCitation: issue.reportedCitation }),
    } as const;
    if (rule === "CG-PROP-001") this.findings.push({ ...common, rule, citations, code: "WRONGFUL_PROPORTIONATE_DEDUCTION" });
    else if (rule === "CG-PROP-002") this.findings.push({ ...common, rule, citations, code: "NEEDS_TARIFF_PROOF" });
    else if (rule === "CG-PKG-001") this.findings.push({ ...common, rule, citations, code: "PACKAGE_UNBUNDLING" });
    else if (rule === "CG-IRDAI-L1" || rule === "CG-IRDAI-L2" ||
             rule === "CG-IRDAI-L3" || rule === "CG-IRDAI-L4") {
      this.findings.push({ ...common, rule, citations: issue.citations });
    } else this.findings.push({ ...common, rule, citations });
  }

  apply(rows: AuditLine[], step: Omit<Step, keyof Balance | "lineIds">, shares: Map<string, Paise>) {
    const opening = money(rows.reduce((n, row) => n + row.approved, 0));
    let deducted = 0;
    for (const row of rows) {
      const amount = shares.get(row.id) ?? 0;
      row.approved = money(row.approved - amount);
      row.deducted = money(row.deducted + amount);
      row.adjustments[step.kind] = money((row.adjustments[step.kind] ?? 0) + amount);
      if (step.kind === "hospital") row.hospitalDisputablePaise = money(amount);
      deducted += amount;
    }
    this.steps.push({ ...step, billed: opening, approved: money(opening - deducted),
      deducted: money(deducted), lineIds: rows.map(row => row.id) });
  }
}
