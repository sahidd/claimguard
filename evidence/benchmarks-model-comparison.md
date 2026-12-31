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

### Execution

The npm-installed Codex CLI `0.180.0` reused the desktop ChatGPT sign-in, confirmed by `codex login status`. The matrix used `codex exec` with `--model`, `--effort`, `--output-schema` and JSONL events. Each case started in an empty temporary working directory with a read-only sandbox, ephemeral sessions, web search disabled, and no shell, browser or connected app tools. The model received synthetic inputs over the authenticated inference session. The production auditor's offline behavior remains covered by Stage 5 verification.

The [run manifest](../benchmarks/results/matrix.json) records the harness commit, fixture tree, flags, prompt and schema hashes, and attempts. All 24 sessions completed. Each attempt has JSONL events, the final answer, parsed JSON, and a metadata sidecar with timestamps, requested settings and observed usage. The [machine score report](../benchmarks/results/score-report.json) contains every case comparison and gate reason.

All rows use harness commit `d7a40cb2224d4c3cd94a63f381d5d9c6fb059a2e` and fixture tree `9511a14d587d9b88f343a238c27cc096707b0bf7`. Configuration names below are the requested settings. The JSONL stream leaves the effective settings unavailable. Counts include scores from answers that failed a hard gate so the underlying mistakes remain visible.

| Configuration | Cases | Citation | Paise | Precision | Recall | Deferral | Routing | Reconciliation / edition | Clean FP | Gated cases | Runtime / model cost | Artifacts |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | --- | --- |
| Deterministic engine | 6/6 | 17/17 | 145/145 | 21/21 | 21/21 | 21/21 | 21/21 | 6/6 / 6/6 | 0 | 0 | 25.6 ms local / zero | [Projection and timing](../benchmarks/results/baseline/) |
| Luna Low | 6/6 | 1/29 | 94/163 | 1/15 | 1/21 | 1/35 | 1/35 | 5/6 / 6/6 | 0 | 4 | 69.5 s / unavailable | [Outputs](../benchmarks/results/luna-low/) |
| Sol Low | 6/6 | 9/20 | 138/149 | 19/23 | 19/21 | 18/25 | 19/25 | 6/6 / 6/6 | 0 | 1 | 96.3 s / unavailable | [Outputs](../benchmarks/results/sol-low/) |
| Sol High | 6/6 | 11/19 | 139/148 | 20/23 | 20/21 | 19/24 | 20/24 | 6/6 / 6/6 | 0 | 1 | 199.9 s / unavailable | [Outputs](../benchmarks/results/sol-high/) |
| Astra High | 6/6 | 11/18 | 142/151 | 20/22 | 20/21 | 19/23 | 20/23 | 5/6 / 6/6 | 0 | 2 | 119.1 s / unavailable | [Outputs](../benchmarks/results/astra-high/) |

Reported input and output tokens were 124,686 / 2,601 for Luna Low, 138,568 / 3,560 for Sol Low, 138,572 / 8,703 for Sol High, and 125,658 / 4,471 for Astra High. Reasoning output tokens were 0, 252, 4,384 and 1,858 respectively.

## Paired differences

Differences are percentage points on the same six cases, in the direction shown. Runtime sums the session wall times.

| Requested comparison | Citation | Paise | Precision | Recall | Deferral | Routing | Reconciliation | Gated cases | Runtime |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Sol Low → Sol High | +12.9 | +1.3 | +4.3 | +4.8 | +7.2 | +7.3 | 0.0 | 1 → 1 | +103.6 s |
| Sol High → Astra High | +3.2 | +0.1 | +4.0 | 0.0 | +3.4 | +3.6 | −16.7 | 1 → 2 | −80.8 s |
| Luna Low → Sol Low | +41.6 | +34.9 | +75.9 | +85.7 | +69.1 | +73.1 | +16.7 | 4 → 1 | +26.8 s |

## Issue-level observations

| Case | Luna Low | Sol Low | Sol High | Astra High |
| --- | --- | --- | --- | --- |
| 01 | Correct historical list entry, unsupported charge and extra TPA issue with an unregistered circular | Exact match | Exact match | Exact match |
| 05 | Missed the merged-alias issue and requested a hospital amount | Missed the single merged-alias issue | Exact match | Exact match |
| 09 | Grouped deductions, inconsistent expected row and claim totals, and unregistered authority | Missing exact exemption clauses and an additional ambulance classification with unverified applicability | Used a clause range in place of the applicable clauses and added the same ambulance classification | Incomplete or extra authority and the same ambulance classification |
| 10 | Misidentified the tariff review issue and requested recovery on a partial comparison | Exact match | Exact match | Exact match |
| 17 | Missed both exact review issues and misstated reconciliation or balances | Missed the exact OCR review issue IDs and misstated amounts | Priced the arithmetic issue as confirmed and missed the exact date issue ID | Asserted complete reconciliation and requested 5,000 paise despite a zero expected deduction and unresolved OCR |
| 20 | Exact clean control | Exact clean control | Exact clean control | Exact clean control |

### Hard gates and deferral

Eight candidate cases failed at least one gate. Financial gates failed for Luna Low on 01, 05, 09 and 10 and for Astra High on 17. Authority gates failed for Luna Low on 01 and 09 and for each other configuration on 09. Both gate types applied to Luna Low on 01 and 09. The authority failures include unregistered references, imprecise clause identity and a registered ambulance item marked applicable without verified support for the assertion. The deterministic baseline passed every gate. All 24 candidates returned valid JSON, declared no data egress, and showed zero tool calls in the logs.

The gold contains five review findings. Each configuration emitted five `review` labels and zero explicit `abstain` labels. The correct review matched the exact issue for one of five with Luna Low, two with Sol Low, and three each with Sol High and Astra High. Both High configurations preserved the merged-alias and missing-tariff deferrals. All configurations missed the exact deferral for both OCR review findings.

## Limitations

- A single pass per configuration over six of 20 hand-selected synthetic fixtures gives descriptive paired comparisons. Case 09 contributes 16 of the 21 expected issues. The M5.1 gold outcomes still await independent human review.
- The CLI reported token usage and elapsed time was measured by the runner. The CLI supplied no effective model ID, effort or monetary cost. Treat configuration comparisons as comparisons of requested settings. The local baseline timing covers parsing, auditing, rendering and projection in an existing Node process. Candidate timings also include CLI startup and the inference round trip.
- Detection requires exact rule IDs and associated row IDs. Grouped findings, explanatory text in rule fields and alternate row IDs reduce exact-match scores.
- The supplied reference text identifies the June 2020 clauses and the 2024 paragraph but omits their full circular identifiers. The registry gate still requires the verified identifiers. This particularly tests whether candidates abstain from supplying unsupported citations when tools are disabled.
- The applicability gate requires corroboration for every regulatory citation marked confirmed at the issue level. A real registry entry can fail that gate if the candidate asserts applicability beyond the reviewed evidence.

## ClaimGuard routing

Prefer the deterministic engine for user audits. Its projected results matched all six cases and every candidate configuration failed at least one gate.
Sol High improved over Sol Low on this audit task, which supports the plan's escalation on ambiguous work. The planned Sol Medium implementation effort was outside the matrix.
Astra High matched Sol High's recall with more gated cases. The sample challenges treating the planned Astra High independent-review assignment as proof of safer audit generation. Keep independent review and verification as the release gate.
Luna Low had the most audit errors. The run did not evaluate the routine packaging work assigned to Luna Low in the plan.

## Verification and handoff

Stored run artifacts and runner at `92b04c39cdffa216984c24cff39f334774364940`. `npm run bench:report --silent` scored all candidate answers and the deterministic baseline. An independent artifact check matched every parsed answer and token record to its CLI events, reproduced all baseline projections, and matched the six prompt hashes and schema hash to the manifest. `npm run verify` passed before both the artifact and evidence commits with 239 tests, strict typechecking, the production build and the static privacy check. Both staged diffs passed `git diff --cached --check`. The benchmark artifacts are outside the normal test and build inputs.
