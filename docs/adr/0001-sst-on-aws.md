# 0001. SST on AWS, one region, `dev` and `prod`

- **Status:** Accepted
- **Date:** 2026-12-27

## Context

The backend is small: a static site, an API and a real-time channel. It should cost nearly nothing when nobody plays, be easy to tear down, and follow the same conventions as the reference repo `today`.

## Decision

All infrastructure is code in one SST app (`sst.config.ts`), on AWS, with SST's state kept in the account. Everything lives in `eu-west-3` so a stage can be removed in one go; the only exceptions are the ones AWS imposes (CloudFront's certificate in `us-east-1`, Route 53 records). Stages are `prod` on `robaplanos.agp.cat` and any other stage on `{stage}.robaplanos.agp.cat`; the former `moviola.agp.cat` addresses redirect there. The SST app is still called `moviola`, because renaming it would create a new one without its data. Every resource carries the project's tags. Secrets are SST secrets, loaded from git-ignored files listed in `secrets.template`.

Deploys are run by a person from their machine for now; [0013](0013-deploy-from-github-actions.md) moves them to GitHub Actions.

## Consequences

- Near-zero idle cost, and one command removes a stage.
- Tied to AWS; SST hides most of the wiring but not the services.
