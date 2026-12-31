# 04 Build

Status in progress. [Stage 4 milestones](../docs/PLAN.md#stage-4-build)

## M4.1 IRDAI catalog

- Model `gpt-6.2-sol`. Medium was the requested reasoning effort. The session exposed the model alias and did not expose the effort setting independently.
- Counts are List I 68, List II 37, List III 23, and List IV 18. The 146 rows carry their original item numbers and printed pages 26–31. The August 2020 corrigendum revises the pre-existing disease definition. [Annexure I tables](https://taxguru.in/wp-content/uploads/2020/07/Master-Circular-on-Standardization-of-Health-Insurance-Products-ANNEXURE.pdf#page=1) · [2020 corrigendum](https://taxguru.in/corporate-law/master-circular-standardization-health-insurance-products-corrigendum.html)
- The lookup defaults to the 2024 profile for admissions on or after 29 May 2024 and for undated or invalid input. Callers can override the profile. The 2024 Annexure 6 supersession schedule leaves the numbered catalog sourced to 2020 Annexure I. In the 2024 profile each list citation is historical. The 2020 profile leaves claim applicability unknown pending the policy and evidence checks. [2024 Annexure 6](https://actuariesindia.org/sites/default/files/inline-files/6.%20Annexure%20to%20Master%20Circular%20on%20Health%20Insurance%20Business%2029052024.pdf#page=43)
- Matching uses whole normalized labels and curated aliases. `findCatalogMatches` exposes all candidates and `matchCatalogItem` abstains on ambiguity. Labels such as IV cannula and cautery pad require their own evidence and are left unmatched.
- `npm run verify` exited 0. Strict TypeScript checks passed, Vitest passed 62 tests in six files, and Vite built the web scaffold.
- Commit 5cdba200edb944712a08f0da5c3299611ce23b41.

## M4.2 Hospital bill and TPA settlement imports

- The user selected `gpt-6.3-astra` with High reasoning effort for ambiguous OCR layouts, exact money handling and preservation of contradictory financial evidence. The runtime's exact model alias and effort are unavailable for independent verification.
- `money.ts` validates grouping, signs, decimal precision and safe integer bounds. `layout.ts` and `import.ts` normalize JSON, quoted CSV, TSV, pipes, aligned or pasted text and extracted PDF lines. `bill-parser.ts` separates metadata and totals, classifies charges and keeps ambiguous catalog candidates. `tpa-parser.ts` preserves reported figures, reasons and citations. [Import contracts](../docs/SPEC.md#m42-import-contracts)
- Browser adapters in `apps/web` handle UTF-8 decoding and PDF.js 6.5.438 with a local worker. In a headless Edge check, a synthetic two-page PDF produced a 100,025-paise charge and a blank-page issue. Malformed and oversized PDFs, invalid UTF-8 and text over 5 MiB were rejected. The test detected no requests outside localhost.
- `tsc --project packages/bill-parser/tsconfig.json --listFilesOnly` and the source import check found no DOM, React or Node dependencies. `npm run verify` exited 0. Strict typechecking passed, Vitest passed 135 tests across nine files, including fast-check properties for money round trips and rejected rows, and Vite 6.4.6 built the web scaffold (28 modules). The browser adapters were exercised separately from the scaffold.
- Synthetic examples use six TPA and insurer names across several common layouts. Vendor-specific templates remain unverified. Image-only scans need pasted text or transcription. M4.3 owns reconciliation and M4.5 connects file selection and review screens.
- Implementation commit 2a160a69dc2a2c40100036a979d629f8ac62e55b.

## M4.3 Policy engine and reconciliation

The user selected `gpt-6.3-astra` with High reasoning effort for financial invariants, exact allocation, conflicting evidence and rule precedence. The runtime identifies GPT-6 Codex. Its exact alias and reasoning effort are unavailable for independent verification.

Both public audits use the same billing checks. Settlement mode adds ID, composite and confirmed group matching, itemized deductions and claim-level reconciliation. [Audit API and accounting scope](../docs/SPEC.md#m43-audit-api-and-accounting-scope) · [Rule matrix](../docs/IRDAI-RULES.md#rule-matrix-and-routing)

| Rules | Checks exercised |
| --- | --- |
| `CG-DUP-001`, `CG-MATH-001` | Duplicate review and confirmed corrections, repeated imports, extensions, credits, GST, invoice totals, settlement balances and scoped policy steps. |
| `CG-IRDAI-L1`, `CG-IRDAI-L2`, `CG-IRDAI-L3`, `CG-IRDAI-L4` | Dashboard classification, rider conflicts, repeated exclusions and separate charges in room, procedure and treatment contexts. Both edition defaults retain registry item provenance. |
| `CG-PKG-001` | Inclusive periods, explicit linkage, schedule proof, documented exceptions and overlapping duplicate evidence. |
| `CG-PROP-001`, `CG-PROP-002`, `CG-PROP-003` | Exemptions precede tariff review and numeric comparisons. Separate room and ICU caps, ambiguous transfers, missing terms and exact half-up ratios have synthetic coverage. |
| `CG-TPA-UNCITED-001` | Absent, conflicting and unverified citations are distinct from applicable verified clauses. |

The [June 2020 norms, clauses 4, 6 and 7](https://gicpensioners.com/images/circulars/20200914095723-guidelines_-norms-on-proportionate-deductions.pdf#page=1), [2024 Annexure 6, entry 19](https://actuariesindia.org/sites/default/files/inline-files/6.%20Annexure%20to%20Master%20Circular%20on%20Health%20Insurance%20Business%2029052024.pdf#page=44) and [2024 Chapter I paragraph 17(b)](https://stableinvestor.com/wp-content/uploads/2024/06/Master-Circular-Health-Insurance-29052024.pdf#page=9) were checked against the source documents. The caller supplies applicability evidence. A profile selection alone cannot establish a breach.

- `assertAuditInvariants` checks every returned report for safe nonnegative numbers, balanced lines and summaries, exact step allocation, same-base recovery bounds and registry-backed citations. Partial results omit unsupported recovery amounts.
- `npm test -- packages/policy-engine` passed 42 tests in four files, comprising 40 unit and smoke cases and two fast-check properties. Seed 43117 ran 750 mixed valid and contradictory scenarios across both modes, including byte-for-byte repeatability. Seed 43118 ran 500 complete comparisons against an independent payable and recovery calculation. All 1,250 generated cases passed. These runs sample the input space and do not constitute an exhaustive proof.
- `npm run verify` exited 0 on Node 24.19.0 and npm 11.17.0. Strict TypeScript passed, Vitest passed 176 tests in 12 files (171 unit or smoke tests and five property tests), and Vite 6.4.6 built 28 modules. The engine TypeScript file list and import scan covered eight source files and found no DOM, React, Node or network dependencies. `git diff --cached --check` passed.
- Remaining limits include unallocated invoice adjustments and mixed settlement groups without evidence of the split. These need review before a recovery estimate. Golden fixtures and independent review remain scheduled for Stages 5 and 6.
- Implementation commit 47c83943a42d4f6264c0105c2ef2d0e7d879a3ae.

## M4.4 Dispute kit

- Model `gpt-6.2-sol` was observed. The user requested Medium effort for deterministic rendering, recipient routing, and regression tests against the engine. Actual effort was unavailable for independent verification.
- The pre-fix derives `catalogVersion` from the selected catalog edition and records unresolved when no edition is selected. It preserves the original citation provenance. Commit 1bce9aa723e7562790615cc54a45f7dc933716ea. Its verification passed 176 tests and the production build.
- Hospital and GRO drafts route by the finding recipient and retain selected exportable finding IDs in report order. Review asks for documents. An empty draft omits `requestedPaise`. Both formats preserve exact registry references and label cross-edition list citations as historical. The GRO draft includes Bima Bharosa and Ombudsman escalation without day counts. [Audit and draft contracts](../docs/SPEC.md#m44-dispute-drafts) · [Bima Bharosa](https://bimabharosa.irdai.gov.in)
- The renderer counts each charge once using the largest amount supported by selected confirmed findings for that charge. The waterfall caps each letter, and an insurer correction amount requires complete reconciliation. Metadata and dates come from explicit options or placeholders. The output neutralises imported formatting and links.
- The dispute kit passed 10 unit tests, two golden snapshots covering both recipients and formats, and one fast-check property with 600 generated audits (seed 44204). `npm run verify` exited 0 with strict typechecking, 188 total tests in 13 files and a Vite production build. The ES2022 compiler file list and source import check found no DOM, React or Node runtime dependencies. The staged diff passed `git diff --cached --check`.
- Feature commit 8dba1bbebfcb1fab90acd5723255076e084b17a2. The browser integration is scheduled for M4.5.

## M4.5 Browser workflows and exports

- The runtime exposed `gpt-6.2-sol`. The user requested Medium effort for browser integration, import review, and regression testing. Actual effort was unavailable for independent verification. No model escalation occurred.
- M4.4 commit `8dba1bb` added bill item context and per-charge keys and amounts to confirmed engine findings. The dispute kit uses them to display source charges and count overlapping requests once. M4.5 makes no engine changes.
- Both audit modes support local PDF and UTF-8 imports, pasted text, four synthetic samples, editable review, explicit settlement mappings, a reviewed policy form, findings grouped by recipient and status, and an accessible reconciliation table. The two editable drafts support Copy, UTF-8 Markdown and TXT downloads, and active-letter printing. The settlement workflow includes a Bima Bharosa version. Single-bill mode presents the insurer draft as an information request. [Browser workflow](../docs/SPEC.md#m45-browser-workflow)
- All session data stays in memory. The production CSP uses `connect-src 'none'`, origin-local scripts and styles, and a blob PDF worker. The first PDF import works after disconnecting because the bundled worker is present at startup. The app displays source excerpts as text and reads no PDF actions. Clear session cancels pending reads and revokes download URLs. Image-only pages can be transcribed or replaced with pasted OCR text.
- `npm run verify` exited 0 with strict typechecking, 196 tests in 15 files and a 61-module Vite build. Eight new tests cover all four sample workflows, clear session, downloads, inert imported text, row corrections and policy validation. The post-build check passed for relative assets, static external resource loads, CDN worker references and CSP.
- Ran `npx vite preview --host 127.0.0.1 --port 4177 --strictPort --base /ClaimGuard/` from `apps/web` and `node apps/web/scripts/check-preview.mjs http://127.0.0.1:4177/ClaimGuard/`. Headless Edge verified keyboard focus and no horizontal page overflow at 360 px, plus desktop PDF import, blank-page fallback, offline audit and TXT export, print isolation and session clearing. The browser observed zero HTTP requests after the initial load, no CSP violations and empty local and session storage. The preview server was stopped.
- The policy form supports verified whole-claim adjustments in the displayed order. Cases with other scopes or sequence remain unconfirmed in this UI. Full fixture coverage and the release accessibility review remain in later stages.
- Implementation and verification scripts commit 4d137e9a12e8ddb5b1749b4f65d1577b1638bed4.
