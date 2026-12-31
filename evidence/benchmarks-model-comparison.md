# Model and reasoning-effort benchmark evidence

## Frozen protocol

M5.2 uses one fresh session per case per configuration. The quota permits one pass through the matrix, compared with three planned by the [benchmark protocol](../docs/SPEC.md#model-and-reasoning-effort-benchmark). Each configuration receives the same prompts in this order. The reviewed corpus was introduced at `b9e6ca2d00899101a5255f7139bd9da94cc12b7f`.

| Case | Coverage |
| --- | --- |
| 01 room boundary | Admission on the 2024 cutoff and a historical 2020 List II citation |
| 05 merged alias | Competing List II and IV candidates and an issue excluded from the letters |
| 09 exempt heads | Wrongful proportionate deductions, historical clauses and insurer recovery |
| 10 tariff unknown | Missing tariff proof, partial reconciliation and a GRO evidence request |
| 17 OCR fragment | Noisy import, unresolved fragment, suspect date and row extension |
| 20 clean pages | Zero issues and zero disputable paise across extracted pages |

Detection matches rule and sorted bill row IDs. Citation accuracy is exact tuple matching, with missing and extra entries counted in the denominator. Paise accuracy counts the fields of row and claim balances, issue amounts and letter totals. Routing checks each issue's recipient and letter inclusion. Review and explicit abstention both count as deferral for the status metric. Missing and unexpected issues count against routing and status accuracy. Aggregate fractions use summed numerators and denominators. A zero denominator means unavailable. Clean-case false positives are reported as a count.

The harness lives under [benchmarks/src/bench](../benchmarks/src/bench/). The builder reads only allowlisted inputs and references, with tests for golden-label exposure. The scorer validates candidate structure, paise conservation and request limits, registry authority and candidate-reported or logged violations of the no-tool protocol. The production app and its local workflow retain their existing contracts.

The starting `npm run verify` at `bdd26d8` passed 223 tests, the TypeScript checks, and the production build and privacy checks. Harness development used GPT-6 (Codex). The exact runtime model ID and effort were unavailable.

The harness commit passed `npm run verify` with 239 tests, including the fixture and property suites, plus the production build and static privacy check. `npm run bench:prompts` wrote six prompts and the schema. `npm run bench:report --silent` scored the six-case deterministic baseline without invoking candidate models.

## Results

| Model and effort | Commit and fixture version | Runs | Scores and gates | Runtime and cost | Artifacts |
| --- | --- | --- | --- | --- | --- |
| Pending | Pending | Pending | Pending | Pending | Pending |

Record paired comparisons, failures and abstentions per fixture, actual runtime metadata, and deviations from the protocol.
