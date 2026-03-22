#!/usr/bin/env node
import "source-map-support/register";
import * as cdk from "aws-cdk-lib";
import { TemporalStack } from "../lib/temporal-stack";
import { loadTemporalStackConfig } from "../lib/config";

// ── Configuration ─────────────────────────────────────────────────────────────
// All configuration is loaded from environment variables. Copy .env.example to
// .env and fill in your values, then deploy with:
//
//   dotenv -- npx cdk deploy
//
// Or export variables directly:
//
//   RECORD_NAME=temporal  HOSTED_ZONE_DOMAIN=example.com  npx cdk deploy
//
// Required variables:
//   RECORD_NAME          Subdomain for the gRPC endpoint (e.g. "temporal")
//   HOSTED_ZONE_DOMAIN   Your Route53 hosted zone (e.g. "example.com")
//
// Optional (with defaults) — see .env.example for the full list.
//
// ── Recommended two-phase deploy ─────────────────────────────────────────────
// Phase 1: Deploy infrastructure only (VPC + Aurora + NLB)
//   DEPLOY_TEMPORAL_SERVICE=false  npx cdk deploy
//
// Phase 2: Once Aurora is provisioned, enable the ECS task
//   DEPLOY_TEMPORAL_SERVICE=true   npx cdk deploy
//
const config = loadTemporalStackConfig();

const env = {
  account: process.env.CDK_ACCOUNT ?? process.env.CDK_DEFAULT_ACCOUNT,
  region:  process.env.CDK_REGION  ?? process.env.CDK_DEFAULT_REGION ?? config.region,
};

// ── Stack ─────────────────────────────────────────────────────────────────────
const app = new cdk.App();

if (config.deployMonolithStack) {
  new TemporalStack(app, config.stackName, {
    description: `Temporal Server [${config.recordName}.${config.hostedZoneDomain}]`,
    env,
    config,
    tags: {
      Project:   "temporal-server",
      ManagedBy: "cdk",
    },
  });
}

// ── Multiple environments ────────────────────────────────────────────────────
// Deploy a second environment by setting different env vars before running cdk deploy,
// or by exporting separate config objects:
//
// const prodConfig = loadTemporalStackConfig();
// new TemporalStack(app, "TemporalProd", {
//   env,
//   config: { ...prodConfig, stackName: "TemporalProd", recordName: "temporal-prod" },
// });
