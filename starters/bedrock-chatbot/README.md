# Bedrock Chatbot

Conversational AI using Amazon Bedrock (Claude 3.5 Sonnet by default). Multi-turn conversation history stored in DynamoDB with 7-day TTL.

## Request Bedrock model access

Before deploying, enable model access in the AWS Console:
https://console.aws.amazon.com/bedrock/home#/modelaccess

Enable: **Anthropic Claude 3.5 Sonnet** (or whichever model you plan to use).

## Chat

```bash
curl -XPOST <ApiUrl> \
  -H 'Content-Type: application/json' \
  -d '{"sessionId": "my-session", "message": "Hello!"}'
```

## Switch models

Change `BEDROCK_MODEL_ID` in `lib/bedrock-chatbot-stack.ts` or set the Lambda env var after deploy.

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
