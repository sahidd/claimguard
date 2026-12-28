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
- Implementation commit recorded in the follow-up evidence commit.
