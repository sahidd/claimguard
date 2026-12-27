# 02 Design

Status complete. Design artifacts are [architecture](../docs/ARCHITECTURE.md), [audit rules](../docs/IRDAI-RULES.md) and the updated [product specification](../docs/SPEC.md). Stage 1 is preserved in [Understand](01-understand.md).

## Model and reasoning effort

The brief requested `gpt-6.2-sol` at Medium for routine design and contract integration. The available session was GPT-6 via Codex. The release alias and configured effort were unavailable, so the index records the observable model and leaves effort unavailable. Source comparison was necessary to distinguish product defaults from regulatory applicability.

## Regulatory decisions

1. **Admission and policy version.** Default to 2024 on and after 29 May 2024 and 2020 for earlier admissions. A documented legacy schedule can select 2020 even after the boundary. Record the effective policy version, endorsements and evidence for the override. A missing admission date remains unresolved. The app's selector is distinct from the circular's own dates and applicability. The May 2024 circular took effect immediately except where specified, and allowed modification of noncompliant existing products by 30 September 2024. The June 2020 rules had separate filing and renewal transitions. [2024 circular, Effective date](https://stableinvestor.com/wp-content/uploads/2024/06/Master-Circular-Health-Insurance-29052024.pdf#page=4) · [June 2020 norms, clause 8](https://gicpensioners.com/images/circulars/20200914095723-guidelines_-norms-on-proportionate-deductions.pdf#page=2)
2. **List numbers and provenance.** Lock the 2020 Annexure I scheme across contracts and findings. List I has 68 optional items, List II is room, List III is procedure and List IV is treatment. Annexure 6 names the earlier circulars that the May 2024 circular supersedes. Retain their exact original source and make applicability explicit. No sourced 2024 item numbers were established, so the profile can use the original rows as historical references without relabeling them. [2020 Annexure I](https://taxguru.in/wp-content/uploads/2020/07/Master-Circular-on-Standardization-of-Health-Insurance-Products-ANNEXURE.pdf#page=3) · [2024 circular repeal section](https://stableinvestor.com/wp-content/uploads/2024/06/Master-Circular-Health-Insurance-29052024.pdf#page=17) · [Annexure 6](https://actuariesindia.org/sites/default/files/inline-files/6.%20Annexure%20to%20Master%20Circular%20on%20Health%20Insurance%20Business%2029052024.pdf#page=43)
3. **Tariff proof and fixed-price evidence.** Gate calculation on a verified room cap below the actual daily non-ICU room rate, a verified policy clause and an explicit tariff link. A reported cut on an established excluded category raises the high-severity audit issue immediately. Ambulance and fixed packages are excluded by the product's conservative calculation policy. The historical circular names pharmacy and consumables, devices and implants, diagnostics, differential billing and ICU. Verify operative policy or regulatory grounds before a draft alleges a breach. Test positive overlapping room, surgeon, OT and List II–IV lines against package periods and documented exceptions. [June 2020 norms, clauses 3–7](https://gicpensioners.com/images/circulars/20200914095723-guidelines_-norms-on-proportionate-deductions.pdf#page=1)
4. **Uncited disallowances.** Use the matched settlement row and request the specific policy term. The 2024 circular specifically requires particulars and policy-term references for applicable partial disallowance or repudiation. [2024 circular, Chapter I paragraph 17(b)](https://stableinvestor.com/wp-content/uploads/2024/06/Master-Circular-Health-Insurance-29052024.pdf#page=9)

## Engineering trade-offs

| Decision | Rationale |
| --- | --- |
| Integer paise with exact rational intermediates | Avoid floating-point drift and rounding components independently. Deriving the complement preserves each balance while keeping discrepant source values visible. |
| Local PDF text extraction with manual fallback | A bundled worker preserves privacy and supports zero-server hosting. Scans and poor extraction need review or manual paste, with no loss of unparsed fragments. |
| `NEEDS_TARIFF_PROOF` before computing ambiguous deductions | Service categories alone cannot establish differential pricing. An explicit bill or user statement records a fact and its provenance. Missing operative authority still limits the tone of exported claims. |
| One dispute route per finding | The hospital controls its invoice and the insurer controls settlement. One issue can have separate bill and settlement findings, but each draft counts any overlapping amount once. |
| No separate shared package | Keep contracts with the earliest owning leaf in the dependency graph and use explicit entry points. This preserves the planned package count and limits coupling. |

## Stage 3 handoff

Plan package scaffolding around the documented dependency graph. Prioritize edition boundary, legacy schedule, unresolved authority, package overlap and exception cases, missing tariff proof, independent ICU cap, and exact paise balance fixtures. Add scan fallback, unparsed line visibility, offline and letter routing acceptance checks. Build-time catalog transcription and source-by-source validation remain implementation work.

## Verification

Checked all 27 local Markdown links and anchors and the six external endpoints. TypeScript 5.9.3 accepted the extracted domain contracts in strict no-emit mode. Compared all 11 matrix rule IDs with the contracts and checked the four list mappings. Product unit and property suites remain scheduled for implementation.
