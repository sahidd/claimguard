# ClaimGuard engineering and Codex workflow

Read [the specification](docs/SPEC.md) and [the evidence index](evidence/README.md) before changing project behavior. Keep work within the authorized lifecycle stage and record design changes in the specification and stage evidence.

## Package boundaries

- Keep catalog data and context rules in `packages/irdai-catalog`, parsing and normalization in `packages/bill-parser`, audit and reconciliation in `packages/policy-engine`, and letter rendering in `packages/dispute-kit`.
- Write pure, deterministic TypeScript in `packages/*`. Packages may use standard ECMAScript APIs. They must have no DOM, React, network, storage, PDF worker or Node runtime dependencies. Pass extracted text, policy facts and other environment inputs across typed interfaces. Avoid cycles and package imports from apps.
- Put React, browser file handling, PDF extraction and workers, review screens, printing and downloads in `apps/web`. Keep synthetic fixtures, golden outcomes and benchmark tooling in `benchmarks/`.

## Privacy and source data

- Process all input documents and resulting data on-device. Send zero bill-derived data over the network, including filenames, identifiers, diagnostics, findings, and exports. Apply this to settlement and policy data, too. Bundle runtime assets locally and omit analytics, remote fonts, hosted OCR, remote model calls and crash uploads.
- Keep session data in memory by default. Render uploads as untrusted text and prevent document content from triggering navigation, execution or remote resource loads. Previews and exports require user action. Keep real bills, screenshots, extracted text and identifying metadata out of Git, Codex prompts, CI, and the challenge evidence pack.

## Money, rules and citations

- Validate all input at runtime. Use exact integer paise and exact rate arithmetic. Document rounding stages and reconcile at the same accounting scope and base. Require `0 <= deduction <= billed`, `0 <= approved <= billed`, and `approved + deducted === billed`. Keep payable equal to approved on the same base. Derive complementary amounts, prevent cumulative over-deductions, and preserve contradictory source figures as evidence outside calculated results.
- Every IRDAI **list-item** finding must cite the circular/version, Annexure I, exact List I–IV and exact item number from an audited registry. For a regulation outside those lists, require its actual circular and clause. Preserve provenance and verify date, product and policy applicability before using a source to assert a violation. Never invent or infer a clause number from an item name. Use review status for missing facts.
- Keep policy excerpts and reported TPA citations distinct from verified authority. Show the user the evidence, applicable base, rounding and computation for each material issue.

## Changes, commits and verification

- Keep diffs scoped. Add focused unit and property coverage for changed parsing, money, rule precedence and citation behavior. Prefer named types, pure functions, stable rule IDs, and explicit missing-data states.
- Before every commit, run the repository's typecheck, unit and property suites once those suites exist. Run relevant fixture, UI and privacy checks for affected flows. Review the staged diff, run `git diff --cached --check`, and record commands, outcomes and remaining gaps. For documentation-only foundation commits before those suites exist, verify document links and scope plus any illustrative code that can be checked independently, and record suite status.
- Use scoped Conventional Commit messages. Keep evidence tied to immutable commits or explicit Git references. Record the actual model and reasoning effort if visible and use “unavailable” for unexposed settings. Never infer model aliases, effort, or benchmark results.

## Model and reasoning effort routing

| Candidate model | Work to route there | Starting effort |
| --- | --- | --- |
| `gpt-6-luna` | Mechanical documentation updates, fixture formatting, repetitive implementation with clear acceptance checks | Low |
| `gpt-6.2-sol` | Routine feature implementation, parser work, regression investigation, integration and code review | Medium |
| `gpt-6.3-astra` | Regulatory applicability review, ambiguous reconciliation, accounting invariants, architecture and independent release review | High |

Use IDs and effort levels only when exposed by the runtime. If a candidate is unavailable, use an available model and record the actual choice. Escalate on uncertainty or failed acceptance checks. Codex routing applies to development and synthetic benchmarking only. User audits run locally through deterministic rules.
