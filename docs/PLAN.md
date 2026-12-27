# ClaimGuard execution plan

Build in dependency order from the source registry to the browser workflow. Use the [product contracts](SPEC.md#domain-contracts), [architecture](ARCHITECTURE.md) and [audit rules](IRDAI-RULES.md) as the acceptance baseline. Run `npm run verify` for each milestone and record results in the [evidence pack](../evidence/README.md).

## Stage 4 Build

| Milestone | Work | Acceptance |
| --- | --- | --- |
| M4.1 Catalog | Transcribe the verified 2020 Lists I–IV, record source pages and qualifiers, and implement 2024/2020 profile selection, conservative synonym matching and exact citations. | Check every transcribed row against the source, retain all 68 List I items, and verify the List II room, List III procedure and List IV treatment mappings. Keep 2020 provenance in the 2024 profile. Add 2024 numbered entries only if published and independently verified. Test both sides of the edition boundary, legacy override and ambiguous aliases. |
| M4.2 Parser | Normalize text, CSV and JSON in `packages/bill-parser`. Implement local PDF text extraction in `apps/web` with a bundled worker. | Parse bills and TPA statements, preserve confidence and every unresolved fragment in `unparsedLines[]`, and test scan fallback, invalid values, wrapped rows and import limits. Keep the worker and browser APIs in the app. |
| M4.3 Engine | Implement all 11 matrix rule IDs, billing and settlement matching, exact integer-paise arithmetic, tariff evidence gates, proportionate deductions, ICU caps and fixed-package rules. | Cover each trigger and recipient with positive and negative cases. Check unknown or conflicting evidence, package overlap and documented exceptions, half-up rounding and allocation. Test nonnegative balances, exact conservation and no double counting. |
| M4.4 Dispute Kit | Render Hospital Billing Desk and Insurer GRO/Bima Bharosa drafts from selected findings. | Preserve exact applicable citations, route each issue to the right recipient, request missing evidence, and count each supported disputed amount once. Produce editable Markdown and plain text. |
| M4.5 Web | Integrate sample bills, both audit modes, import and policy review, findings, reconciliation waterfall, and one-click Copy, Download and Print actions. | Complete both workflows with synthetic inputs, verify relative asset loading and offline use after load, and check keyboard access, clear-session behavior and supported export formats. |

## Stages 5–8

| Milestone | Work and exit criteria |
| --- | --- |
| M5.1 Test | Assemble 20 reviewed synthetic bill and settlement pairs. Cover source editions, parsing, tariff proof, packages, ICU, money and recipient routing. Pass unit, property, golden fixture and browser checks. Record seeds and regressions. |
| M5.2 Benchmarks | Run the [benchmark protocol](SPEC.md#model-and-reasoning-effort-benchmark) with identical fixture inputs, known outputs and explicit model and effort metadata. Record accuracy, invariant failures, costs and limitations. |
| M6.1 Review | Review source applicability, arithmetic, dispute claims, untrusted imports, accessibility and zero data egress. Check manifests and source imports for allowed dependencies and cycles. Resolve release blockers and rerun verification. |
| M7.1 Ship | Build from the lockfile, publish `apps/web/dist` to GitHub Pages and verify both synthetic workflows, relative assets, offline operation and export on the deployed site. Record the release tag and URL. |
| M8.1 Automate | Add pull-request verification with `npm ci` and `npm run verify`, automate Pages publishing and schedule review of source changes with synthetic regression cases. Record results and recovery steps. |

## Model and reasoning effort

| Milestone | Candidate | Effort | Rationale |
| --- | --- | --- | --- |
| M4.1 | `gpt-6.3-astra` | High | Source provenance, edition applicability and ambiguous aliases. |
| M4.2 | `gpt-6.2-sol` | Medium | Parser implementation and fixture-driven format integration. |
| M4.3 | `gpt-6.3-astra` | High | Financial invariants, allocation and rule precedence. |
| M4.4 | `gpt-6.2-sol` | Medium | Deterministic rendering, citations and recipient routing. |
| M4.5 | `gpt-6.2-sol` | Medium | Browser integration, local document handling and accessible workflows. |
| M5.1 | `gpt-6.3-astra` | High | Adversarial fixtures and independent golden outcomes. |
| M5.2 | `gpt-6.2-sol` | Medium | Reproducible benchmark harness and metrics. |
| M6.1 | `gpt-6.3-astra` | High | Independent review of regulatory, financial and privacy behavior. |
| M7.1 | `gpt-6-luna` | Low | Routine packaging and documented deployment checks. |
| M8.1 | `gpt-6.2-sol` | Medium | CI, publication and recovery workflow integration. |

Record observed runtime metadata for each run. Escalate when authority or evidence is ambiguous, or verification fails.
