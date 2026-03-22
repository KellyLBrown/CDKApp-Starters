#!/usr/bin/env node
import "source-map-support/register";
import * as cdk from "aws-cdk-lib";
import { FullStackWebappStack } from "../lib/full-stack-webapp-stack";

// ── Configuration ─────────────────────────────────────────────────────────────
// Edit the values below, or export environment variables before deploying:
//
//   APP_NAME=my-app  APP_ENV=prod  DOMAIN_NAME=app.example.com  npx cdk deploy
//
const config = {
  /** Logical app name — used as a prefix for resource names. */
  appName:     process.env.APP_NAME   ?? "my-webapp",

  /** Deployment environment: dev | staging | prod */
  environment: process.env.APP_ENV    ?? "dev",

  /** CloudFormation stack name. Defaults to <appName>-<environment>. */
  stackName:   process.env.STACK_NAME,

  /** AWS account ID. */
  account:     process.env.CDK_ACCOUNT ?? process.env.CDK_DEFAULT_ACCOUNT,

  /** AWS region. Use us-east-1 if attaching a custom domain (ACM + CloudFront). */
  region:      process.env.CDK_REGION  ?? process.env.CDK_DEFAULT_REGION ?? "us-east-1",

  // ── Custom domain (optional) ─────────────────────────────────────────────
  /** Full domain, e.g. "app.example.com". Leave undefined to use CloudFront domain. */
  domainName:       process.env.DOMAIN_NAME ?? undefined,

  /** Route53 hosted zone, e.g. "example.com". Required when domainName is set. */
  hostedZoneDomain: process.env.HOSTED_ZONE ?? undefined,

  // ── Cognito callbacks ────────────────────────────────────────────────────
  callbackUrls: (process.env.CALLBACK_URLS ?? "http://localhost:3000/callback").split(","),
  logoutUrls:   (process.env.LOGOUT_URLS   ?? "http://localhost:3000").split(","),
};

// ── Stack ─────────────────────────────────────────────────────────────────────
const app = new cdk.App();

new FullStackWebappStack(app, config.stackName ?? `${config.appName}-${config.environment}`, {
  description: `${config.appName} [${config.environment}] — full-stack web app`,
  env: {
    account: config.account,
    region:  config.region,
  },
  tags: {
    Project:     config.appName,
    Environment: config.environment,
    ManagedBy:   "cdk",
  },
});

// ── Multiple environments ────────────────────────────────────────────────────
// for (const environment of ["dev", "staging", "prod"] as const) {
//   new FullStackWebappStack(app, `${config.appName}-${environment}`, {
//     env: { account: config.account, region: config.region },
//     tags: { Project: config.appName, Environment: environment, ManagedBy: "cdk" },
//   });
// }
