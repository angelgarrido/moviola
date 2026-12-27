# 0013. Deploy from GitHub Actions through AWS OIDC

- **Status:** Accepted (not built yet)
- **Date:** 2026-12-27
- **Issue:** [#3](https://github.com/angelgarrido/moviola/issues/3)

## Context

Deploys depend on one person's machine, SSO session and secrets files. The repository is public, so CI must never hand AWS credentials to a fork or a pull request.

## Decision

A manual GitHub Actions workflow deploys a stage. It assumes an AWS role through GitHub's OIDC provider, with no stored AWS keys, and takes SST's secrets from a protected GitHub environment per stage. The role trusts only this repository's protected environments, never pull requests.

## Consequences

- Anyone with access to the protected environment can deploy from the browser; nobody needs local AWS credentials.
- Secrets move from local files to GitHub environments.
