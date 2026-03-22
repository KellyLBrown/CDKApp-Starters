# ECS Fargate Service

Containerised service on ECS Fargate behind an Application Load Balancer. Includes an ECR repository, ARM64 Fargate tasks, CPU + request-count auto-scaling, and CloudWatch alarms.

## Build and push your image

```bash
# Get the ECR repo URI from the EcrRepoUri stack output
ECR_URI=$(aws cloudformation describe-stacks --stack-name EcsFargateServiceStack \
  --query 'Stacks[0].Outputs[?OutputKey==`EcrRepoUri`].OutputValue' --output text)

aws ecr get-login-password | docker login --username AWS --password-stdin $ECR_URI
docker buildx build --platform linux/arm64 -t $ECR_URI:latest --push .
```

Then force a new ECS deployment:
```bash
aws ecs update-service --cluster <cluster> --service <service> --force-new-deployment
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
