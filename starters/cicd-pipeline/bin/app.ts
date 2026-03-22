#!/usr/bin/env node
import "source-map-support/register";
import * as cdk from "aws-cdk-lib";
import { CicdPipelineStack } from "../lib/cicd-pipeline-stack";

// ── Configuration ─────────────────────────────────────────────────────────────
// Edit the values below, or export environment variables before deploying.
//
// Prerequisites:
//   1. Create a GitHub connection in AWS CodeStar Connections:
//      https://console.aws.amazon.com/codesuite/settings/connections
//   2. Export GITHUB_CONNECTION_ARN before running cdk deploy.
//
const config = {
  /** Logical app name — used as a prefix for resource names. */
  appName:     process.env.APP_NAME   ?? "my-app",

  /** CloudFormation stack name for the pipeline itself. */
  stackName:   process.env.STACK_NAME ?? "CicdPipelineStack",

  /** AWS account ID. Must be explicit for CDK Pipelines. */
  account:     process.env.CDK_ACCOUNT ?? process.env.CDK_DEFAULT_ACCOUNT,

  /** AWS region. Must be explicit for CDK Pipelines. */
  region:      process.env.CDK_REGION  ?? process.env.CDK_DEFAULT_REGION ?? "us-east-1",

  // ── GitHub connection ─────────────────────────────────────────────────────
  /** ARN of the CodeStar Connection to GitHub. Required. */
  githubConnectionArn: process.env.GITHUB_CONNECTION_ARN ?? "",

  /** GitHub owner (user or org), e.g. "myorg" */
  githubOwner: process.env.GITHUB_OWNER ?? "your-github-owner",

  /** GitHub repository name, e.g. "my-app" */
  githubRepo:  process.env.GITHUB_REPO  ?? "your-repo-name",

  /** Branch to track. Defaults to "main". */
  branch:      process.env.GITHUB_BRANCH ?? "main",
};

if (!config.githubConnectionArn) {
  throw new Error(
    "GITHUB_CONNECTION_ARN is required.\n" +
    "Create a connection at: https://console.aws.amazon.com/codesuite/settings/connections"
  );
}

// ── Stack ─────────────────────────────────────────────────────────────────────
const app = new cdk.App();

new CicdPipelineStack(app, config.stackName, {
  description: `${config.appName} — CI/CD pipeline`,
  env: {
    // Must be explicit (not CDK_DEFAULT_*) for self-mutating pipelines
    account: config.account,
    region:  config.region,
  },
  tags: {
    Project:   config.appName,
    ManagedBy: "cdk",
  },
  githubConnectionArn: config.githubConnectionArn,
  githubOwner:         config.githubOwner,
  githubRepo:          config.githubRepo,
  branch:              config.branch,
});

// ── Note on multiple environments ────────────────────────────────────────────
// CDK Pipelines manages multi-environment deployments differently from other
// starters — environments are defined as Stages inside lib/cicd-pipeline-stack.ts
// rather than as separate stacks here. See lib/stages/app-stage.ts.
