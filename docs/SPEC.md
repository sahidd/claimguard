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

The historical catalog is Section 1, Annexure I of the 22 July 2020 master circular, `IRDAI/HLT/REG/CIR/193/07/2020`. It contains List I (68 optional-cover items), List II (room), List III (procedure), and List IV (treatment, including diagnostics where specified). This resolves the brief's reversed List II/III mapping. Capture exact item numbers, qualifiers and page references. Check the source and applicable corrigenda before release. [2020 circular mirror](https://taxguru.in/corporate-law/master-circular-standardization-health-insurance-products.html) · [Annexure I tables](https://taxguru.in/wp-content/uploads/2020/07/Master-Circular-on-Standardization-of-Health-Insurance-Products-ANNEXURE.pdf#page=3)

Default to `IRDAI-2024-05-29` for a confirmed admission on or after 29 May 2024 and `IRDAI-2020-07-22` for older admissions. Allow a 2020 override for a legacy policy schedule and record its evidence. Annexure 6 of the 2024 circular is its supersession schedule. It includes the July 2020 catalog and the separate June 2020 proportionate-deduction circular. Preserve original catalog provenance and treat edition selection as a default for research and review. Require verified policy wording, including renewal and endorsements, and applicable dates before making a regulatory assertion. [Edition and evidence rules](IRDAI-RULES.md#edition-selection-and-catalog-provenance)

Check policy wording, schedule and add-ons before deciding coverage of List I items. A List II–IV match needs separately billed evidence and the relevant charging context. Account for cashless network arrangements and reimbursement policy terms. Fixed-price packages are outside the app's proportionate calculation. Evaluate overlapping positive charges for unbundling and honor documented complication and add-on exceptions. Apply the evidence and authority gates before making any claim about the resulting entitlement. [Proportionate and fixed-package evidence](IRDAI-RULES.md#proportionate-room-rent-evidence)

## Workflow requirements

1. **Single-bill audit.** Paste text or open a PDF, TXT, CSV or JSON file. Extract the PDF text layer in a bundled local worker. Identify scanned or low-confidence pages and support manual paste or correction. Show extracted rows, source locations, unparsed fragments and inferred columns. Let users confirm dates, totals and uncertain mappings. Audit every row for catalog context, duplicates, quantity/date anomalies, unbundled consumables, and arithmetic errors. Each finding links to its source and presents the calculation where relevant.
2. **Bill versus TPA.** Import the settlement through the same local review flow. Capture policy terms for room rent, add-ons, co-pay, deductible, sub-limits and their order and bases. Match explicit IDs first, then unique composites of normalized description or code, date and amount. Let the user confirm group mappings and allocations. Keep unmatched and ambiguous rows visible. Compare line/group/claim deductions on the same base and show stated versus computed figures. For aggregate-only settlements, show available checks and request itemization.
3. **Dual dispute kit.** Generate two editable drafts from user-selected findings. Letter A asks hospital billing to explain or correct duplicates, arithmetic and separate charges for List II–IV items. Letter B asks the insurer's Grievance Redressal Officer (GRO) for the clause, base, calculation and revised payment for uncited, disproportionate or miscalculated deductions. Include an escalation version for Bima Bharosa. Use exact item citations for list findings and verified clause citations where applicable. Use unresolved issues to ask for evidence. Count only unique, supported dispute amounts. Export via one-click Markdown, UTF-8 TXT or browser Print / Save as PDF. Supply personal fields only by user choice. In single-bill mode, Letter B remains an information request until settlement details are supplied. [IRDAI Bima Bharosa process](https://bimabharosa.irdai.gov.in/Home/CallCenter)

## Architecture and privacy

See the [architecture design](ARCHITECTURE.md) for the dependency graph, import contracts, privacy flow and component plan.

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
type CircularVersion = "IRDAI-2024-05-29" | "IRDAI-2020-07-22";
type EditionSelection =
  | { kind: "unresolved" }
  | { kind: "admission-default"; version: CircularVersion }
  | { kind: "manual"; version: CircularVersion }
  | { kind: "legacy-override"; version: "IRDAI-2020-07-22"; source: EvidenceRef };
type ListTarget =
  | { list: "I"; subsumedInto: null }
  | { list: "II"; subsumedInto: "room" }
  | { list: "III"; subsumedInto: "procedure" }
  | { list: "IV"; subsumedInto: "treatment" };
type CatalogEntry = ListTarget & {
  circularVersion: CircularVersion;
  itemNumber: number;
  officialName: string;
  aliases: readonly string[];
  source: { circular: string; annexure: "I"; page: number; url: string };
};
type ListCitation = {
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
  | "device" | "consumable" | "diagnostics" | "package" | "ambulance"
  | "doctor" | "surgeon" | "anesthetist" | "nursing" | "ot" | "other" | "unknown";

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
  actualRoomRatePerDayPaise?: Paise;
  limit?: RoomLimit;
  resolvedCapPerDayPaise?: Paise;
  evidence: readonly EvidenceRef[];
};

interface PolicyTerms {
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

type ParseConfidence = "HIGH" | "MEDIUM" | "LOW";
type ImportResult<T> = {
  document?: T;
  confidence: ParseConfidence;
  rowConfidence: readonly { source: EvidenceRef; confidence: ParseConfidence }[];
  unparsedLines: readonly { text: string; source: EvidenceRef; reason: string }[];
  issues: readonly { message: string; source?: EvidenceRef }[];
};

type CatalogRuleId = "CG-IRDAI-L1" | "CG-IRDAI-L2" | "CG-IRDAI-L3" | "CG-IRDAI-L4";
type OtherRuleId =
  | "CG-DUP-001" | "CG-MATH-001" | "CG-PROP-003" | "CG-TPA-UNCITED-001"
  | "invalid-quantity" | "invalid-date" | "match-review" | "room-cap"
  | "co-pay" | "deductible" | "sub-limit";
type DisputeRecipient = "HOSPITAL" | "INSURER_GRO";

type AuditFinding = {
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
type Balance = { billed: Paise; approved: Paise; deducted: Paise };

interface AuditReport {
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

type LetterDraft = {
  recipient: DisputeRecipient;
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

Evidence locators identify PDF pages and rows, CSV records, JSON pointers, text lines or local review fields. Explicit tariff values require provenance. Resolve the segment's room or ICU cap using its verified override when present, otherwise the corresponding confirmed policy cap. Only a resolved general-room cap can enable a proportionate deduction. On partial reconciliation, publish a claim-level balance only when that side's full comparable base is known. Keep inconsistent source totals in the settlement evidence and matched-only subtotals in supporting calculations. A partial or unavailable result includes its reasons.

### M4.2 import contracts

`parseHospitalBill` and `parseTpaSettlement` accept JSON objects, arrays, JSON text, delimited tables and pasted text. Their `Text` variants also accept individual lines or pages shaped as `{ page, lines }`. The web adapters decode UTF-8 files up to 5 MiB and extract PDF text locally up to 20 MiB and 150 pages. Empty pages require transcription or pasted OCR text.

Both return an `ImportResult` with a normalized `document`, row confidence, issues, numbered `unparsedLines` and `structuralLines` for recognized non-item evidence. Locations use one-based lines or page and line numbers, and JSON pointers for structured input. Explicit columns start at HIGH confidence. Inferred layouts use MEDIUM. Rejected rows and unresolved issues lower the overall result to LOW.

Money columns use rupees unless named with a `Paise` suffix. Use decimal strings for exact monetary values in JavaScript objects. The parser reads decimal tokens directly from JSON text. Credits carry nonnegative magnitudes and preserve their source signs. Invalid amounts require review. No missing monetary field defaults to zero.

- `ParsedBill` extends `Bill` with patient and claim references, room category and daily rate, summary amounts and `declaredTotalPaise`. Net payable takes precedence over grand, ordinary and gross totals. Subtotals, discounts and taxes stay outside charge rows. Each parsed row carries confidence, `amountPaise` and all matching catalog candidates. Policy applicability remains unresolved.
- `ParsedTpaSettlement` extends `TpaSettlement` with entry confidence and reported billed, approved and deducted paise where available. A single deduction exposes its reason, category and any reported clause. Multiple deductions retain their own source amounts, reasons and citations. Reconciliation and citation verification occur downstream.

### M4.3 audit API and accounting scope

`auditHospitalBill(bill, policy?, options?)` and `auditBillVsTpaSettlement(bill, settlement, policy?, options?)` accept the reviewed domain documents. Pass the parser's `document` and set `incompleteImport` while any material source fragments remain unresolved. Confirm inferred rows with `confirmedImport` after review. Omitting policy terms leaves policy steps unknown.

`EngineReport` extends `AuditReport`. Each finding retains its rule, status, severity, recipient and citations. `disputeTarget` mirrors the recipient. `evidenceStatus` distinguishes confirmed findings, review, missing tariff proof and missing package schedules. List I classifications have `exportable: false`. A reported clause alone cannot verify itself. Supply verified clauses, circular applicability evidence, confirmed group mappings, package inclusions and duplicate reviews through `AuditOptions`. Preserve the policy version, term, UIN, source and endorsements with the selected edition.

The engine nets explicit credits against their linked charges, removes supported hospital overcharges once, applies verified exclusions, direct caps or eligible room ratios, then executes confirmed policy steps in order. It rounds exact integer ratios half-up and distributes group residuals by largest remainder with line ID as the tie-breaker. Compare reported deductions across their common policy scope. A different distribution of the same claim deductible across rows can still reconcile.

`lines` and `waterfall.steps` are running balances for the supported calculations. Each step uses `billed` for its opening base, `deducted` for the adjustment and `approved` for its closing balance. `observedEntries` contains balanced settlement rows only. Use `reconciliation` for claim-level expected and observed balances. The waterfall reports separate invoice overstatement and overall hospital overcharges, then policy deductions and expected approval. On a complete comparison, insurer-disputable paise and potential recovery equal the positive difference between expected and observed approval after hospital corrections. Partial reports omit recovery. Unallocated header adjustments, ambiguous mappings, conflicting source totals and missing policy evidence require review.

`assertAuditInvariants(report)` runs before either API returns. It checks money ranges, conservation, line and step totals, payable amounts, recovery bounds and catalog citation identity. Malformed contracts, invalid policy rates and amounts outside the safe arithmetic range can reject the audit. Contradictory reported amounts remain source evidence.

### M4.4 dispute drafts

`buildDisputeLetters(report, options?)` returns two editable drafts in the shared `DisputeLetters` contract. Each draft follows the engine recipient and the selected exportable finding IDs in report order. Review findings ask for specific evidence. Personal and date fields come from explicit options and display placeholders when omitted.

The renderer counts each supported charge once using the engine's finding-level amount and charge key. For multiple selected confirmed findings about the same charge, it uses the largest supported amount. Recipient waterfall totals cap the request. Positive insurer requests require complete reconciliation. Empty drafts and drafts without a supported positive request omit `requestedPaise`.

The audit edition and the original citation version appear separately. A numbered citation from a different edition appears as a historical reference. This preserves the exact registry citation, including its URL, without asserting current applicability. The insurer draft includes escalation routes without day counts. Both formats share the same content, with imported text neutralised before rendering.

In review sections, ask for corroborating evidence and show reported figures. Expected amounts and priced corrections require a confirmed finding. In single-bill mode the insurer draft asks for settlement information. Escalation wording is reserved for settlement drafts.

### M4.5 browser workflow

The app imports local documents or synthetic samples in either mode. Review exposes source rows, unresolved fragments, overrides for dates and charges, and settlement mappings. The policy form covers one reviewed general-room stay and a separate ICU cap. It accepts a daily room amount, a percentage of sum insured, a verified room-category allowance, or an uncapped stay. Whole-claim adjustments use the remaining balance in the displayed order of deductible, sub-limit and co-pay. Leave terms unconfirmed when the documented order, scope or base differs.

The production app preloads all audit code and embeds PDF.js worker source in the application bundle. A blob worker reads PDF text only, including when the device disconnects after the app loads. The production CSP denies connections and limits scripts and styles to the app origin. Session clearing drops imports, results and draft edits, cancels pending reads and revokes local download URLs. Printing exposes only the chosen letter. The Bima Bharosa variant wraps the generated GRO draft with an escalation request.

The start screen offers one-click judge samples from the reviewed benchmark files. Vite bundles the original synthetic document text for use in memory, and the download links export the same text for manual file import. The comparison sample initializes the form with the included synthetic policy version and proportionate clause. Replacing either sample document removes these defaults. The user still reviews the imported rows before running the audit. [Judge sample guide](../README.md#test-it-in-2-minutes)

### M6.1 review changes

Conflicting or invalid imported admission dates leave the default edition unresolved. Refer to the 2024 disallowance clause only with explicit applicability evidence and a consistent date and policy period. A line marked as having added tax requires an explicit tax amount before pricing a correction. Text imports reject duplicate JSON keys. The browser asks to disable translation, spellcheck and autocomplete on document and draft text and keeps session data in memory. [Independent review evidence](../evidence/06-review.md)

### M5.1 reviewed synthetic cases

The [paired fixtures](../benchmarks/fixtures/cases/) exercise the parser, audit and draft contracts. The [coverage matrix](../evidence/05-test.md#coverage-matrix) records their scope. A complete payment comparison can still include unresolved billing questions.

- When a positive separate charge has several catalog candidates and relevant billing context, keep all candidates in a non-exportable `match-review` finding. Do not assign a unique list or price a correction from the label.
- Use reviewed original and repeat IDs regardless of invoice order. Apply the correction to the identified repeat after checking the group. If other rules also correct that charge, remove the supported amount only once.

## Deterministic rule matrix

Normalize first, establish provenance and match candidates, then evaluate billing and catalog findings, and finally reconcile and apply eligible settlement rules. Deduplicate findings by rule and source identity. Where rules overlap, the same paise can appear in multiple finding traces and only once in a reconciled dispute total.

| Rule | Trigger and outcome | Evidence and edge cases |
| --- | --- | --- |
| Catalog optional | Unique qualified List I match. Show optional-cover classification and compare with verified policy or rider. | Exact list citation and verified policy terms for a coverage conclusion. |
| Catalog bundle | Unique qualified List II, III or IV item independently billed in applicable context. | Exact item, related room/procedure/treatment charge and proof of separate billing. Included or zero-value rows carry no disputed charge. |
| Package unbundling | A separately billed List II–IV item or a surgeon, OT or room charge overlaps a package. | Check package period or parent link, same encounter and documented exclusions or add-ons. Confirm inclusion before asserting duplicate billing. |
| Duplicate | Group on normalized identity, date or encounter, quantity, unit, amount and kind. | Same source row imported twice is an import issue. Distinct administrations, lots or shifts can be legitimate. Confirm duplicates only with same-charge evidence. |
| Invalid quantity or date | Flag invalid calendars, nonpositive charge quantities paired with positive totals, and discharge before admission. | Carry original values. Review implausible quantities and service dates outside admission. Permit fractional units, documented corrections and policy-supported pre/post care. |
| Bill arithmetic | Compare row extensions and invoice totals using declared tax, discount and rounding conventions. | Keep line and header tax distinct, and apply discounts once. Ask for clarification when an amount's scope is unknown. |
| Matching | Compare explicit or confirmed line/group associations. Validate allocation totals. | Leave many-to-many groups unresolved when allocations are unavailable. Preserve unmatched lines and outstanding amounts. |
| Room or ICU cap | Compare a segment's room charge with its verified direct cap. | Verify the room category, duration and applicable rate. Check a distinct ICU cap independently of any room-rent ratio. |
| Proportionate | Calculate only on an over-cap room segment with a verified policy clause and explicit room-linked pricing. Flag a reported cut on a known exclusion immediately at high severity. An eligible candidate with unknown linkage produces `NEEDS_TARIFF_PROOF`. | The app excludes pharmacy, implants/devices, MRP consumables, standard non-room-linked diagnostics, ambulance, fixed packages and ICU. Require verified authority to assert a breach. |
| Uncited deduction | A positive disallowance lacks a verifiable applicable policy clause or regulatory basis. | Preserve the reported rationale. Distinguish absent, unverified and conflicting citations. |
| Settlement arithmetic | Compare approval and summed deductions with billed on the same base and scope. | Preserve inconsistent and out-of-range reported values. Separate deposits, prior payments and other transfers from approval math. |
| Co-pay, sub-limit and deductible | Apply confirmed steps in policy order. Compare each stated deduction and its base, scope and rate or remaining cap. | A sub-limit deducts the excess over remaining allowance, a deductible consumes its remaining balance and a co-pay takes the verified share of its specified base. Unknown sequence or terms prevent a definitive recomputation. |

### Financial invariants

- Parse Indian INR grouping, currency symbols and decimals exactly. Preserve raw signed discounts, credits and adjustment rows. Use a positive magnitude with a direction for normalized credits. Apply only confirmed allocations and flag credits that exceed their base.
- For every computed row, group and whole-claim balance require `0 <= deduction <= billed`, `0 <= approved <= billed`, and `approved + deducted === billed`. On that base payable equals approved. Apply each valid deduction at most once and cap it to the remaining base. An inconsistency in source amounts is a finding, and those source amounts stay outside computed balances.
- Use checked integer paise and exact rational intermediates (for example bigint). Validate basis points between 0 and 10,000. Default to half-up at the completed line extension and per deduction step when a source specifies no alternative. Compute the other side of a split by subtraction. Allocate rounding residuals with a stable largest-remainder ordering when line allocations must sum to a group amount. Surface an unexplained discrepancy and apply only documented source tolerances.
- Use `roomRentCapPerDayPaise / actualRoomRatePerDayPaise` as the payable fraction only when both rates are verified and actual exceeds the applicable room cap. Apply it to the verified eligible line base and retain the complement as the deduction. Split a room transfer only with evidence of timing or allocation. A ₹4,000/day cap and ₹5,000/day actual rate on a ₹10,001 eligible line yield ₹8,000.80 approved and ₹2,000.20 deducted.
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

Pull requests and pushes to main run typechecking, tests (including architecture and package boundaries), production build and privacy checks, a production dependency audit, and the synthetic browser preview. Pages uses the same verification before deploying its built artifact. A separate weekly workflow hashes the cited regulatory PDFs and opens or updates a maintainer review issue on a mismatch or fetch failure. The watcher uses public reference documents and leaves catalog and baseline updates to reviewed pull requests.

## Model and reasoning-effort benchmark

Build 20 synthetic hospital-bill/settlement pairs with independently reviewed gold outcomes at row and claim level. Include Indian formatting, multi-page extraction, dates and quantities, ambiguous aliases, legitimate repeats, packages, MRP, room transfers, ICU, credits, GST, missing clauses and mixed deductions. Include clean controls and cases requiring abstention. Keep expected labels out of candidate prompts.

Compare fast/low effort and high reasoning on the same commit, instructions, fixture order, tools and output schema. Compare effort within a model where possible. Use equal-effort comparisons for model differences and label any confounding. Run three fresh sessions per configuration where available. Record actual model and effort, harness version, time, tokens and observed cost, with unavailable metadata marked explicitly.

Measure citation and paise accuracy, detection precision/recall, false positives on clean controls, abstention and correct letter recipient/issue routing. Any violated financial invariant, data egress or fabricated authority fails the gate regardless of aggregate score. Report paired differences, per-fixture failures and small-sample limitations. Evaluate the app's deterministic baseline separately. Store results in [benchmark evidence](../evidence/benchmarks-model-comparison.md).

M5.2 uses a six-case synthetic subset. Its [candidate contract](../benchmarks/src/bench/contract.ts) records issue identity by rule and bill row IDs, the recipient and letter inclusion decision, disputed paise, audit and citation editions, row and claim balances, and both request totals. A null amount indicates missing support or an omitted request. The same projection is applied to the app's separate deterministic run. Each candidate receives raw inputs, the output contract, and the fixed catalog and rules. The scorer reads the golden outcomes in a separate step.
