# Static Site (CloudFront + S3)

CloudFront distribution with S3 origin, Origin Access Control, HTTPS redirect, security response headers, and SPA 404→index.html routing.

## Custom domain (optional)

Set `domainName` and `hostedZoneDomain` in `bin/app.ts`:

```typescript
new StaticSiteStack(app, 'StaticSiteStack', {
  domainName: 'www.example.com',
  hostedZoneDomain: 'example.com',
});
```

CDK will provision an ACM certificate and Route53 alias record automatically.

## Deploy your site

Put your built frontend files in `site/`, then deploy:
```bash
npx cdk deploy
```

CloudFront cache is automatically invalidated on each deploy.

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
