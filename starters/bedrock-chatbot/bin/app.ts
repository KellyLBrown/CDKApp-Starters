#!/usr/bin/env node
import "source-map-support/register";
import * as cdk from "aws-cdk-lib";
import { BedrockChatbotStack } from "../lib/bedrock-chatbot-stack";

// ── Configuration ─────────────────────────────────────────────────────────────
// Edit the values below, or export environment variables before deploying:
//
//   APP_NAME=my-chatbot  APP_ENV=prod  MODEL_ID=anthropic.claude-3-5-sonnet-20241022-v2:0  npx cdk deploy
//
// IMPORTANT: Before first deploy, enable model access in the Bedrock console:
//   https://console.aws.amazon.com/bedrock/home#/modelaccess
//
const config = {
  /** Logical app name — used as a prefix for resource names. */
  appName:     process.env.APP_NAME   ?? "my-chatbot",

  /** Deployment environment: dev | staging | prod */
  environment: process.env.APP_ENV    ?? "dev",

  /** CloudFormation stack name. Defaults to <appName>-<environment>. */
  stackName:   process.env.STACK_NAME,

  /** AWS account ID. */
  account:     process.env.CDK_ACCOUNT ?? process.env.CDK_DEFAULT_ACCOUNT,

  /** AWS region. Bedrock model availability varies by region — check before deploying. */
  region:      process.env.CDK_REGION  ?? process.env.CDK_DEFAULT_REGION ?? "us-east-1",

  // ── Bedrock model ─────────────────────────────────────────────────────────
  // Common model IDs:
  //   anthropic.claude-3-5-sonnet-20241022-v2:0   (default — best quality)
  //   anthropic.claude-3-haiku-20240307-v1:0       (fastest + cheapest)
  //   amazon.titan-text-express-v1                 (Amazon native)
  //   meta.llama3-8b-instruct-v1:0                 (open-weight)
  //
  // Full list: https://docs.aws.amazon.com/bedrock/latest/userguide/model-ids.html
  modelId: process.env.MODEL_ID ?? "anthropic.claude-3-5-sonnet-20241022-v2:0",

  // ── System prompt ─────────────────────────────────────────────────────────
  systemPrompt: process.env.SYSTEM_PROMPT
    ?? "You are a helpful assistant. Be concise and accurate. If unsure, say so.",

  /** Max conversation turns retained in DynamoDB per session. */
  maxHistoryTurns: Number(process.env.MAX_HISTORY_TURNS ?? "20"),

  /** How many days to keep conversation history (DynamoDB TTL). */
  historyRetentionDays: Number(process.env.HISTORY_RETENTION_DAYS ?? "7"),
};

// ── Stack ─────────────────────────────────────────────────────────────────────
const app = new cdk.App();

new BedrockChatbotStack(app, config.stackName ?? `${config.appName}-${config.environment}`, {
  description: `${config.appName} [${config.environment}] — Bedrock chatbot`,
  env: {
    account: config.account,
    region:  config.region,
  },
  tags: {
    Project:     config.appName,
    Environment: config.environment,
    ManagedBy:   "cdk",
  },
  modelId:              config.modelId,
  systemPrompt:         config.systemPrompt,
  maxHistoryTurns:      config.maxHistoryTurns,
  historyRetentionDays: config.historyRetentionDays,
});

// ── Multiple environments ────────────────────────────────────────────────────
// for (const environment of ["dev", "staging", "prod"] as const) {
//   new BedrockChatbotStack(app, `${config.appName}-${environment}`, {
//     env: { account: config.account, region: config.region },
//     tags: { Project: config.appName, Environment: environment, ManagedBy: "cdk" },
//     modelId: environment === "prod"
//       ? "anthropic.claude-3-5-sonnet-20241022-v2:0"   // best quality for prod
//       : "anthropic.claude-3-haiku-20240307-v1:0",     // cheap for dev
//     systemPrompt: config.systemPrompt,
//   });
// }
