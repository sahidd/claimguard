# ClaimGuard

ClaimGuard audits Indian hospital bills and insurance settlements in your browser and drafts evidence-backed requests for correction.

[Live demo](https://sahidd.github.io/claimguard/) · [Release v1.0.0](https://github.com/sahidd/claimguard/releases/tag/v1.0.0) · [Codex evidence pack](evidence/README.md)

## What it does

ClaimGuard is an open-source, client-side auditor for Indian hospital bills and third-party administrator (TPA) settlements. It checks charges against IRDAI non-payables lists, reconciles billed, approved and deducted amounts, and prepares editable hospital and insurer dispute letters. Document processing and exports run in the browser. After the app loads, both workflows work offline. Bills, settlements, policy inputs, and audit results stay on the device.

## Why it matters

A hospital bill can list items separately even when they are already included in room, procedure, or treatment charges. A settlement can also apply room-rent-based deductions to medicines, implants, or fixed-price packages that fall outside the applicable calculation. An itemized audit helps patients identify which charges or deductions to question and what evidence to ask for.

## Features

- Audit a hospital bill on its own or reconcile it against a TPA settlement.
- Import text-based PDFs, CSV, JSON, or pasted text and review the extracted rows before auditing.
- Use the 2024 IRDAI edition or select the 2020 legacy option when applicable.
- Review cited findings with calculations in exact integer paise.
- Edit separate hospital and insurer letters and export them as Markdown, plain text, or via Print / Save as PDF.
- Work offline after the initial load, with documents and audit results kept on the device.

## How it works

1. [`bill-parser`](packages/bill-parser/) normalizes hospital bills and TPA settlements while preserving source rows and import issues.
2. [`irdai-catalog`](packages/irdai-catalog/) provides versioned IRDAI entries, exact citations, and billing context for item matches.
3. [`policy-engine`](packages/policy-engine/) checks the charges and reconciles payments and deductions against the available policy facts.
4. [`dispute-kit`](packages/dispute-kit/) turns selected findings into separate hospital and insurer drafts.
5. [`apps/web`](apps/web/) runs the workflow in the browser and handles local PDF extraction, review, and export.

## Test it in 2 minutes

1. Open the [live demo](https://sahidd.github.io/claimguard/) and choose **Sample: bill only** or **Sample: bill + TPA settlement** under **Try a sample**.
2. Review the prefilled rows, check **I reviewed the imported rows…**, and select **Run audit**.
   - **Bill only** flags possible duplicate doctor visits and nursing charges. Letter B asks the insurer for settlement information.
   - **Bill + TPA settlement** flags a surgeon fee for package review, a ₹500 billing arithmetic error, and a ₹200 room-linked cut on medicines with no cited clause. The sample has its policy terms filled in.
3. Under **Dispute letters**, review Letter A for hospital billing and Letter B for the insurer. Each draft offers **Download .md**, **Download .txt**, and **Print / Save as PDF**.

Open **More samples for IRDAI catalog findings** to check List I coverage for nitrile gloves and a separately billed List II handwash charge.

To test file upload, use the download links under the sample buttons or save these fixtures and open them in the matching audit mode. For the settlement sample, enter policy version `SYN-v1` and room-linked professional-fees clause `P.4` under **Enter verified policy terms**, then check the policy confirmation box to reproduce the sample's confirmed deduction finding.

- Bill only · [Duplicate charges bill](benchmarks/fixtures/cases/16-reverse-duplicates/bill.json)
- Bill + TPA · [Package bill](benchmarks/fixtures/cases/11-overlapping-requests/bill.json) and [TPA settlement](benchmarks/fixtures/cases/11-overlapping-requests/settlement.json)
- Catalog · [List I bill](benchmarks/fixtures/cases/04-optional-excluded/bill.json) and [List II bill](benchmarks/fixtures/cases/01-room-boundary/bill.csv)

![ClaimGuard settlement sample findings showing the ₹500 line calculation and the room-linked deduction on medicines](docs/judge-sample-results.png)

## Run locally

With Node.js 24, run the verification and production build from the repository root.

```sh
npm ci && npm run verify
```

To open the app locally, run `npm exec --workspace @claimguard/web -- vite`.

## Quality and evidence

The verification suite passes **253 tests**. The required GitHub Actions check gates merges to `main` and covers typechecking, tests, the production build, privacy checks, a dependency audit, and headless browser workflows. [CI workflow](.github/workflows/ci.yml) · [Verification evidence](evidence/README.md)

On six synthetic benchmark cases, the deterministic engine achieved **100% citation accuracy (17/17)** and **100% paise accuracy (145/145)**. Astra High, the highest-scoring LLM-only configuration on both measures, scored **11/18** and **142/151**, respectively, with two cases failing a hard gate. [Model benchmark](evidence/benchmarks-model-comparison.md)

[Codex evidence pack](evidence/README.md) · [Engineering and Codex workflow](AGENTS.md)

## Limitations

Scanned PDFs require transcription, and ambiguous rows and policy terms require user review. Findings depend on the evidence and applicable policy and circular editions. ClaimGuard does not adjudicate coverage or submit grievances. Benchmark results come from synthetic cases.

## License

[MIT](LICENSE)
