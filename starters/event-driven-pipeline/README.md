# Event-Driven Pipeline

SNS fan-out topic delivers to three independent SQS queues (notify, analytics, audit), each backed by a Lambda consumer with a dead-letter queue. A custom EventBridge bus routes domain events to the topic.

## Publish an event

```bash
aws sns publish \
  --topic-arn <TopicArn> \
  --message '{"eventType": "order.created", "orderId": "123"}'
```

## Consumer files

| Consumer | File |
|---|---|
| Notify | `src/handlers/notify.ts` |
| Analytics | `src/handlers/analytics.ts` |
| Audit | `src/handlers/audit.ts` |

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
