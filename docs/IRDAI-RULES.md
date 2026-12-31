# ClaimGuard audit rules

The engine runs the [domain contracts](SPEC.md#domain-contracts) through these deterministic checks. Rule IDs are stable. A finding has a severity (`info`, `warning`, `error`), status (`review`, `confirmed`), evidence and a single recipient. Error is the high-severity tier. Confirmation is scoped to the evidence, such as a reproducible mismatch. A legal or contractual assertion needs applicable authority.

## Edition selection and catalog provenance

| Admission evidence | Default and override behavior |
| --- | --- |
| Confirmed date on or after `2024-05-29` | Default to `IRDAI-2024-05-29`. Keep the 2020 selector available for a documented legacy schedule. |
| Confirmed date before `2024-05-29` | Default to `IRDAI-2020-07-22` as the historical profile. Evaluate circular effective dates separately. |
| Missing, invalid or conflicting admission date | Leave selection unresolved unless a user chooses an edition. Treat findings needing applicability as review until a reliable date and policy basis are established. |

Use the admission date as an app default. Preserve the selected edition, selection reason, policy version, UIN where available, term, renewal and endorsements, and a legacy override reference. A manual selection alone does not establish applicability. Evaluate each source against its own effective and transition dates. For example, the June 2020 norms specify filings from 1 October 2020 and changes to noncompliant existing policy contracts upon renewal from 1 April 2021. The 2024 circular provides immediate effect except where specified and a 30 September 2024 deadline to modify noncompliant existing products. [2020 norms, clause 8](https://irdai.gov.in/document-detail?documentId=394680) · [2024 circular, Effective date](https://irdai.gov.in/document-detail?documentId=4942918)

Annexure 6 identifies superseded instruments, including July 2020 standardization, its corrigendum and the June 2020 proportionate norms. The reviewed 2024 materials do not establish a new numbered Lists I–IV catalog or a blanket 2024 associated-expense exemption. In a 2024 audit, show verified 2020 entries as historical references unless a policy or operative source establishes applicability. Each entry's `circularVersion` identifies the actual issuing circular. Reserve the 2024 enum value for independently verified entries published by that edition. No rebadging or duplication of historical entries under the 2024 edition. [2024 circular, Chapter III IV](https://irdai.gov.in/document-detail?documentId=4942918) · [2024 circular and English Annexure 6, entries 1, 3 and 19](https://irdai.gov.in/document-detail?documentId=4942918)

| 2020 Annexure I list | Canonical meaning | `subsumedInto` |
| --- | --- | --- |
| I | Optional / Non-Payable items (68) | `null` |
| II | Items subsumed into Room Charges | `room` |
| III | Items subsumed into Procedure Charges | `procedure` |
| IV | Items subsumed into Costs of Treatment | `treatment` |

Every entry carries `circularVersion`, `list`, `itemNumber`, `officialName`, `aliases`, `subsumedInto` and source locator. Preserve printed names and qualifiers. Match aliases using context and retain all plausible candidates if ambiguous. Use the exact registry identifier for a list finding. A List I item requires policy or rider evidence for a coverage conclusion. [2020 circular, Section 1 Chapter III and Annexure I](https://taxguru.in/wp-content/uploads/2020/07/Master-Circular-on-Standardization-of-Health-Insurance-Products-ANNEXURE.pdf#page=3)

The July 2020 Annexure I link is a secondary source, official link unverified. The mirror preserves printed pages 26–31 at PDF pages 1–6. The August corrigendum addresses the pre-existing disease definition. [IRDAI August 2020 corrigendum](https://irdai.gov.in/document-detail?documentId=395343)

## Proportionate room-rent evidence

The calculation requires a confirmed general-room segment, `policy.roomRentCapPerDayPaise` set, `actualRoomRatePerDayPaise > policy.roomRentCapPerDayPaise`, a verified clause identifying the line as an associated expense, and room-linked tariff evidence. Use the applicable segment's confirmed values if caps or rates vary. Resolve a percentage or room category to a verified daily paise cap before calculation. Missing rates or terms block a computed deduction. If a separately confirmed `policy.icuCapPerDayPaise` exists, check it as a direct ICU room cap. A general-room ratio never applies to ICU.

The payable fraction is `roomRentCapPerDayPaise / actualRoomRatePerDayPaise` with exact integer/rational arithmetic and one half-up rounding. The direct room excess is computed separately. A line or allocated segment can receive its direct cap deduction or the associated-expense calculation on the applicable base without charging the same excess twice.

- **Excluded from the app's ratio under both profiles.** Medicines/pharmacy, implants/stents/prostheses/devices, MRP consumables, standard non-room-linked diagnostics/lab/imaging, ambulance, verified fixed-package procedures and ICU. Under the applicable historical June 2020 rule, the consumables and diagnostics exclusions extend beyond just those priced at MRP or standard rates. For ambulance and fixed packages, the app exclusion is a conservative audit policy. Use applicable policy or tariff facts to substantiate a dispute. The 2020 circular does not name either as a universal category exemption. [June 2020 circular, clauses 3–7](https://irdai.gov.in/document-detail?documentId=394680)
- **Potentially room-dependent.** Doctor, surgeon and anesthetist visits, nursing, and non-package OT/procedure charges require a room-category tariff link and a verified enabling policy clause. Accept `tariffLinkedToRoom: true | false` when explicitly supplied by the bill, tariff schedule or user, with its provenance. An explicit `false` excludes the line. Never infer `true` from the category, expense amount or room change alone. Conflicting evidence stays unresolved.
- **Reported deduction.** Identify a positive TPA cut as proportionate from the reason, clause or confirmed allocation before classifying it. For an established excluded category, raise `WRONGFUL_PROPORTIONATE_DEDUCTION` immediately at high severity, even without a cap or tariff schedule. This is an audit finding. Use review and a request for justification when applicability or binding terms are unverified. A confirmed category exemption is not evidence against a separately stated co-pay, sub-limit or other independent adjustment.

## Fixed-package evidence

A confirmed `isPackage: true` and documented fixed price identify a fixed package for the ratio exclusion. Capture the package identifier, service period and included charges when known. Package overlap for billing review requires a positive separate charge in the same encounter and within the inclusive package period, or an explicit parent package link. Candidate rows are qualified List II–IV items and surgeon, OT or room charges that overlap the package. Flag `PACKAGE_UNBUNDLING` if no documented `excluded-complication` or `non-package-add-on` applies. Confirm when the package schedule demonstrates inclusion or the evidence identifies the same billed service twice. With a plausible overlap but unclear inclusion, request itemization. Unknown period and parent linkage require clarification before asserting overlap. Cataract, angioplasty, maternity and knee replacement descriptions can suggest a package for review.

## Rule matrix and routing

| Rule ID | Exact trigger and result | Severity and evidence | Dispute letter |
| --- | --- | --- | --- |
| `CG-DUP-001` | Distinct positive bill rows share normalized service, date or encounter, quantity/unit and amount, with no distinct administration evidence. | Warning in review, error when confirmed. Keep both source rows, administration and correction evidence. Imports of the same source row are parser diagnostics. | `HOSPITAL` |
| `CG-MATH-001` | Comparable invoice row/total or settlement amount violates declared arithmetic, documented rounding or balance invariants. | Error. Show source amounts, common base and recomputation. Missing operands stay unresolved. | `HOSPITAL` for bill, `INSURER_GRO` for TPA. |
| `CG-IRDAI-L1` | A unique qualified List I match, with positive disallowance on that mapped line for a dispute entry. | Info at classification, warning if policy basis needs review or a documented rider conflicts. Require exact List I item, row and available policy evidence. Informational classifications are dashboard-only. | `INSURER_GRO` when disputed. |
| `CG-IRDAI-L2` | Qualified List II item billed separately as a positive charge in the related room context. | Warning. Cite exact List II item, bill row and room context. Historical-only matches request an explanation. | `HOSPITAL` |
| `CG-IRDAI-L3` | Qualified List III item billed separately as a positive charge in the related procedure context. | Warning. Cite exact List III item, bill row and procedure context. Historical-only matches request an explanation. | `HOSPITAL` |
| `CG-IRDAI-L4` | Qualified List IV item billed separately as a positive charge in the related treatment context. | Warning. Cite exact List IV item, bill row and treatment context. Historical-only matches request an explanation. | `HOSPITAL` |
| `CG-PROP-001` | Positive reported proportionate cut on an excluded line or a known non-room-linked line. Emit `WRONGFUL_PROPORTIONATE_DEDUCTION`. | Error. Require identified category or explicit non-linkage and matched TPA deduction. Verify applicable terms before asserting a breach. | `INSURER_GRO` |
| `CG-PROP-002` | Positive reported proportionate cut on a potentially room-linked line with absent or conflicting tariff linkage. Emit `NEEDS_TARIFF_PROOF`. | Warning, review. Keep the line/deduction pairing and request the room-category tariff schedule and clause. | `INSURER_GRO` |
| `CG-PROP-003` | A reported proportionate amount differs from the reproducible amount on the same documented base, or a positive cut is applied despite a confirmed uncapped policy or a rate at or below the cap. | Error when demonstrated on a comparable base. Show rate/cap, segment, enabling clause, base and rounding. Unverified policy terms or missing rates require review and do not yield a corrected amount. | `INSURER_GRO` |
| `CG-PKG-001` | Positive separate qualified List II–IV, surgeon, OT or room charge overlaps the package and lacks a documented exception. Emit `PACKAGE_UNBUNDLING`. | Warning. Preserve package and candidate rows, period or explicit link, exact catalog citation for list-based matches, and inclusion/exception evidence. | `HOSPITAL` |
| `CG-TPA-UNCITED-001` | Positive TPA deduction has an absent, invalid, conflicting or unverified policy clause or list reference. | Warning, review unless the absence can be established from the reviewed settlement. Cite the source row and, for applicable partial disallowance, 2024 Chapter I paragraph 17(b) on identifying the specific policy terms. | `INSURER_GRO` |

For each confirmed scope, run the exemption/non-linkage test before the tariff-unknown test, then the numeric calculation. Skip proportionate math for an exempt or unresolved row. Preserve multiple rules when they explain distinct issues. When a billing and TPA issue share evidence, each goes to its own recipient. Count an overlapping amount once per requested total and omit conjectural amounts from the letters. [2024 circular, Chapter I paragraph 17(b)](https://irdai.gov.in/document-detail?documentId=4942918)
