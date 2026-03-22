# VPC Network Foundation

Production-ready VPC with 3 AZs, 3 subnet tiers (public/private/isolated), 2 NAT gateways, S3 and DynamoDB gateway endpoints, six interface endpoints, VPC Flow Logs to S3, and a bastion host accessible only via SSM Session Manager.

## Use as a foundation

Export the VPC ID from this stack and import it into other stacks:

```typescript
const vpc = ec2.Vpc.fromLookup(this, 'Vpc', { vpcId: 'vpc-xxxx' });
```

Or use CloudFormation exports:
```typescript
const vpcId = cdk.Fn.importValue('VpcNetworkStack-VpcId');
```

## Bastion access

```bash
aws ssm start-session --target <instance-id>
```

No SSH key or open security group ports required.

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
