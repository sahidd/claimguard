# ClaimGuard product and technical specification

## Purpose and scope

Hospital bills, policy schedules and third-party administrator (TPA) settlements describe the same admission at different levels of detail. ClaimGuard helps policyholders find billing errors, reconcile what was approved or deducted, and request corrections with evidence they can verify.

ClaimGuard is an open-source auditor for Indian indemnity hospital claims, both cashless and reimbursement. The target is a ₹0 GitHub Pages deployment for the GeeksforGeeks × OpenAI Build with Codex challenge. Fixed-benefit policies, final coverage adjudication and automatic complaint submission are outside scope. The report distinguishes reproducible errors, potentially disputable charges and missing evidence.

| Persona | Primary need |
| --- | --- |
| Patient or caregiver | Identify specific charges to raise with hospital billing. |
| Insured claimant | Trace TPA deductions to bill lines, policy terms and calculations. |
| Claims advocate | Verify evidence and prepare an editable grievance. |

## Authority and applicability

The historical catalog is Section 1, Annexure I of the 22 July 2020 master circular, `IRDAI/HLT/REG/CIR/193/07/2020`. It contains List I (68 optional-cover items), List II (room), List III (procedure), and List IV (treatment, including diagnostics where specified). This resolves the brief's reversed List II/III mapping. Capture exact item numbers, qualifiers and page references. Check the source and applicable corrigenda before release. [2020 circular](https://compfie.aparajitha.com/wp-content/uploads/2020/07/23072020_FCC_04.pdf) · [Annexure I tables](https://taxguru.in/wp-content/uploads/2020/07/Master-Circular-on-Standardization-of-Health-Insurance-Products-ANNEXURE.pdf#page=3)

The 29 May 2024 master circular, `IRDAI/HLT/CIR/PRO/84/5/2024`, supersedes instruments listed in Annexure 6, including the 2020 standardization circular and the separate 11 June 2020 proportionate-deduction circular, `IRDAI/HLT/REG/CIR/151/06/2020`. The latter identifies pharmacy and consumables, implants and devices, and diagnostics in clause 4, differential billing in clause 6, and ICU in clause 7. Design must establish applicability by claim, policy version and date, including renewal, amendments and transition terms, before enabling definitive regulatory outcomes. Use historical reference findings when applicability remains unresolved. [2024 circular, Chapter III IV](https://stableinvestor.com/wp-content/uploads/2024/06/Master-Circular-Health-Insurance-29052024.pdf#page=17) · [2024 Annexure 6](https://actuariesindia.org/sites/default/files/inline-files/6.%20Annexure%20to%20Master%20Circular%20on%20Health%20Insurance%20Business%2029052024.pdf#page=43) · [2020 proportionate-deduction circular](https://gicpensioners.com/images/circulars/20200914095723-guidelines_-norms-on-proportionate-deductions.pdf#page=1)

Check policy wording, schedule and add-ons before deciding coverage of List I items. A List II–IV match needs separately billed evidence and the relevant charging context. Account for cashless network arrangements and reimbursement policy terms. Verify package terms and pricing separately. A fixed package has no blanket exemption stated in the historical proportionate-deduction circular.

## Workflow requirements

1. **Single-bill audit.** Paste text or open a PDF, TXT, CSV or JSON file. Extract the PDF text layer in a bundled local worker. Identify scanned or low-confidence pages and support manual paste or correction. Show extracted rows, source locations, unparsed fragments and inferred columns. Let users confirm dates, totals and uncertain mappings. Audit every row for catalog context, duplicates, quantity/date anomalies, unbundled consumables, and arithmetic errors. Each finding links to its source and presents the calculation where relevant.
2. **Bill versus TPA.** Import the settlement through the same local review flow. Capture policy terms for room rent, add-ons, co-pay, deductible, sub-limits and their order and bases. Match explicit IDs first, then unique composites of normalized description or code, date and amount. Let the user confirm group mappings and allocations. Keep unmatched and ambiguous rows visible. Compare line/group/claim deductions on the same base and show stated versus computed figures. For aggregate-only settlements, show available checks and request itemization.
3. **Dual dispute kit.** Generate two editable drafts from user-selected findings. Letter A asks hospital billing to explain or correct duplicates, arithmetic and separate charges for List II–IV items. Letter B asks the insurer's Grievance Redressal Officer (GRO) for the clause, base, calculation and revised payment for uncited, disproportionate or miscalculated deductions. Include an escalation version for Bima Bharosa. Use exact item citations for list findings and verified clause citations where applicable. Use unresolved issues to ask for evidence. Count only unique, supported dispute amounts. Export via one-click Markdown, UTF-8 TXT or browser Print / Save as PDF. Supply personal fields only by user choice. In single-bill mode, Letter B remains an information request until settlement details are supplied. [IRDAI Bima Bharosa process](https://bimabharosa.irdai.gov.in/Home/CallCenter)

## Architecture and privacy

| Directory | Responsibility |
| --- | --- |
| `packages/irdai-catalog` | Versioned typed entries and source references, qualifiers, aliases and context for each subsumption rule. |
| `packages/bill-parser` | Parse text, CSV and JSON and normalize extracted PDF text, preserving source evidence and import issues. |
| `packages/policy-engine` | Deterministic classification, matching, rule evaluation and financial reconciliation. |
| `packages/dispute-kit` | Structured drafts, plain-text and Markdown renderers. |
| `apps/web` | React, TypeScript and Vite. Browser import, local PDF extraction, review UI, download and print. |
| `benchmarks/` | Golden fixtures, property generators, benchmark harness and scoring. |

GitHub Pages serves static files. Keep sensitive inputs and derived data in browser memory. Clearing the session drops document references and revokes export URLs. Treat document content as untrusted text, disable PDF actions and external resource loading, and bound file sizes and page counts. Bundle all assets. Once loaded, the app must support complete auditing and export offline. Use synthetic inputs in CI and challenge evidence.

## Domain contracts

These proposed version-1 normalized TypeScript contracts require runtime validation. Paise is a nonnegative safe integer. Source amounts preserve original strings for malformed and signed values. Quantities use exact decimal strings. Dates are validated calendar dates. Missing optional properties indicate unknown fields unless stated otherwise.

```ts
type Brand<T, Name extends string> = T & { readonly __brand: Name };
type Paise = Brand<number, "Paise">;
type IsoDate = Brand<string, "IsoDate">;
type DecimalQuantity = Brand<string, "DecimalQuantity">;
type BasisPoints = Brand<number, "BasisPoints">;
type Id = string;

type EvidenceRef = { documentId: Id; locator: string; excerpt?: string };
type SourceAmount = { raw: string; paise?: Paise; source: EvidenceRef };
type Applicability = "confirmed" | "historical" | "unknown";
type ListCitation = {
  kind: "irdai-list";
  circular: string;
  version: string;
  annexure: "I";
  list: "I" | "II" | "III" | "IV";
  item: number;
  page: number;
  sourceUrl: string;
  applicability: Applicability;
};
type PolicyCitation = {
  kind: "policy-clause";
  version: string;
  clause: string;
  source: EvidenceRef;
};
type Citation =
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

type Category =
  | "room" | "icu" | "procedure" | "treatment" | "pharmacy" | "implant"
  | "consumable" | "diagnostics" | "package" | "other" | "unknown";

interface LineItem {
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
  packageLineId?: Id;
  staySegmentId?: Id;
  separateCharge: "yes" | "no" | "unknown";
  pricing: "mrp" | "fixed" | "room-dependent" | "unknown";
  source: EvidenceRef;
}

interface Bill {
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

type Scope = "claim" | { lineIds: readonly Id[] } | { categories: readonly Category[] };
type PolicyStep = { id: Id; source: PolicyCitation; scope: Scope } & (
  | { kind: "deductible" | "sub-limit"; remaining: Paise }
  | { kind: "co-pay"; rate: BasisPoints }
);
type RoomLimit =
  | { kind: "uncapped" }
  | { kind: "amount"; dailyPaise: Paise }
  | { kind: "percent"; rate: BasisPoints; sumInsured: Paise }
  | { kind: "category"; name: string; confirmedEligibleDailyPaise?: Paise };
type StaySegment = {
  id: Id;
  unit: "room" | "icu";
  from: IsoDate;
  through: IsoDate;
  actualDailyPaise: Paise;
  limit?: RoomLimit;
  evidence: readonly EvidenceRef[];
};

interface PolicyTerms {
  version: string;
  productUin?: string;
  from?: IsoDate;
  through?: IsoDate;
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

type DeductionKind =
  | "room-cap" | "proportionate" | "exclusion" | "sub-limit"
  | "deductible" | "co-pay" | "other" | "unknown";
type SettlementDeduction = {
  id: Id;
  amount: SourceAmount;
  kind: DeductionKind;
  reason?: string;
  reportedCitation?: string;
};

interface TpaSettlement {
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

type RuleId =
  | "duplicate" | "invalid-quantity" | "invalid-date" | "unbundled"
  | "bill-math" | "match-review" | "room-cap" | "proportionate"
  | "deduction-basis" | "settlement-math" | "co-pay" | "deductible" | "sub-limit";

type AuditFinding = {
  id: Id;
  status: "confirmed" | "review";
  severity: "info" | "warning" | "error";
  message: string;
  billLineIds: readonly Id[];
  settlementEntryIds: readonly Id[];
  evidence: readonly EvidenceRef[];
  reportedAmount?: SourceAmount;
  expectedPaise?: Paise;
  calculation?: string;
} & (
  | {
      rule: "catalog-optional" | "catalog-bundle";
      citations: readonly [ListCitation, ...Citation[]];
    }
  | { rule: RuleId; citations: readonly Citation[] }
);
type Balance = { billed: Paise; approved: Paise; deducted: Paise };

interface AuditReport {
  schemaVersion: 1;
  mode: "bill" | "settlement";
  billId: Id;
  settlementId?: Id;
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

type LetterDraft = {
  recipient: string;
  subject: string;
  findingIds: readonly Id[];
  requestedPaise?: Paise;
  markdown: string;
  plainText: string;
};
interface DisputeLetters {
  hospital: LetterDraft;
  insurer: LetterDraft;
}
```

Evidence locators identify PDF pages and rows, CSV records, JSON pointers or text lines. On partial reconciliation, publish a claim-level balance only when that side's full comparable base is known. Keep inconsistent source totals in the settlement evidence and matched-only subtotals in supporting calculations. A partial or unavailable result includes its reasons.

## Deterministic rule matrix

Normalize first, establish provenance and match candidates, then evaluate billing and catalog findings, and finally reconcile and apply eligible settlement rules. Deduplicate findings by rule and source identity. Where rules overlap, the same paise can appear in multiple finding traces and only once in a reconciled dispute total.

| Rule | Trigger and outcome | Evidence and edge cases |
| --- | --- | --- |
| Catalog optional | Unique qualified List I match. Show optional-cover classification and compare with verified policy or rider. | Exact list citation and verified policy terms for a coverage conclusion. |
| Catalog bundle | Unique qualified List II, III or IV item independently billed in applicable context. | Exact item, related room/procedure/treatment charge and proof of separate billing. Included or zero-value rows carry no disputed charge. |
| Unbundled consumables | A positive charge overlaps a documented parent package or bundled service. | Check package inclusion and the same use. Ambiguity prompts review. |
| Duplicate | Group on normalized identity, date or encounter, quantity, unit, amount and kind. | Same source row imported twice is an import issue. Distinct administrations, lots or shifts can be legitimate. Confirm duplicates only with same-charge evidence. |
| Invalid quantity or date | Flag invalid calendars, nonpositive charge quantities paired with positive totals, and discharge before admission. | Carry original values. Review implausible quantities and service dates outside admission. Permit fractional units, documented corrections and policy-supported pre/post care. |
| Bill arithmetic | Compare row extensions and invoice totals using declared tax, discount and rounding conventions. | Keep line and header tax distinct, and apply discounts once. Ask for clarification when an amount's scope is unknown. |
| Matching | Compare explicit or confirmed line/group associations. Validate allocation totals. | Leave many-to-many groups unresolved when allocations are unavailable. Preserve unmatched lines and outstanding amounts. |
| Room or ICU cap | Compare a segment's room charge with its verified direct cap. | Verify the room category, duration and applicable rate. Check a distinct ICU cap independently of any room-rent ratio. |
| Proportionate | Apply only on an over-cap stay segment with an applicable verified clause and proven room-category differential pricing for the line. Flag an applied deduction on an established exemption or room-independent price. | Check pharmacy/medicines, implants/stents, consumables including MRP, diagnostics and ICU against applicable authority. Verify fixed package tariff terms. Review unknown segment, tariff or policy basis. |
| Uncited deduction | A positive disallowance lacks a verifiable applicable policy clause or regulatory basis. | Preserve the reported rationale. Distinguish absent, unverified and conflicting citations. |
| Settlement arithmetic | Compare approval and summed deductions with billed on the same base and scope. | Preserve inconsistent and out-of-range reported values. Separate deposits, prior payments and other transfers from approval math. |
| Co-pay, sub-limit and deductible | Apply confirmed steps in policy order. Compare each stated deduction and its base, scope and rate or remaining cap. | A sub-limit deducts the excess over remaining allowance, a deductible consumes its remaining balance and a co-pay takes the verified share of its specified base. Unknown sequence or terms prevent a definitive recomputation. |

### Financial invariants

- Parse Indian INR grouping, currency symbols and decimals exactly. Preserve raw signed discounts, credits and adjustment rows. Use a positive magnitude with a direction for normalized credits. Apply only confirmed allocations and flag credits that exceed their base.
- For every computed row, group and whole-claim balance require `0 <= deduction <= billed`, `0 <= approved <= billed`, and `approved + deducted === billed`. On that base payable equals approved. Apply each valid deduction at most once and cap it to the remaining base. An inconsistency in source amounts is a finding, and those source amounts stay outside computed balances.
- Use checked integer paise and exact rational intermediates (for example bigint). Validate basis points between 0 and 10,000. Default to half-up at the completed line extension and per deduction step when a source specifies no alternative. Compute the other side of a split by subtraction. Allocate rounding residuals with a stable largest-remainder ordering when line allocations must sum to a group amount. Surface an unexplained discrepancy and apply only documented source tolerances.
- Use `min(eligibleDaily, actualDaily) / actualDaily` as the payable fraction only when both rates are verified and the actual denominator is positive. Compute the proportionate deduction against the verified eligible line base and retain the complement. Split a room transfer only with evidence of timing or allocation. Example on the historical formula when applicable. With eligible ₹4,000/day, actual ₹5,000/day, and a ₹10,001 eligible line, the ratio yields ₹8,000.80 approved and ₹2,000.20 deducted.
- Compute declared tax and discounts in the recorded order, respecting all-inclusive prices. The audit checks arithmetic for declared GST entries. Unknown coverage bases, implied tax treatment and contradictory amounts require review before issuing a corrected claim total.

## Codex lifecycle

| Stage | Output and exit criteria |
| --- | --- |
| 1 Understand | Frame workflows, review primary references, document scope and draft contracts, initialize Git and evidence. |
| 2 Design | Verify source applicability and qualify catalog matches. Refine domain contracts, import/review/export flows and privacy and accessibility checks. |
| 3 Plan | Define vertical slices and acceptance criteria. Lock the golden-suite composition and scoring protocol. |
| 4 Build | Implement the verified catalog, parsers, engine, UI and both letters in runnable slices. |
| 5 Test | Run typecheck, unit, property, fixture, privacy, and end-to-end import/export checks. Run model benchmarks and record failures. |
| 6 Review | Independently review authority, financial rules, untrusted inputs, usability and evidence. Resolve release blockers and rerun checks. |
| 7 Ship | Build with the repository Pages base path, deploy, verify live import/export and offline use after load, and tag a release. |
| 8 Automate | Gate pull requests, automate Pages builds and schedule reference review using public material and synthetic fixtures. |

## Model and reasoning-effort benchmark

Build 20 synthetic hospital-bill/settlement pairs with independently reviewed gold outcomes at row and claim level. Include Indian formatting, multi-page extraction, dates and quantities, ambiguous aliases, legitimate repeats, packages, MRP, room transfers, ICU, credits, GST, missing clauses and mixed deductions. Include clean controls and cases requiring abstention. Keep expected labels out of candidate prompts.

Compare fast/low effort and high reasoning on the same commit, instructions, fixture order, tools and output schema. Compare effort within a model where possible. Use equal-effort comparisons for model differences and label any confounding. Run three fresh sessions per configuration where available. Record actual model and effort, harness version, time, tokens and observed cost, with unavailable metadata marked explicitly.

Measure citation and paise accuracy, detection precision/recall, false positives on clean controls, abstention and correct letter recipient/issue routing. Any violated financial invariant, data egress or fabricated authority fails the gate regardless of aggregate score. Report paired differences, per-fixture failures and small-sample limitations. Evaluate the app's deterministic baseline separately. Store results in [benchmark evidence](../evidence/benchmarks-model-comparison.md).
