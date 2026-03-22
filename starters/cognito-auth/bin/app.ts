#!/usr/bin/env node
import "source-map-support/register";
import * as cdk from "aws-cdk-lib";
import { CognitoAuthStack } from "../lib/cognito-auth-stack";

// ── Configuration ─────────────────────────────────────────────────────────────
// Edit the values below, or export environment variables before deploying:
//
//   APP_NAME=my-app  APP_ENV=prod  CALLBACK_URLS=https://app.example.com/callback  npx cdk deploy
//
const config = {
  /** Logical app name — used as a prefix for resource names. */
  appName:     process.env.APP_NAME   ?? "my-app",

  /** Deployment environment: dev | staging | prod */
  environment: process.env.APP_ENV    ?? "dev",

  /** CloudFormation stack name. Defaults to <appName>-<environment>. */
  stackName:   process.env.STACK_NAME,

  /** AWS account ID. */
  account:     process.env.CDK_ACCOUNT ?? process.env.CDK_DEFAULT_ACCOUNT,

  /** AWS region. */
  region:      process.env.CDK_REGION  ?? process.env.CDK_DEFAULT_REGION ?? "us-east-1",

  // ── Cognito OAuth callback / logout URLs ─────────────────────────────────
  // Comma-separated list of allowed redirect URIs after sign-in.
  callbackUrls: (process.env.CALLBACK_URLS ?? "http://localhost:3000/callback").split(","),

  // Comma-separated list of allowed redirect URIs after sign-out.
  logoutUrls:   (process.env.LOGOUT_URLS   ?? "http://localhost:3000").split(","),
};

// ── Stack ─────────────────────────────────────────────────────────────────────
const app = new cdk.App();

new CognitoAuthStack(app, config.stackName ?? `${config.appName}-${config.environment}`, {
  description: `${config.appName} [${config.environment}] — Cognito auth`,
  env: {
    account: config.account,
    region:  config.region,
  },
  tags: {
    Project:     config.appName,
    Environment: config.environment,
    ManagedBy:   "cdk",
  },
  callbackUrls: config.callbackUrls,
  logoutUrls:   config.logoutUrls,
});

// ── Multiple environments ────────────────────────────────────────────────────
// for (const environment of ["dev", "staging", "prod"] as const) {
//   new CognitoAuthStack(app, `${config.appName}-${environment}`, {
//     env: { account: config.account, region: config.region },
//     tags: { Project: config.appName, Environment: environment, ManagedBy: "cdk" },
//     callbackUrls: environment === "prod"
//       ? ["https://app.example.com/callback"]
//       : [`https://${environment}.example.com/callback`, "http://localhost:3000/callback"],
//     logoutUrls: environment === "prod"
//       ? ["https://app.example.com"]
//       : [`https://${environment}.example.com`, "http://localhost:3000"],
//   });
// }
