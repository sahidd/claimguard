# 07 Ship

## M7.1 release

- [Public repository](https://github.com/sahidd/claimguard)
- [Live site](https://sahidd.github.io/claimguard/)
- [Release v1.0.0](https://github.com/sahidd/claimguard/releases/tag/v1.0.0)
- [Release Pages workflow](https://github.com/sahidd/claimguard/actions/runs/53006996984) succeeded on release commit `2350c462e92361d214cc426488638b87103a98d6`.

The plan called for `gpt-6-luna` at Low effort. The user requested `gpt-6.2-sol` at Medium because M6.1 identified a publication blocker involving session identifiers and contributor email in Git history. The runtime identified Codex as GPT-6. Its exact model ID and effective reasoning effort were unavailable.

Tooling used Git 2.55.0.windows.3, GitHub CLI 2.108.0, Python 3.13.17, git-filter-repo 2.47.0, Node.js 24.19.0, npm 11.17.0 and Microsoft Edge 159.0.4402.78. GitHub Actions used Node.js 24 on Ubuntu.

## Publication privacy gate

| Check | Result |
| --- | --- |
| Original history inventory | The 24 session IDs removed by `c821a41` were present in historical patches and 168 commit/file combinations. One distinct author/committer identity required mapping. |
| Rewrite | Preserved all 34 commits. Replaced all 24 IDs with `[REDACTED-SESSION-ID]` and mapped the author and committer to the verified GitHub noreply identity. The rewritten tip had the same tree as the private tip. No fallback was needed. |
| Rewritten history scan | Zero ID matches across reachable blobs, patches and commit metadata. Zero ordinary emails in blobs, messages, paths, authors, committers or taggers. Git object verification passed. |
| Credential and path scan | Zero matches for the requested credential prefixes, credential header pattern, Gmail address or workstation path. Zero credential-shaped or credential assignment matches. Before adding release commits, the broad token search had 668 commit/file hits across 56 paths, attributable to benchmark usage counters and parser terminology. The publication workflow adds the standard GitHub Pages OIDC permission. |
| Private repository | The original repository stayed clean on `14d2850` with no Git remote. [Commit map](commit-map.md) links old evidence references to the rewritten commits. |

## Build and deployment

`npm ci`, `npm run verify` and `npm audit --omit=dev` passed in the publication clone. Verification covered TypeScript, 248 tests in 21 files, eight properties, all 20 paired synthetic cases, Vite and the production asset/privacy check. The audit reported zero production vulnerabilities. Before committing, reviewed staged diffs, ran `git diff --cached --check` and reran `npm run verify`. History checks ran before pushing.

The production preview used `vite preview --base /claimguard/` with `check-preview.mjs`. The initial root-mounted preview returned HTML for JavaScript requests at the Pages subpath. Rerunning with the explicit subpath passed both browser workflows, offline operation, PDF import, Markdown and text export, print isolation and network checks.

The [first Pages run](https://github.com/sahidd/claimguard/actions/runs/53006744134) succeeded and reported a Node 20 action runtime deprecation in its artifact upload. The release workflow updated the Pages upload and deploy actions to v5. [Upload action release](https://github.com/actions/upload-pages-artifact/releases/tag/v5.0.1) · [Deploy action release](https://github.com/actions/deploy-pages/releases/tag/v5.0.1)

## Live site checks

| Check | Observed result |
| --- | --- |
| Page and assets | HTTP 200 for the page, JavaScript and CSS with their expected content types. HTML referenced relative assets resolved beneath `/claimguard/assets/`. |
| Bill-only workflow | Synthetic bill passed import, review, audit and hospital Markdown export. |
| Bill versus TPA | Synthetic bill and settlement passed import, review, audit and hospital Markdown export. The additional settlement sample produced the expected insurer text draft. |
| Offline operation and exports | Both workflows passed at 360 px after disconnect. First local PDF import also passed offline. Verified text downloads, print isolation and object URL cleanup. |
| Connected privacy check | Edge recorded zero HTTP requests after the initial page load during both synthetic workflows, PDF imports and export. No CSP violations or document data in browser storage. |

## Accepted risks carried from M6.1

- The July 2020 Annexure I comparison uses the complete published mirror. The official supersession schedule and corrigendum corroborate the instrument identity. Applicability remains visible in findings. [Source assessment](06-review.md#accepted-risks)
- The browser form covers the displayed whole-claim adjustment order and running balance. Other orders or scopes require leaving terms unconfirmed. Complex stays and scanned pages depend on reviewed input or transcription.
- Browser verification covered Edge with synthetic documents. Full browser and assistive-technology coverage, adversarial PDF resource exhaustion and browser-extension behavior remain untested.
