# Codex evidence scorecard

Stage evidence uses synthetic inputs. The public history was rewritten at M7.1. This table uses public Git references. The [commit map](commit-map.md) resolves pre-rewrite references inside earlier artifacts.

| Stage | Model used | Reasoning effort used | Key commits or PRs | Result |
| --- | --- | --- | --- | --- |
| [01 Understand](01-understand.md) | GPT-6 (Codex) | Unavailable | `aeda0e9` | Defined the product scope, source decisions and engineering constraints. |
| [02 Design](02-design.md) | GPT-6 (Codex) | Unavailable | `5137bf6` | Defined edition defaults, tariff evidence, package rules and dispute routing. |
| [03 Plan](03-plan.md) | `gpt-6-luna` → `gpt-6.2-sol` (observed) | Low → Medium (user-reported) | `7769179` | Planned six workspaces and verified all five smoke tests. |
| [04 Build](04-build.md) | `gpt-6.2-sol` observed in M4.1, M4.4 and M4.5. Effective model IDs unavailable for M4.2 and M4.3. | Unavailable. Medium and High were requested by milestone. | `e7406ce`, `f0568a0`, `66a14d5`, `126169d`, `9c404a4` | Implemented the catalog, parser, engine, dispute kit and both offline browser workflows. |
| [05 Test](05-test.md) | GPT-6 (Codex) for development. Effective candidate model IDs unavailable. | Unavailable | `23560ef`, `3cd0af5`, `5a80ad4`, `f2162b6`, `e6144c5` | Verified 20 golden pairs and 239 tests. The model benchmark recorded 24 candidate sessions and eight answers that failed a hard gate. |
| [06 Review](06-review.md) | GPT-6 (Codex), resumed on `gpt-6.2-sol` | Unavailable | `e6144c5..399f517` | Application preflight passed with 248 tests. Publication of the original history received a NO-GO. |
| [07 Ship](07-ship.md) | GPT-6 (Codex). Exact ID unavailable. | Unavailable | `2350c46`, `bf25713`, [v1.0.0](https://github.com/sahidd/claimguard/releases/tag/v1.0.0) | Published the sanitized history and verified both live workflows, exports and offline operation. |
| [08 Automate](08-automate.md) | GPT-6 (Codex). Exact ID unavailable. | Unavailable | [Automation PR](https://github.com/sahidd/claimguard/pull/1), [failing-gate PR](https://github.com/sahidd/claimguard/pull/2) | Verified the merge gate, Pages deployment and regulatory-source baseline check. |

[Model and reasoning-effort benchmark](benchmarks-model-comparison.md)

## How Codex was used

- Codex produced stage artifacts for problem framing, regulatory source selection, architecture, planning, implementation, synthetic testing, independent release review, deployment and automation. [Specification](../docs/SPEC.md) · [Architecture](../docs/ARCHITECTURE.md) · [Plan](../docs/PLAN.md)
- [AGENTS.md](../AGENTS.md) guided package boundaries, exact money arithmetic, citation provenance, privacy, verification and evidence. The routing plan reserved Luna Low for routine packaging, used Sol Medium for feature integration and automation, and called for Astra High when authority, financial invariants or release risk needed deeper review. Evidence distinguishes requests from settings exposed by the runtime.
- The M6 review found benchmark session identifiers and contributor email metadata in reachable Git history and issued a NO-GO even though the application passed its checks. M7 rewrote and verified the publication history before shipping. The commit map preserves traceability to the earlier evidence. [Review verdict](06-review.md) · [Publication checks](07-ship.md) · [Commit map](commit-map.md)
- Codex also ran comparison sessions on synthetic cases with separate expected outputs. ClaimGuard audits run locally through deterministic rules. [Benchmark protocol and results](benchmarks-model-comparison.md)

## Stage 08 follow-up · Judge samples

Codex recorded `gpt-6.2-sol` at Medium effort. The judge flow bundles the original [duplicate bill](../benchmarks/fixtures/cases/16-reverse-duplicates/), [package and settlement pair](../benchmarks/fixtures/cases/11-overlapping-requests/), and two [catalog examples](../README.md#test-it-in-2-minutes). The two main buttons work offline after initial load. The download links let judges exercise the regular file picker with the same synthetic documents.

`npm run verify` passed strict typechecking, 253 tests, the production build and the static privacy check. `npm audit --omit=dev --audit-level=high` found zero vulnerabilities. The headless production preview verified both sample buttons, findings and both letter drafts, the download and re-import flow, and zero runtime HTTP requests after load. It generated the synthetic results screenshot in the [judge guide](../README.md#test-it-in-2-minutes). Findings that depend on confirming a repeat charge or seeing the package schedule remain in review.
