# 0013. Deploy from GitHub Actions through AWS OIDC

- **Status:** Accepted
- **Date:** 2026-12-27
- **Issue:** [#3](https://github.com/angelgarrido/moviola/issues/3)

## Context

Deploys depend on one person's machine, SSO session and secrets files. The repository is public, so CI must never hand AWS credentials to a fork or a pull request.

## Decision

GitHub Actions deploys: `dev` whenever `main` changes (a merged PR), `prod` when a version tag is pushed. The workflow runs the checks again, then assumes an AWS role through GitHub's OIDC provider, with no stored AWS keys. The role trusts only this repository's `dev` and `prod` environments, and those accept only `main` and version tags, so a pull request or a fork can never deploy. SST keeps each stage's secrets in the account, so GitHub holds none.

## Consequences

- Merging is deploying to `dev`, and tagging is releasing to `prod`; nobody needs local AWS credentials to ship.
- Secrets are still loaded by a person from local files, once per stage and when they change.
- The role has broad permissions (SST touches many services); its trust policy is what keeps it safe.
