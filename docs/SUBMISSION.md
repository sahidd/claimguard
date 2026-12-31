# ClaimGuard

ClaimGuard audits Indian hospital bills and insurance settlements in your browser and drafts evidence-backed requests for correction.

## Problem

Indian patients can face separate charges for items already included in room, procedure or treatment charges, or deductions from an insurer or third-party administrator (TPA) whose basis is unclear. Non-payable classifications and proportionate deductions can be difficult to reconcile against an itemized bill and the policy terms.

## Solution and features

Audit a hospital bill by itself or compare it with a TPA settlement. Import text-based PDFs, CSV, JSON or pasted text, then review extracted rows and confirm the policy facts. ClaimGuard checks billing arithmetic, duplicate charges, catalog matches and deductions, and shows the evidence, calculation and applicable citation for each material finding. It prepares separate editable drafts for hospital billing and the insurer’s grievance desk, with Markdown, plain-text and print export. Documents and results stay on the device. The app works offline after loading.

## Technology and results

TypeScript, React, Vite, PDF.js, Vitest, fast-check and GitHub Actions. The static app is hosted on GitHub Pages.

The verification suite passes 248 tests and covers 20 paired synthetic cases. On the six-case model benchmark subset, the deterministic engine scored 100% on both citation accuracy (17/17) and paise accuracy (145/145). The highest-scoring LLM-only configuration on those two metrics, Astra High, scored 11/18 and 142/151 respectively and had two cases fail a hard gate. [Benchmark evidence](https://github.com/sahidd/claimguard/blob/main/evidence/benchmarks-model-comparison.md)

## How Codex was used

Codex helped define the problem, design the rules and architecture, plan milestones, implement the app, build synthetic tests, compare model configurations, independently review the release, ship to Pages and automate verification and source monitoring. The release review flagged historical benchmark session IDs and contributor email metadata. The publication history was rewritten and checked before release.

## Limitations

Scanned PDFs require transcription, and ambiguous rows and policy terms require user review. Findings depend on the evidence and applicable policy and circular editions. ClaimGuard does not adjudicate coverage or submit grievances. Benchmark results come from synthetic cases.

[Live demo](https://sahidd.github.io/claimguard/) · [Source repository](https://github.com/sahidd/claimguard) · [Release v1.0.0](https://github.com/sahidd/claimguard/releases/tag/v1.0.0)
