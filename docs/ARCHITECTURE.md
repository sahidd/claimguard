# ClaimGuard architecture

The [product specification](SPEC.md) owns the domain contracts. The [IRDAI rule matrix](IRDAI-RULES.md) owns triggers, authority and letter routing.

## Monorepo dependency graph

Arrows point from consumer to provider. The parser uses the catalog for alias candidates and preserves ambiguity. The engine uses the catalog for qualified matches and receives typed documents and policy facts from its caller. The Dispute Kit consumes the engine's report and recipient routes.

```mermaid
flowchart TD
  Web["apps/web"] --> Parser["bill-parser"]
  Web --> Engine["policy-engine"]
  Web --> Kit["dispute-kit"]
  Web --> Catalog["irdai-catalog"]
  Parser --> Catalog
  Engine --> Catalog
  Engine -->|document and import contracts| Parser
  Kit -->|report contracts| Engine
  Bench["benchmarks"] --> Parser
  Bench --> Engine
  Bench --> Kit
  Bench --> Catalog
```

Packages publish explicit entry points. Catalog owns the source registry and aliases, parser owns normalized import contracts, engine owns policy inputs and audit outputs, and dispute-kit owns letter drafts and text renderers. Packages use deterministic TypeScript with standard ECMAScript APIs. DOM, React, Node runtime APIs, filesystem, network, browser storage, and PDF imports are forbidden in packages, including type-only DOM and React imports. The web app owns environment adapters. Benchmarks are a leaf consumer with synthetic fixtures and may drive the app from outside the package graph. The architecture tests in npm run verify check the workspace manifests, source imports, public package entry points and cycles.

## Single-bill data flow

```mermaid
flowchart LR
  Input["PDF / TXT / CSV / JSON / paste / sample"] --> Adapter["Local PDF text worker or direct text decode"]
  Adapter --> Parser["Parse, normalize, retain unparsed lines"]
  Parser --> Review["Review confidence and confirm field edits"]
  Review --> Bill["Normalized bill and source evidence"]
  Bill --> Audit["Catalog, duplicate, package and arithmetic rules"]
  Context["Edition and optional policy terms"] --> Audit
  Audit --> Dashboard["Findings and source citations"]
  Dashboard --> Letters["Hospital draft and insurer information request"]
```

The review screen permits local edits and a fresh audit. Import errors stay visible. A complete corrected total requires comparable, validated source amounts. Each finding can open the original page or row excerpt in the app.

## Settlement comparison data flow

```mermaid
flowchart LR
  Bill["Reviewed bill"] --> Match["Match bill and settlement rows"]
  TPA["Locally parsed and reviewed TPA settlement"] --> Match
  Match --> Review["Confirm ambiguous groups and allocations"]
  Review --> Audit["Run bill checks and reconcile TPA deductions"]
  Terms["Policy version, caps, pricing and confirmed evidence"] --> Audit
  Audit --> Findings["Findings and reconciliation waterfall"]
  Findings --> Letters["Hospital Billing and Insurer GRO drafts"]
  Letters --> Exports["Copy / Markdown / TXT / Print to PDF"]
```

Use explicit refs, then a unique composite match. Keep ambiguous and unmatched rows. Check policy bases and order before calculating expected steps. An aggregate-only statement can support aggregate checks and an itemization request. The waterfall shows reported and expected amounts on comparable bases with step, opening balance, deduction, closing balance, cited rule and evidence. Unknown steps display an unresolved state, and a verified subtotal keeps its own scope.

## Local runtime and privacy

- Bundle a pinned `pdfjs-dist` worker and required PDF resources as static assets. Pass local `File` bytes in memory. Extract page text and coordinates. Disable document scripting and render extracted fields as text. Ignore embedded actions and external references. TXT, CSV and JSON adapters decode local bytes and delegate parsing to pure TypeScript.
- Detect scans by an empty or insufficient usable text layer. Offer manual paste or row correction. Use an initial 20 MiB and 150-page PDF ceiling, and a 5 MiB text import ceiling, with worker cancellation and a visible error on limit or malformed input. These are proposed implementation limits for Stage 3 acceptance tests.
- GitHub Pages serves the bundle under the repository base path. Load required audit assets on startup so a complete review, audit and export work after disconnecting. Use zero external API calls, remote resources, telemetry, hosted OCR or model services. Keep sample data bundled and synthetic.
- Keep data in memory and out of logs, URLs, storage, service-worker caches and telemetry. Reset clears the session state and revokes local export URLs. Copy, download and browser print run only on a user action. Source links open only on demand with no claim data or referrer.

## Monetary arithmetic

One INR equals 100 paise. Validate external numeric strings, explicit direction for credits, and safe integer amounts. Compute quantity extensions, basis-point steps and exact ratios using integer intermediates such as `bigint`. Apply deterministic half-up rounding to each completed line extension or settlement step by default. For nonnegative numerator `n` and positive denominator `d`, use `floor((2 × n + d) / (2 × d))`. Apply a verified source rounding convention when required. Reconcile at the documented GST/discount scope.

For proportionate payables, round `remainingEligiblePaise × capPaise / actualRatePaise` once. Deduct the complementary difference. Allocate group remainders in stable line-ID order among equal fractional remainders. Assert safe integers, `0 <= deducted <= billed`, `0 <= approved <= billed` and `approved + deducted === billed` at every published scope. Report rejected source totals and arithmetic failures with source evidence. A rejected balance cannot become an expected amount.

## Import errors and confidence

Assess rows by the weakest material field. Explicit schema fields or reliably aligned table cells with valid values and no competing parse yield `HIGH`. One viable interpretation with inferred column mapping, wrapped text or an unconfirmed format yields `MEDIUM`. Conflicting mappings, failed validation, insufficient text, or unresolved material fields yield `LOW`. A monetary or date fact needed for a confirmed finding must be high confidence or explicitly confirmed by the user. Regulatory applicability and factual verification remain separate from parse confidence.

`unparsedLines[]` contains every candidate fragment that cannot be normalized, with the original text, source locator and reason. Known headers, page markers and totals receive explicit dispositions. The review highlights partial imports and records user edits with provenance. Unsupported, encrypted or unreadable files produce a recoverable error and preserve other valid imports. Restore no claim data after reload.

## Web component plan

```text
+-------------------------------------------------------------+
| ClaimGuard        [Single Bill | Bill vs. TPA] [Clear session] |
| Bill [Choose file] [Paste] [Sample bills v]                   |
| Settlement [Choose file] [Paste]         comparison mode only |
| Import review      [Rows] [Unparsed lines] [Original excerpt] |
| Policy Terms       [Edition] [Caps] [Tariff] [Policy clauses] |
| [Run audit]                                                  |
| Findings           [Severity] [Rule] [IRDAI citation badges]  |
| Reconciliation     [Step | Reported | Expected | Balance]     |
| Dispute preview    [Hospital | Insurer GRO] [Selected issues] |
| [Copy] [Download Markdown / TXT] [Print / Save as PDF]         |
+-------------------------------------------------------------+
```

| Component | Responsibility |
| --- | --- |
| `ModeSwitcher` and `DocumentInput` | Accessible mode selector, import/paste and synthetic sample picker. Preserve confirmed bill edits when switching modes. |
| `ImportReview` | Source excerpts, editable rows, confidence labels, ignored structural lines and unresolved fragments. |
| `PolicyTermsPanel` | Display default edition and override basis, confirm stay segments, separate caps, policy clauses, tariff and package exceptions. |
| `FindingsDashboard` | Filter findings by severity, review status and recipient. Citation badges show the original instrument, section/page/list/item when applicable, and authority status. |
| `ReconciliationWaterfall` | Accessible table for comparison mode with step arithmetic, unmatched balances and unresolved terms. |
| `DisputePreview` | Two editable drafts with issue selection and explicit copy, download and print actions. Print only the active draft. |

Use keyboard operability, visible focus, meaningful text alongside severity colors, and screen-reader feedback for import or audit completion. Stack panels at narrow widths and label scrollable tables. Keep samples and file fields equally discoverable without requiring real data.
