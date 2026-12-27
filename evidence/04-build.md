# 04 Build

Status in progress. [Stage 4 milestones](../docs/PLAN.md#stage-4-build)

## M4.1 IRDAI catalog

- Model `gpt-6.2-sol`. Medium was the requested reasoning effort. The session exposed the model alias and did not expose the effort setting independently.
- Counts are List I 68, List II 37, List III 23, and List IV 18. The 146 rows carry their original item numbers and printed pages 26–31. The August 2020 corrigendum revises the pre-existing disease definition. [Annexure I tables](https://taxguru.in/wp-content/uploads/2020/07/Master-Circular-on-Standardization-of-Health-Insurance-Products-ANNEXURE.pdf#page=1) · [2020 corrigendum](https://taxguru.in/corporate-law/master-circular-standardization-health-insurance-products-corrigendum.html)
- The lookup defaults to the 2024 profile for admissions on or after 29 May 2024 and for undated or invalid input. Callers can override the profile. The 2024 Annexure 6 supersession schedule leaves the numbered catalog sourced to 2020 Annexure I. In the 2024 profile each list citation is historical. The 2020 profile leaves claim applicability unknown pending the policy and evidence checks. [2024 Annexure 6](https://actuariesindia.org/sites/default/files/inline-files/6.%20Annexure%20to%20Master%20Circular%20on%20Health%20Insurance%20Business%2029052024.pdf#page=43)
- Matching uses whole normalized labels and curated aliases. `findCatalogMatches` exposes all candidates and `matchCatalogItem` abstains on ambiguity. Labels such as IV cannula and cautery pad require their own evidence and are left unmatched.
- `npm run verify` exited 0. Strict TypeScript checks passed, Vitest passed 62 tests in six files, and Vite built the web scaffold.
- Commit 5cdba200edb944712a08f0da5c3299611ce23b41.
