# Setting up deploys from GitHub Actions

One-time setup so that GitHub Actions can deploy an SST app to AWS without storing AWS keys: `dev` on every merge to `main`, `prod` on a `v*` tag. Written for Robaplanos and reusable for any of our SST repos (La Gira): change the variables in step 0 and copy `.github/workflows/deploy.yml`.

How it fits together:

- GitHub's OIDC provider issues a short-lived token to each workflow run.
- An IAM role trusts that token only when it comes from this repo's `dev` or `prod` environment.
- The GitHub environments accept deploys only from `main` (`dev`) and `v*` tags (`prod`).
- SST keeps each stage's secrets in the AWS account, so GitHub holds no secrets at all.

Run everything from the repo's root, signed in to AWS (`npm run sso`) and to GitHub (`gh auth status`).

## 0. Variables

Change these for each repo; the rest of the commands use them.

```bash
REPO=angelgarrido/moviola          # owner/name on GitHub
ROLE=moviola-github-deploy         # IAM role name, one per repo
PROFILE=moviola-temp               # AWS CLI profile of the target account
REGION=eu-west-3
PROJECT=moviola                    # value of the `project` tag

ACC=$(aws sts get-caller-identity --profile "$PROFILE" --query Account --output text)
# GitHub identifies the repo by its immutable ids, not only by its name:
# repo:<owner>@<owner id>/<repo>@<repo id>. Read the exact prefix instead of typing it.
SUB=$(gh api "repos/$REPO/actions/oidc/customization/sub" --jq .sub_claim_prefix)
echo "account ok, subject prefix: $SUB"
```

If `SUB` comes back empty, the repo uses the classic subject: set `SUB=repo:$REPO` by hand.

## 1. GitHub's OIDC provider in AWS (once per AWS account)

```bash
aws iam create-open-id-connect-provider --profile "$PROFILE" \
  --url https://token.actions.githubusercontent.com \
  --client-id-list sts.amazonaws.com \
  --thumbprint-list 6938fd4d98bab03faadb97b34396831e3780aea1 \
  --tags Key=project,Value="$PROJECT"
```

`EntityAlreadyExists` means another repo in the same account already created it: skip this step.

## 2. The deploy role

The trust policy accepts only the repo's `dev` and `prod` environments, so pull requests and forks can never assume the role.

```bash
cat > /tmp/github-deploy-trust.json <<JSON
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": { "Federated": "arn:aws:iam::${ACC}:oidc-provider/token.actions.githubusercontent.com" },
    "Action": "sts:AssumeRoleWithWebIdentity",
    "Condition": { "StringEquals": {
      "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
      "token.actions.githubusercontent.com:sub": [
        "${SUB}:environment:dev",
        "${SUB}:environment:prod"
      ]
    } }
  }]
}
JSON

# New role:
aws iam create-role --profile "$PROFILE" --role-name "$ROLE" \
  --description "GitHub Actions deploys of $REPO (dev and prod environments only)" \
  --assume-role-policy-document file:///tmp/github-deploy-trust.json \
  --tags Key=project,Value="$PROJECT"
aws iam attach-role-policy --profile "$PROFILE" --role-name "$ROLE" \
  --policy-arn arn:aws:iam::aws:policy/AdministratorAccess

# Existing role (to fix the trust policy only):
aws iam update-assume-role-policy --profile "$PROFILE" --role-name "$ROLE" \
  --policy-document file:///tmp/github-deploy-trust.json
```

The role gets `AdministratorAccess` because SST touches many services (CloudFront, Lambda, IoT, S3, IAM, SSM, Route 53, ACM). The trust policy is what keeps it safe.

## 3. GitHub environments and the role variable

```bash
for ENV in dev prod; do
  gh api -X PUT "repos/$REPO/environments/$ENV" --input - <<'JSON' >/dev/null
{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}
JSON
  gh variable set AWS_ROLE_ARN --repo "$REPO" --env "$ENV" --body "arn:aws:iam::${ACC}:role/${ROLE}"
done
gh api -X POST "repos/$REPO/environments/dev/deployment-branch-policies" -f name=main -f type=branch >/dev/null
gh api -X POST "repos/$REPO/environments/prod/deployment-branch-policies" -f name='v*' -f type=tag >/dev/null
```

Optional: to approve each `prod` deploy by hand, add yourself as a required reviewer of the `prod` environment (GitHub → Settings → Environments → `prod`).

## 4. The workflow

Copy `.github/workflows/deploy.yml` from Robaplanos. It must:

- run on `push` to `main` and to `v*` tags, and pick the environment and stage from the ref;
- ask for `id-token: write` only in the deploy job;
- check out with the SHA-256 snippet if the repo uses SHA-256 objects (`actions/checkout` can't fetch them);
- use `aws-actions/configure-aws-credentials` with `role-to-assume: ${{ vars.AWS_ROLE_ARN }}` and the region;
- run `npx sst deploy --stage <stage>`, with `CI` set so `sst.config.ts` drops the local AWS profile.

## 5. Secrets, once per stage

SST keeps them in the account; the workflow only reuses them. Load them before the first deploy of each stage, and again whenever one changes:

```bash
npm run secrets:load-dev
npm run secrets:load-prod
```

## 6. Check

```bash
# The trust policy lists exactly the two environments
aws iam get-role --profile "$PROFILE" --role-name "$ROLE" \
  --query 'Role.AssumeRolePolicyDocument.Statement[0].Condition' --output json
# The environments and their variable
gh api "repos/$REPO/environments" --jq '.environments[].name'
gh variable list --repo "$REPO" --env dev
```

Then merge a PR into `main` and watch the run: `gh run list --workflow deploy.yml --limit 1`, then `gh run watch <id>`. `Not authorized to perform sts:AssumeRoleWithWebIdentity` means the trust policy's subject doesn't match: check `SUB` in step 0 and update the role (step 2, existing role).

Once `dev` is green, ship `prod` with a tag:

```bash
git switch main && git pull
git tag v1.0.0 && git push origin v1.0.0
```
