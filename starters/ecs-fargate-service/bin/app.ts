#!/usr/bin/env node
import "source-map-support/register";
import * as cdk from "aws-cdk-lib";
import { EcsFargateServiceStack } from "../lib/ecs-fargate-service-stack";

// ── Configuration ─────────────────────────────────────────────────────────────
// Edit the values below, or export environment variables before deploying:
//
//   APP_NAME=my-service  APP_ENV=prod  CONTAINER_IMAGE=my-ecr-uri/app  npx cdk deploy
//
const config = {
  /** Logical app name — used as a prefix for resource names. */
  appName:     process.env.APP_NAME   ?? "my-service",

  /** Deployment environment: dev | staging | prod */
  environment: process.env.APP_ENV    ?? "dev",

  /** CloudFormation stack name. Defaults to <appName>-<environment>. */
  stackName:   process.env.STACK_NAME,

  /** AWS account ID. */
  account:     process.env.CDK_ACCOUNT ?? process.env.CDK_DEFAULT_ACCOUNT,

  /** AWS region. */
  region:      process.env.CDK_REGION  ?? process.env.CDK_DEFAULT_REGION ?? "us-east-1",

  // ── Container ─────────────────────────────────────────────────────────────
  // Leave containerImage undefined on the first deploy — CDK will create the ECR
  // repo and output its URI. Build and push your image, then set these and redeploy.

  /** ECR image URI, e.g. "123456789012.dkr.ecr.us-east-1.amazonaws.com/my-app:latest"
   *  Leave undefined to use the placeholder image on first deploy. */
  containerImage: process.env.CONTAINER_IMAGE   ?? undefined,

  /** Image tag override. Only used when containerImage is set. */
  containerTag:   process.env.CONTAINER_TAG     ?? "latest",

  /** Port the container listens on (must match your Dockerfile EXPOSE). */
  containerPort:  Number(process.env.CONTAINER_PORT ?? "8080"),

  // ── Scaling ───────────────────────────────────────────────────────────────
  /** Minimum number of running tasks. */
  minTasks: Number(process.env.MIN_TASKS ?? "2"),

  /** Maximum number of tasks during scale-out. */
  maxTasks: Number(process.env.MAX_TASKS ?? "10"),

  /** Fargate CPU units (256 | 512 | 1024 | 2048 | 4096). */
  cpu:    Number(process.env.TASK_CPU    ?? "256"),

  /** Fargate memory in MiB. Must be compatible with cpu value. */
  memory: Number(process.env.TASK_MEMORY ?? "512"),
};

// ── Stack ─────────────────────────────────────────────────────────────────────
const app = new cdk.App();

new EcsFargateServiceStack(app, config.stackName ?? `${config.appName}-${config.environment}`, {
  description: `${config.appName} [${config.environment}] — ECS Fargate service`,
  env: {
    account: config.account,
    region:  config.region,
  },
  tags: {
    Project:     config.appName,
    Environment: config.environment,
    ManagedBy:   "cdk",
  },
  containerImage: config.containerImage,
  containerTag:   config.containerTag,
  containerPort:  config.containerPort,
  minTasks:       config.minTasks,
  maxTasks:       config.maxTasks,
  cpu:            config.cpu,
  memory:         config.memory,
});

// ── Multiple environments ────────────────────────────────────────────────────
// for (const environment of ["dev", "staging", "prod"] as const) {
//   new EcsFargateServiceStack(app, `${config.appName}-${environment}`, {
//     env: { account: config.account, region: config.region },
//     tags: { Project: config.appName, Environment: environment, ManagedBy: "cdk" },
//     containerImage: config.containerImage,
//     containerTag:   config.containerTag,
//     minTasks: environment === "prod" ? 2 : 1,
//     maxTasks: environment === "prod" ? 10 : 3,
//   });
// }
