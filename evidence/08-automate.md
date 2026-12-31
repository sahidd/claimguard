# 08 Automate

## M8.1 automation and verification

Codex identified as GPT-6. The exact model ID and effective reasoning effort were unavailable. The requested configuration was `gpt-6.2-sol` at Medium for CI, release and recovery integration.

[Automation PR #1](https://github.com/sahidd/claimguard/pull/1) squash-merged as `c35d47a8a03d612ef709e2575e04d14b0a1a0825`.

| Workflow | Observed result |
| --- | --- |
| [ClaimGuard CI](../.github/workflows/ci.yml) | Node 24 with npm caching, clean install, typecheck, 248 tests in 21 files, production build and static privacy scan, production dependency audit and the headless Chromium production preview. Architecture and package boundaries are tested through `npm run verify`. The full browser script ran. [Passing PR run](https://github.com/sahidd/claimguard/actions/runs/53008788412) · [Passing main run](https://github.com/sahidd/claimguard/actions/runs/53009038294) |
| [Pages](../.github/workflows/pages.yml) | Pushes to main and manual dispatch on main run the shared verification workflow. Pages uploads the verified dist and deploys only after the verification job succeeds. The deployment on the automation merge completed successfully. [Pages run](https://github.com/sahidd/claimguard/actions/runs/53009038470) |
| [IRDAI source watch](../.github/workflows/irdai-source-watch.yml) | Runs Mondays at 03:30 UTC and on manual dispatch. The manual run checked three PDFs, matched all three hashes and skipped issue creation. The repository had zero issues with the `regulatory-review` label after the run. [Source-watch run](https://github.com/sahidd/claimguard/actions/runs/53009047529) |
| [Dependabot](../.github/dependabot.yml) | Weekly root npm updates group minor and patch releases. GitHub Actions updates also run weekly. Both initial version checks succeeded. [npm run](https://github.com/sahidd/claimguard/actions/runs/53009047805) · [Actions run](https://github.com/sahidd/claimguard/actions/runs/53009047932) |

The [first hosted CI run](https://github.com/sahidd/claimguard/actions/runs/53008420806) passed the suite and audit but failed the textarea browser privacy assertion. The fix sets spellcheck explicitly on document and draft textareas and checks the autocomplete attribute and effective spellcheck separately. The next hosted Chromium run passed.

## Merge gate and live check

- GitHub's protection API reported that `main` requires `Verify ClaimGuard` from the GitHub Actions app (ID `15368`), requires up-to-date branches, and disables force pushes and branch deletion. Admin bypass is enabled.
- [Deliberately failing PR #2](https://github.com/sahidd/claimguard/pull/2) changed a single catalog smoke test assertion. Typechecking passed, and the [CI run](https://github.com/sahidd/claimguard/actions/runs/53009122314) reported the expected assertion failure with 247 other tests passing. `gh pr checks --required` showed the required check failing and GitHub reported `mergeStateStatus: BLOCKED`. The PR was closed unmerged and its branch was deleted.
- After the automation merge and deployment, the [live site](https://sahidd.github.io/claimguard/) returned HTTP 200. The Edge check completed both synthetic workflows at 360 px and exercised offline PDF import, Markdown and TXT export, print isolation and object URL cleanup. It observed zero runtime HTTP requests after initial load and no stored documents.

## Source baseline and recovery

The [committed baseline](../packages/irdai-catalog/sources.lock.json) links the English 2024 circular and Annexure 6 attachments from the IRDAI document page and the 2020 Annexure I mirror cited in the rules. The unversioned official links returned the same PDF bytes as the attachments published on the document page when the baseline was captured. The watcher compares raw SHA-256 hashes and reports the expected and observed values on drift. It reports HTTP and non-PDF responses as fetch failures. A failing run opens or updates one open `regulatory-review` issue. Maintainers can review the source, scope and applicability, submit any justified changes and synthetic regressions through a PR, rerun the watcher with `gh workflow run irdai-source-watch.yml --ref main`, and close the issue when resolved.

For a CI failure, inspect the failing job and apply the fix through a PR. For a deployment infrastructure failure, rerun Pages from main and rerun the live preview script once published. Both automation workflows use the default GitHub token with job-appropriate permissions and the public repository's GitHub Actions runners.

## Local verification and remaining risks

- `npm ci`, `npm run verify`, `npm audit --omit=dev --audit-level=high` and the local production preview passed. The production audit reported zero vulnerabilities. `git diff --cached --check` passed before each commit, including the intentionally failing test commit.
- `node scripts/check-irdai-sources.mjs` matched all three sources. Locally stubbed fetches separately produced hash drift, HTTP 503 and a non-PDF response with exit status 1. The successful hosted dispatch did not exercise GitHub issue creation or update.
- PDF repackaging or a transient outage can trigger review. A newly published circular or a replacement attachment at a new URL can escape the fixed-URL watch. The 2020 Annexure depends on a third-party mirror. GitHub controls schedule delivery.
- Admins can bypass the merge check. Hosted browser coverage uses headless Chromium with synthetic inputs. The live check used Edge. [Earlier release limitations](07-ship.md#accepted-risks-carried-from-m61)
