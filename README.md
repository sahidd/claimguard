# ClaimGuard

[Live demo](https://sahidd.github.io/claimguard/)

ClaimGuard is an open-source, client-side auditor for Indian hospital bills and third-party administrator (TPA) settlements. It checks charges against IRDAI non-payables lists, reconciles billed, approved and deducted amounts, and prepares editable hospital and insurer dispute letters. Document processing and exports run in the browser. After the app loads, both workflows work offline.

## Run locally

With Node.js 24, run the verification and production build from the repository root.

```sh
npm ci && npm run verify
```

To open the app locally, run `npm exec --workspace @claimguard/web -- vite`.

[Codex evidence pack](evidence/README.md)
