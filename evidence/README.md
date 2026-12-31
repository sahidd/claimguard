# Codex evidence pack

Public history was rewritten in M7.1 to remove benchmark session IDs and personal email; hashes cited in evidence files are pre-rewrite; see [evidence/commit-map.md](commit-map.md).

Record immutable commits and observed model metadata as stages finish. Use synthetic inputs throughout.

| Stage | Model used | Reasoning effort used | Commit | Artifact | Outcome |
| --- | --- | --- | --- | --- | --- |
| 01 Understand | GPT-6 (Codex) | Unavailable | 6a7975a3ec432a79ced82ba4589391d39c722a1d | [Stage 01](01-understand.md), [spec](../docs/SPEC.md), [guardrails](../AGENTS.md) | Stage 1 foundation and source decisions. |
| 02 Design | GPT-6 (Codex) | Unavailable | f4fb9ecaea2d15443bd6b285989a4c5384062c39 | [Stage 02](02-design.md), [architecture](../docs/ARCHITECTURE.md), [rules](../docs/IRDAI-RULES.md) | Complete. Locked edition defaults, tariff evidence, package rules and dispute routing. |
| 03 Plan | `gpt-6-luna` → `gpt-6.2-sol` | Low → Medium (user-reported) | c992a83ad51c5d358b4956b28a368957d2501891 | [Stage 03](03-plan.md), [plan](../docs/PLAN.md) | Complete. Six workspaces and all five smoke tests verified. |
| 04 Build | See milestone logs | See milestone logs | 5cdba20, 2a160a6, 47c8394, 1bce9aa, 8dba1bb, 4d137e9 | [Stage 04](04-build.md) | Complete through M4.5. Both browser workflows, exports and offline operation verified. |
| 05 Test | GPT-6 (Codex) for development. Candidate runtime IDs unavailable. | Unavailable | b9e6ca2, 322d636, 110c50f, 5860a44, d7a40cb, 92b04c3 | [Stage 05](05-test.md), [M5.2 benchmark](benchmarks-model-comparison.md) | M5.1 and M5.2 complete. 20 golden pairs, 24 candidate sessions, eight gated answers and 239 passing tests. |
| 06 Review | GPT-6 Codex, resumed on `gpt-6.2-sol` | Unavailable | `cd4125f..03d4226` | [Stage 06](06-review.md) | Application preflight passed with 248 tests. NO-GO for publishing current Git ancestry until the history privacy gate clears. |
| 07 Ship | GPT-6 (Codex). Exact runtime ID unavailable. | Unavailable | [v1.0.0](https://github.com/sahidd/claimguard/releases/tag/v1.0.0) | [Stage 07](07-ship.md), [commit map](commit-map.md) | Public history cleared the privacy check. Pages release passed live and offline verification. |
| 08 Automate | Pending | Pending | Pending | [Stage 08](08-automate.md) | Pending |
