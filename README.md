# ClaimGuard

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

[Codex evidence pack](evidence/README.md)

ClaimGuard is an open-source, client-side auditor for Indian hospital bills and third-party administrator (TPA) settlements. It checks charges against IRDAI non-payables lists, reconciles billed, approved and deducted amounts, and prepares editable hospital and insurer dispute letters. Document processing and exports run in the browser. After the app loads, both workflows work offline.

## Run locally

With Node.js 24, run the verification and production build from the repository root.

```sh
npm ci && npm run verify
```

To open the app locally, run `npm exec --workspace @claimguard/web -- vite`.
