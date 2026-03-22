#!/usr/bin/env node
import "source-map-support/register";
import * as cdk from "aws-cdk-lib";
import { StaticSiteStack } from "../lib/static-site-stack";

// ── Configuration ─────────────────────────────────────────────────────────────
// Edit the values below, or export environment variables before deploying:
//
//   APP_NAME=my-site  DOMAIN_NAME=www.example.com  HOSTED_ZONE=example.com  npx cdk deploy
//
const config = {
  /** Logical app name — used as a prefix for resource names. */
  appName:     process.env.APP_NAME        ?? "my-site",

  /** Deployment environment: dev | staging | prod */
  environment: process.env.APP_ENV         ?? "dev",

  /** CloudFormation stack name. Defaults to <appName>-<environment>. */
  stackName:   process.env.STACK_NAME,

  /** AWS account ID. Must be explicit for CloudFront + ACM (us-east-1 cert). */
  account:     process.env.CDK_ACCOUNT     ?? process.env.CDK_DEFAULT_ACCOUNT,

  /** AWS region. Must be us-east-1 if using a custom domain (ACM + CloudFront). */
  region:      process.env.CDK_REGION      ?? process.env.CDK_DEFAULT_REGION ?? "us-east-1",

  // ── Custom domain (optional) ─────────────────────────────────────────────
  // Leave both undefined to use the CloudFront *.cloudfront.net domain instead.

  /** Full domain name, e.g. "www.example.com" or "example.com" */
  domainName:      process.env.DOMAIN_NAME      ?? undefined,

  /** Route53 hosted zone that owns domainName, e.g. "example.com" */
  hostedZoneDomain: process.env.HOSTED_ZONE     ?? undefined,
};

// ── Stack ─────────────────────────────────────────────────────────────────────
const app = new cdk.App();

new StaticSiteStack(app, config.stackName ?? `${config.appName}-${config.environment}`, {
  description: `${config.appName} [${config.environment}] — static site`,
  env: {
    account: config.account,
    region:  config.region,
  },
  tags: {
    Project:     config.appName,
    Environment: config.environment,
    ManagedBy:   "cdk",
  },
  domainName:       config.domainName,
  hostedZoneDomain: config.hostedZoneDomain,
});

// ── Multiple environments ────────────────────────────────────────────────────
// for (const environment of ["dev", "staging", "prod"] as const) {
//   new StaticSiteStack(app, `${config.appName}-${environment}`, {
//     env: { account: config.account, region: config.region },
//     tags: { Project: config.appName, Environment: environment, ManagedBy: "cdk" },
//     domainName:       environment === "prod" ? "www.example.com" : `${environment}.example.com`,
//     hostedZoneDomain: "example.com",
//   });
// }
