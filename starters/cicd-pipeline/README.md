# CI/CD Pipeline (CDK Pipelines)

Self-mutating CDK Pipeline connected to GitHub via AWS CodeStar Connections. Deploys through Staging and Production stages with manual approval.

## Setup

1. Create a GitHub connection in the AWS Console:
   https://console.aws.amazon.com/codesuite/settings/connections

2. Set environment variables:
```bash
export GITHUB_CONNECTION_ARN=arn:aws:codestar-connections:...
export GITHUB_OWNER=your-github-org
export GITHUB_REPO=your-repo-name
```

3. Replace `lib/stages/app-stage.ts` with your real application stacks.

4. Deploy the pipeline (only needed once — it self-updates after that):
```bash
npx cdk deploy
```

## Prerequisites

- Node.js ≥ 20
- AWS CLI configured (`aws configure`)
- CDK bootstrapped (`npx cdk bootstrap`)

## Deploy

```bash
npm install
npx cdk diff
npx cdk deploy
```

## Tear down

```bash
npx cdk destroy
```
