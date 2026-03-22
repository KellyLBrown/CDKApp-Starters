#!/usr/bin/env node
import "source-map-support/register";
import * as cdk from "aws-cdk-lib";
import { EventDrivenPipelineStack } from "../lib/event-driven-pipeline-stack";

// ── Configuration ─────────────────────────────────────────────────────────────
// Edit the values below, or export environment variables before deploying:
//
//   APP_NAME=my-app  APP_ENV=prod  npx cdk deploy
//
const config = {
  /** Logical app name — used as a prefix for resource names. */
  appName:     process.env.APP_NAME   ?? "my-pipeline",

  /** Deployment environment: dev | staging | prod */
  environment: process.env.APP_ENV    ?? "dev",

  /** CloudFormation stack name. Defaults to <appName>-<environment>. */
  stackName:   process.env.STACK_NAME,

  /** AWS account ID. Leave undefined to use the account the CLI is configured for. */
  account:     process.env.CDK_ACCOUNT ?? process.env.CDK_DEFAULT_ACCOUNT,

  /** AWS region. Leave undefined to use the region the CLI is configured for. */
  region:      process.env.CDK_REGION  ?? process.env.CDK_DEFAULT_REGION ?? "us-east-1",
};

// ── Stack ─────────────────────────────────────────────────────────────────────
const app = new cdk.App();

new EventDrivenPipelineStack(app, config.stackName ?? `${config.appName}-${config.environment}`, {
  description: `${config.appName} [${config.environment}] — deployed by CDKApp`,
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
// To deploy dev + staging + prod from a single `cdk deploy`, comment out the
// block above and uncomment this loop:
//
// for (const environment of ["dev", "staging", "prod"] as const) {
//   new EventDrivenPipelineStack(app, `${config.appName}-${environment}`, {
//     description: `${config.appName} [${environment}]`,
//     env: { account: config.account, region: config.region },
//     tags: { Project: config.appName, Environment: environment, ManagedBy: "cdk" },
//   });
// }
