# WebSocket API

API Gateway WebSocket API with $connect, $disconnect, and custom message routes backed by Lambda. Active connections stored in DynamoDB with a userId GSI for server-initiated pushes.

## Connect

```bash
npm install -g wscat
wscat -c wss://<api-id>.execute-api.<region>.amazonaws.com/v1
```

## Send a message

```json
{ "action": "sendmessage", "data": "Hello!" }
```

## Handler files

| Route | File |
|---|---|
| $connect | `src/handlers/connect.ts` |
| $disconnect | `src/handlers/disconnect.ts` |
| sendmessage | `src/handlers/message.ts` |
| $default | `src/handlers/default.ts` |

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
