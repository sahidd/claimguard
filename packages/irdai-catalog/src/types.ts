export type Brand<T, Name extends string> = T & { readonly __brand: Name };
export type Paise = Brand<number, "Paise">;
export type IsoDate = Brand<string, "IsoDate">;
export type DecimalQuantity = Brand<string, "DecimalQuantity">;
export type BasisPoints = Brand<number, "BasisPoints">;
export type Id = string;

export type EvidenceRef = { documentId: Id; locator: string; excerpt?: string };
export type SourceAmount = { raw: string; paise?: Paise; source: EvidenceRef };
export type Applicability = "confirmed" | "historical" | "unknown";
export type CircularVersion = "IRDAI-2024-05-29" | "IRDAI-2020-07-22";
export type EditionSelection =
  | { kind: "unresolved" }
  | { kind: "admission-default"; version: CircularVersion }
  | { kind: "manual"; version: CircularVersion }
  | { kind: "legacy-override"; version: "IRDAI-2020-07-22"; source: EvidenceRef };
export type ListTarget =
  | { list: "I"; subsumedInto: null }
  | { list: "II"; subsumedInto: "room" }
  | { list: "III"; subsumedInto: "procedure" }
  | { list: "IV"; subsumedInto: "treatment" };
export type CatalogEntry = ListTarget & {
  circularVersion: CircularVersion;
  itemNumber: number;
  officialName: string;
  aliases: readonly string[];
  source: { circular: string; annexure: "I"; page: number; url: string };
};
export type ListCitation = {
  kind: "irdai-list";
  circular: string;
  circularVersion: CircularVersion;
  annexure: "I";
  list: "I" | "II" | "III" | "IV";
  itemNumber: number;
  page: number;
  sourceUrl: string;
  applicability: Applicability;
};
export type PolicyCitation = {
  kind: "policy-clause";
  version: string;
  clause: string;
  source: EvidenceRef;
};
export type Citation =
  | ListCitation
  | PolicyCitation
  | {
      kind: "irdai-clause";
      circular: string;
      version: string;
      clause: string;
      sourceUrl: string;
      applicability: Applicability;
    };

export type Category =
  | "room" | "icu" | "procedure" | "treatment" | "pharmacy" | "implant"
  | "device" | "consumable" | "diagnostics" | "package" | "ambulance"
  | "doctor" | "surgeon" | "anesthetist" | "nursing" | "ot" | "other" | "unknown";

export interface LineItem {
  id: Id;
  description: string;
  category: Category;
  providerCode?: string;
  serviceDate?: IsoDate;
  encounterRef?: string;
  quantity?: DecimalQuantity;
  unit?: string;
  unitPaise?: Paise;
  taxPaise?: Paise;
  discountPaise?: Paise;
  statedAmount?: SourceAmount;
  kind: "charge" | "credit" | "included";
  taxTreatment: "included" | "added" | "none" | "unknown";
  creditForLineId?: Id;
  isPackage?: boolean;
  packagePeriod?: { from: IsoDate; through: IsoDate; source: EvidenceRef };
  packageLineId?: Id;
  packageException?: {
    packageLineId: Id;
    kind: "excluded-complication" | "non-package-add-on";
    source: EvidenceRef;
  };
  staySegmentId?: Id;
  separateCharge: "yes" | "no" | "unknown";
  pricing: "mrp" | "fixed" | "standard" | "room-dependent" | "unknown";
  tariffLinkedToRoom?: boolean;
  tariffEvidence?: { origin: "bill" | "tariff-schedule" | "user"; source: EvidenceRef };
  source: EvidenceRef;
}

export interface Bill {
  schemaVersion: 1;
  id: Id;
  currency: "INR";
  admission?: IsoDate;
  discharge?: IsoDate;
  issued?: IsoDate;
  hospital?: string;
  invoiceRef?: string;
  lines: readonly LineItem[];
  invoiceTax?: SourceAmount;
  invoiceDiscount?: SourceAmount;
  statedTotal?: SourceAmount;
}

export type Scope = "claim" | { lineIds: readonly Id[] } | { categories: readonly Category[] };
export type PolicyStep = { id: Id; source: PolicyCitation; scope: Scope } & (
  | { kind: "deductible" | "sub-limit"; remaining: Paise }
  | { kind: "co-pay"; rate: BasisPoints }
);
export type RoomLimit =
  | { kind: "uncapped" }
  | { kind: "amount"; dailyPaise: Paise }
  | { kind: "percent"; rate: BasisPoints; sumInsured: Paise }
  | { kind: "category"; name: string; confirmedEligibleDailyPaise?: Paise };
export type StaySegment = {
  id: Id;
  unit: "room" | "icu";
  from: IsoDate;
  through: IsoDate;
  actualRoomRatePerDayPaise?: Paise;
  limit?: RoomLimit;
  resolvedCapPerDayPaise?: Paise;
  evidence: readonly EvidenceRef[];
};

export interface PolicyTerms {
  version: string;
  productUin?: string;
  source?: EvidenceRef;
  from?: IsoDate;
  through?: IsoDate;
  endorsements?: readonly EvidenceRef[];
  edition: EditionSelection;
  roomRentCapPerDayPaise?: Paise;
  icuCapPerDayPaise?: Paise;
  claimType: "cashless" | "reimbursement" | "unknown";
  stay: readonly StaySegment[];
  proportionate?: {
    enabled: boolean;
    associated: Scope;
    source: PolicyCitation;
  };
  optionalCover?: readonly {
    item: ListCitation & { list: "I" };
    status: "covered" | "excluded";
    source: PolicyCitation;
  }[];
  conditions:
    | { status: "unknown" }
    | { status: "confirmed"; orderedSteps: readonly PolicyStep[] };
}

export type DeductionKind =
  | "room-cap" | "proportionate" | "exclusion" | "sub-limit"
  | "deductible" | "co-pay" | "other" | "unknown";
export type SettlementDeduction = {
  id: Id;
  amount: SourceAmount;
  kind: DeductionKind;
  reason?: string;
  reportedCitation?: string;
};

export interface TpaSettlement {
  schemaVersion: 1;
  id: Id;
  currency: "INR";
  issued?: IsoDate;
  reference?: string;
  stated: { billed?: SourceAmount; approved?: SourceAmount; deducted?: SourceAmount };
  entries: readonly {
    id: Id;
    billLineRefs?: readonly string[];
    description?: string;
    serviceDate?: IsoDate;
    billed?: SourceAmount;
    approved?: SourceAmount;
    deductions: readonly SettlementDeduction[];
    source: EvidenceRef;
  }[];
}

export type ParseConfidence = "HIGH" | "MEDIUM" | "LOW";
export type ImportResult<T> = {
  document?: T;
  confidence: ParseConfidence;
  rowConfidence: readonly { source: EvidenceRef; confidence: ParseConfidence }[];
  unparsedLines: readonly { text: string; source: EvidenceRef; reason: string }[];
  issues: readonly { message: string; source?: EvidenceRef }[];
};

export type CatalogRuleId = "CG-IRDAI-L1" | "CG-IRDAI-L2" | "CG-IRDAI-L3" | "CG-IRDAI-L4";
export type OtherRuleId =
  | "CG-DUP-001" | "CG-MATH-001" | "CG-PROP-003" | "CG-TPA-UNCITED-001"
  | "invalid-quantity" | "invalid-date" | "match-review" | "room-cap"
  | "co-pay" | "deductible" | "sub-limit";
export type DisputeRecipient = "HOSPITAL" | "INSURER_GRO";

export type AuditFinding = {
  id: Id;
  status: "confirmed" | "review";
  severity: "info" | "warning" | "error";
  recipient: DisputeRecipient;
  exportable: boolean;
  message: string;
  billLineIds: readonly Id[];
  settlementEntryIds: readonly Id[];
  evidence: readonly EvidenceRef[];
  reportedAmount?: SourceAmount;
  expectedPaise?: Paise;
  calculation?: string;
} & (
  | {
      rule: CatalogRuleId;
      citations: readonly [ListCitation, ...Citation[]];
    }
  | {
      rule: "CG-PROP-001";
      code: "WRONGFUL_PROPORTIONATE_DEDUCTION";
      citations: readonly Citation[];
    }
  | {
      rule: "CG-PROP-002";
      code: "NEEDS_TARIFF_PROOF";
      citations: readonly Citation[];
    }
  | {
      rule: "CG-PKG-001";
      code: "PACKAGE_UNBUNDLING";
      citations: readonly Citation[];
    }
  | { rule: OtherRuleId; citations: readonly Citation[] }
);
export type Balance = { billed: Paise; approved: Paise; deducted: Paise };

export interface AuditReport {
  schemaVersion: 1;
  mode: "bill" | "settlement";
  billId: Id;
  settlementId?: Id;
  edition: EditionSelection;
  catalogVersion: string;
  rulesVersion: string;
  findings: readonly AuditFinding[];
  matches: readonly {
    billLineIds: readonly Id[];
    settlementEntryIds: readonly Id[];
    status: "matched" | "ambiguous" | "unmatched";
    allocation?: readonly { lineId: Id; entryId: Id; paise: Paise }[];
  }[];
  reconciliation:
    | { status: "unavailable"; reasons: readonly string[] }
    | {
        status: "partial" | "complete";
        observed?: Balance;
        expected?: Balance;
        reasons: readonly string[];
      };
}

export type LetterDraft = {
  recipient: DisputeRecipient;
  subject: string;
  findingIds: readonly Id[];
  requestedPaise?: Paise;
  markdown: string;
  plainText: string;
};
export interface DisputeLetters {
  hospital: LetterDraft;
  insurer: LetterDraft;
}
