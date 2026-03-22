# Step Functions Workflow

Express Step Functions workflow with validate → process → notify steps, error handling with Catch/Retry blocks, Choice branching for dry-run mode, and an API Gateway trigger.

## Start a workflow

```bash
curl -XPOST <ApiUrl>/execute \
  -H 'Content-Type: application/json' \
  -d '{"input": "data", "dryRun": false}'
```

## Step files

| Step | File |
|---|---|
| Validate | `src/steps/validate.ts` |
| Process | `src/steps/process.ts` |
| Notify | `src/steps/notify.ts` |
| On Error | `src/steps/on-error.ts` |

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
