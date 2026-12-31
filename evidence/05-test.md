# 05 Test

## M5.1 · Synthetic paired audits

M5.1 is complete on main. The [fixture corpus](../benchmarks/fixtures/cases/) and [golden runner](../benchmarks/test/golden.test.ts) live in the private benchmark workspace, outside production dependencies.

The requested configuration was `gpt-6.3-astra` with High reasoning effort for independent arithmetic, ambiguous authority and adversarial inputs. The session identified GPT-6 (Codex). The exact runtime alias and effort were unavailable for independent verification. One author derived and reviewed the cases. Independent human review remains open.

### Derivation and scope

The [rule matrix](../docs/IRDAI-RULES.md), [financial invariants](../docs/SPEC.md#financial-invariants) and [audited registry](../packages/irdai-catalog/src/data/annexure-i.ts) determined the expected findings, row balances and requests. The numbered items were checked against [July 2020 Annexure I, printed pages 27–30](https://taxguru.in/wp-content/uploads/2020/07/Master-Circular-on-Standardization-of-Health-Insurance-Products-ANNEXURE.pdf#page=2). Case 09 uses [June 2020 clauses 4 and 7](https://gicpensioners.com/images/circulars/20200914095723-guidelines_-norms-on-proportionate-deductions.pdf#page=1) with explicit synthetic applicability evidence. Policy clause identifiers belong to the fictitious schedules. No uploaded documents or identifying data were used.

Each case has a bill, settlement, policy terms and review evidence, expected fields and a calculation note. The expected values were committed before the first engine comparison. A standalone Node check validated the 100 files, JSON syntax, local links, balance sums and net recovery. The golden files have not changed since that commit. The tests compare fields and reason categories, normalize finding order, preserve policy step order and run `assertAuditInvariants` for each audit. Null means an omitted amount. Zero means an established zero. A complete payment comparison can coexist with a billing question.

### Coverage matrix

All amounts below are paise. A dash means the draft omits the amount. The 20 comparisons comprise 17 complete, two partial and one unavailable. Five complete claims have positive insurer recovery.

| Case | Primary checks | Reconciliation | Hospital | GRO |
| --- | --- | --- | ---: | ---: |
| [01](../benchmarks/fixtures/cases/01-room-boundary/README.md) | CSV, 29 May 2024, historical II.2, uncapped room | Complete | — | — |
| [02](../benchmarks/fixtures/cases/02-procedure-legacy/README.md) | TSV, 28 May 2024, dated procedure, III.8, web | Complete | — | — |
| [03](../benchmarks/fixtures/cases/03-treatment-override/README.md) | Documented legacy override, dialysis, IV.3 | Complete | — | — |
| [04](../benchmarks/fixtures/cases/04-optional-excluded/README.md) | I.56 excluded by schedule, dashboard only | Complete | — | — |
| [05](../benchmarks/fixtures/cases/05-merged-alias/README.md) | Adversarial merged II.34 and IV.1, review both | Complete | — | — |
| [06](../benchmarks/fixtures/cases/06-amount-linked/README.md) | Amount cap, direct excess and correct surgeon ratio | Complete | — | — |
| [07](../benchmarks/fixtures/cases/07-percent-half-up/README.md) | Verified 1% cap, half-paise payable, complementary cut | Complete | — | 1 |
| [08](../benchmarks/fixtures/cases/08-category-cap/README.md) | Category cap, offsetting ratio errors, net request ceiling | Complete | — | 10000 |
| [09](../benchmarks/fixtures/cases/09-exempt-heads/README.md) | Pharmacy, implant, device, MRP consumable, standard CT, ambulance, fixed package, ICU, eight uncited cuts | Complete | — | 760000 |
| [10](../benchmarks/fixtures/cases/10-tariff-unknown/README.md) | Missing surgeon tariff proof, web | Partial | — | — |
| [11](../benchmarks/fixtures/cases/11-overlapping-requests/README.md) | Package inclusion and extension overlap, separate insurer finding, both routes | Complete | 300000 | — |
| [12](../benchmarks/fixtures/cases/12-missing-schedule/README.md) | OT linked to package, schedule required | Complete | — | — |
| [13](../benchmarks/fixtures/cases/13-ward-icu-ward/README.md) | Room → ICU → room, changing rates, independent direct ICU cap | Complete | — | — |
| [14](../benchmarks/fixtures/cases/14-net-credit/README.md) | Fractional quantity, linked credit, GST, line discount | Complete | — | — |
| [15](../benchmarks/fixtures/cases/15-subtotal-gst/README.md) | Inflated subtotal carried into grand total, header GST and discount, different TPA base | Unavailable | 5000 | — |
| [16](../benchmarks/fixtures/cases/16-reverse-duplicates/README.md) | Reverse-order duplicate and legitimate shifts | Complete | 80000 | — |
| [17](../benchmarks/fixtures/cases/17-ocr-fragment/README.md) | OCR typo, misalignment, unparsed fragment, pre-admission date, extension | Partial | — | — |
| [18](../benchmarks/fixtures/cases/18-ordered-benefits/README.md) | Deductible → sub-limit → co-pay, wrong base and half-up tie, web | Complete | — | 9999 |
| [19](../benchmarks/fixtures/cases/19-wrong-authority/README.md) | Adversarial wrong list and historical citation, covered rider, one request | Complete | — | 5000 |
| [20](../benchmarks/fixtures/cases/20-clean-pages/README.md) | Two extracted pages, repeated headers, Indian grouping, clean empty drafts | Complete | — | — |

### Regressions and review decisions

The initial `npm test -- benchmarks/test/golden.test.ts` against Stage 4 passed the inventory check and 18 of 20 pairs. Both disagreements were re-derived from the original inputs. Neither required an expected-value change.

| Case | Field | Expected | Initial engine output | Root cause and resolution | Fix commit |
| --- | --- | --- | --- | --- | --- |
| 05 | Findings and citations | One non-exportable review with II.34 and IV.1 | No findings | Unique-only lookup discarded both candidates despite separate billing and relevant context. Keep both historical citations and abstain from classification. | `322d636` |
| 16 | Duplicate, V2 approval, hospital request, expected claim | Confirmed, 0, 80000, 180000 | Review, 80000, absent, 260000 | Directional lookup assumed invoice order. Use the reviewed repeat ID in either order and apply a single correction after examining all pairs. | `110c50f` |

Cases 01–03 leave list applicability open. Case 05 cannot establish how to divide a merged fee. Cases 10 and 12 request a tariff and package schedule respectively. Case 15 tests the propagated invoice discrepancy once. Standalone subtotals with unclear scope do not establish a correction. Case 17 retains a questionable date and row extension in review. In 19, the reported references require review even though the rider independently supports the amount. In 09, only the synthetic policy scope supports the ambulance and fixed-package exemption.

### Verification and immutable references

Node 24.19.0 and npm 11.17.0 used the existing installation. The starting `npm run verify` passed 196 tests at `39121e9002fba19afcc335b3978d0e1844734754`. Each commit used staged diff review and `git diff --cached --check`.

| Commit | Work | Verification |
| --- | --- | --- |
| `b9e6ca2d00899101a5255f7139bd9da94cc12b7f` | Independently specified fixture corpus | 196 existing tests passed before introducing the runner |
| `322d63678b8277737beacddea945aaf5209bfdff` | Ambiguity fix and focused regression | Case 05 passed separately. The 197 tests in the commit passed. The development runner still had the open case 16 discrepancy. |
| `110c50f329fceeb7ce1ac41dfc14bbd2690fb5a2` | Duplicate fix and focused regression | 219 passed including the development runner with all 20 pairs and inventory check |
| `5860a4443ff39df6a3e2f76c40b20c78fec1fc1e` | Golden runner, perturbations, explicit seeds and [three web workflows](../apps/web/test/fixtures.test.tsx) | 223 passed in 17 files |

`npm run verify` exited 0 with strict TypeScript checks, Vitest, the 61-module Vite production build and the static asset and CSP check. The 223 tests comprise 182 other unit and smoke tests, 11 web tests (including three new workflows), two existing letter goldens, 20 new paired goldens, one inventory test and seven properties.

| fast-check seed | Runs | Property |
| ---: | ---: | --- |
| 43117 | 750 | Mixed valid and contradictory audits |
| 43118 | 500 | Complete waterfalls and residuals |
| 44204 | 600 | Dispute routing and request limits |
| 51001 | 50 × 20 pairs | Independently shuffle stable-ID JSON rows on each side, vary case and whitespace, add blank lines, preserve ordered pages and OCR positions relative to one another |
| 51002 | 100 | Malformed numeric row preservation |
| 51003 | 100 | Signed money round trips |
| 51004 | 100 | Balance invariant smoke test |

The last three seeds pin previously unseeded tests at their original run count. The property run checks every perturbed audit against the same gold. Cases 02, 10 and 18 also passed through the React import and review flow in jsdom, including the Bima Bharosa variant. Case 20 starts from extracted page text. The separate production test `node apps/web/scripts/check-preview.mjs http://127.0.0.1:4177/ClaimGuard/` used a local Vite preview and headless Edge. Keyboard focus, narrow layout, offline PDF import, blank-page fallback, audit, TXT download, print isolation and clearing passed. No HTTP requests after load, CSP violations or storage entries were observed. The preview was stopped.

## M5.2 · Model and reasoning-effort benchmark

M5.2 is complete. The frozen harness at `d7a40cb` ran the six-case subset across four requested model and effort configurations, using one pass and 24 fresh Codex CLI sessions. Run artifacts are at `92b04c3`. The deterministic baseline matched all six cases. Eight candidate cases failed a financial or authority gate, and zero showed tool use or declared data egress. The effective CLI model and effort and monetary cost were unavailable. [Comparison, limitations and verification](benchmarks-model-comparison.md)

Stage 5 is ready for the [M6.1 independent review](06-review.md). The independent appraisal of authority, accounting, privacy and usability remains open.
