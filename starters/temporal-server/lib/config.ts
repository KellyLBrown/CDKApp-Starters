export interface TemporalStackConfig {
  /** CDK stack name for the monolith stack */
  stackName: string;
  /** CDK stack name for the split-services stack */
  splitStackName: string;
  /** AWS region */
  region: string;
  /** Route53 hosted zone domain, e.g. "example.com" */
  hostedZoneDomain: string;
  /** Route53 record name for the monolith stack, e.g. "temporal" → temporal.example.com */
  recordName: string;
  /** Route53 record name for the split-services stack */
  splitRecordName: string;
  /** Deploy the monolith (all-in-one) stack */
  deployMonolithStack: boolean;
  /** Deploy the split-services (frontend/history/matching/worker) stack */
  deploySplitStack: boolean;
  /** Create the ECS Fargate tasks. Set false to deploy infra only (VPC, DB, NLB) first */
  deployTemporalService: boolean;
  /** Temporal Docker image, e.g. "temporalio/auto-setup" */
  temporalImage: string;
  /** Temporal image tag */
  temporalImageTag: string;
  /** Fargate CPU units for the main service */
  temporalCpu: number;
  /** Fargate memory MiB for the main service */
  temporalMemoryMiB: number;
  /** Desired ECS task count */
  temporalDesiredCount: number;
  /** Enable ECS auto-scaling on the split-services stack */
  splitServiceAutoscalingEnabled: boolean;
  splitServiceAutoscalingMinCapacity: number;
  splitServiceAutoscalingMaxCapacity: number;
  splitServiceAutoscalingTargetCpuUtilization: number;
  /** Aurora database name */
  dbName: string;
  /** Aurora master username */
  dbUsername: string;
  /** Aurora Serverless v2 minimum ACU */
  dbMinAcu: number;
  /** Aurora Serverless v2 maximum ACU */
  dbMaxAcu: number;
  /** Aurora automated backup retention days */
  dbBackupRetentionDays: number;
  /** Enable Aurora deletion protection */
  dbDeletionProtection: boolean;
  /** Deploy the Temporal Web UI */
  enableUi: boolean;
  /** Temporal UI Docker image */
  uiImage: string;
  /** Temporal UI image tag */
  uiImageTag: string;
}

export function loadTemporalStackConfig(): TemporalStackConfig {
  const required = (key: string): string => {
    const value = process.env[key];
    if (!value) throw new Error(`Required environment variable ${key} is not set`);
    return value;
  };

  const optional = (key: string, fallback: string): string =>
    process.env[key] ?? fallback;

  const bool = (key: string, fallback: boolean): boolean => {
    const v = process.env[key];
    if (v === undefined) return fallback;
    return v.toLowerCase() === "true";
  };

  const num = (key: string, fallback: number): number => {
    const v = process.env[key];
    return v ? Number(v) : fallback;
  };

  const recordName = required("RECORD_NAME");

  return {
    stackName: optional("STACK_NAME", "TemporalStack"),
    splitStackName: optional("SPLIT_STACK_NAME", "TemporalSplitServicesStack"),
    region: optional("AWS_REGION", "us-east-1"),
    hostedZoneDomain: required("HOSTED_ZONE_DOMAIN"),
    recordName,
    splitRecordName: optional("SPLIT_RECORD_NAME", `${recordName}-split`),
    deployMonolithStack: bool("DEPLOY_MONOLITH_STACK", true),
    deploySplitStack: bool("DEPLOY_SPLIT_STACK", false),
    deployTemporalService: bool("DEPLOY_TEMPORAL_SERVICE", false),
    temporalImage: optional("TEMPORAL_IMAGE", "temporalio/auto-setup"),
    temporalImageTag: optional("TEMPORAL_IMAGE_TAG", "latest"),
    temporalCpu: num("TEMPORAL_CPU", 1024),
    temporalMemoryMiB: num("TEMPORAL_MEMORY_MIB", 2048),
    temporalDesiredCount: num("TEMPORAL_DESIRED_COUNT", 1),
    splitServiceAutoscalingEnabled: bool("SPLIT_SERVICE_AUTOSCALING_ENABLED", false),
    splitServiceAutoscalingMinCapacity: num("SPLIT_SERVICE_AUTOSCALING_MIN_CAPACITY", 1),
    splitServiceAutoscalingMaxCapacity: num("SPLIT_SERVICE_AUTOSCALING_MAX_CAPACITY", 2),
    splitServiceAutoscalingTargetCpuUtilization: num("SPLIT_SERVICE_AUTOSCALING_TARGET_CPU_UTILIZATION", 60),
    dbName: optional("DB_NAME", "temporal"),
    dbUsername: optional("DB_USERNAME", "temporal"),
    dbMinAcu: num("DB_MIN_ACU", 0.5),
    dbMaxAcu: num("DB_MAX_ACU", 1),
    dbBackupRetentionDays: num("DB_BACKUP_RETENTION_DAYS", 1),
    dbDeletionProtection: bool("DB_DELETION_PROTECTION", false),
    enableUi: bool("ENABLE_UI", false),
    uiImage: optional("UI_IMAGE", "temporalio/ui"),
    uiImageTag: optional("UI_IMAGE_TAG", "latest"),
  };
}
