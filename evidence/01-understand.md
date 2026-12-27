# 01 Understand

## Problem framing

A claimant must trace hospital bill entries and TPA deductions to the same admission and decide whether to ask the hospital to correct the invoice or the insurer to explain the settlement. Single-bill review can begin before a TPA decision. The later comparison highlights questionable deductions and missing policy evidence.

## Constraints and assumptions

- Stage 1 documents the foundation. Catalog transcription, implementation, testing and deployment belong to later stages.
- The target is a zero-backend GitHub Pages app for Indian INR indemnity claims, including cashless and reimbursement workflows.
- Real claims and findings stay in browser memory unless the user exports them. CI and model benchmarks use synthetic claims.
- PDF extraction can lose table structure. Review uncertain rows and use manual paste for scans that lack a text layer. Missing policy terms and ambiguous matches require review.

## Decisions and rationale

| Decision | Rationale |
| --- | --- |
| Preserve raw figures separately from computed balances | A contradictory settlement remains evidence. Integer paise and exact rates preserve accounting invariants in the computed ledger. |
| Keep parsing, catalog, rules and letters in pure TypeScript packages | Tests can exercise deterministic results independently of browser-specific file handling, extraction and printing. |
| Verify provenance and applicability before asserting violations | Similar aliases can appear under different catalog rules. A historical rule may not govern a newer claim. |
| Use exact item citations for catalog findings and actual clauses for room-rent rules | Each authority should be traceable to its own instrument, without manufacturing a list citation. |
| Route hospital and insurer issues into separate letters | The hospital controls its invoice and the insurer controls settlement and grievance replies. |
| Use MIT | Standard open-source reuse terms cover the project's own work. |

## Source review

- The issued 2020 circular groups Lists I–IV in Annexure I. List I has 68 entries, List II covers room charges and List III covers procedures. The spec follows the source ordering. [Annexure I](https://taxguru.in/wp-content/uploads/2020/07/Master-Circular-on-Standardization-of-Health-Insurance-Products-ANNEXURE.pdf#page=3)
- The 2024 circular supersedes the two 2020 circulars used in the spec. Stage 2 needs the operative sources by claim and policy version. The historical proportionate circular covers room-dependent billing and specified exemptions. Fixed packages require tariff and policy evidence. [2024 circular](https://stableinvestor.com/wp-content/uploads/2024/06/Master-Circular-Health-Insurance-29052024.pdf#page=17) · [Annexure 6](https://actuariesindia.org/sites/default/files/inline-files/6.%20Annexure%20to%20Master%20Circular%20on%20Health%20Insurance%20Business%2029052024.pdf#page=43) · [2020 proportionate circular](https://gicpensioners.com/images/circulars/20200914095723-guidelines_-norms-on-proportionate-deductions.pdf#page=1)
- Bima Bharosa provides the escalation channel. Users review local drafts before deciding what to submit. [Bima Bharosa process](https://bimabharosa.irdai.gov.in/Home/CallCenter)

## Model and reasoning effort

GPT-6 via Codex compared the underlying sources, drafted the domain and financial rules, and prepared Git and evidence in one pass. The reasoning-effort setting and release alias were unavailable. Candidate model IDs in the routing table apply to later stages.

## Repository and verification

The working directory contained an unborn Git repository. Its branch was renamed to `main`. GitHub CLI was unavailable and the repository had no configured remote. The extracted TypeScript contracts passed TypeScript 5.9.3 with strict mode and no emission. All 15 local Markdown links and the ten evidence files were checked. Product unit and property suites are scheduled for implementation.

## Stage 2 decisions

1. Verify the authority and transition matrix for current claims, including how to display historical findings.
2. Confirm PDF layouts and scan fallback, import size limits and expected user review.
3. Decide how users document differential tariffs, fixed packages, policy add-ons, benefit order and group allocation.
4. Confirm which model IDs and effort settings are available for the benchmark.
