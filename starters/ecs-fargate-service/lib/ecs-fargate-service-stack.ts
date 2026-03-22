import * as cdk from "aws-cdk-lib";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as ecs from "aws-cdk-lib/aws-ecs";
import * as ecsPatterns from "aws-cdk-lib/aws-ecs-patterns";
import * as logs from "aws-cdk-lib/aws-logs";
import * as ecr from "aws-cdk-lib/aws-ecr";
import * as secretsmanager from "aws-cdk-lib/aws-secretsmanager";
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch";
import { Construct } from "constructs";

export interface EcsFargateServiceStackProps extends cdk.StackProps {
  /** ECR image URI. If undefined a placeholder nginx image is used until you push your own. */
  containerImage?: string;
  /** Image tag. Defaults to "latest". */
  containerTag?: string;
  /** Port the container listens on. Defaults to 8080. */
  containerPort?: number;
  /** Minimum running task count. Defaults to 2. */
  minTasks?: number;
  /** Maximum task count for scale-out. Defaults to 10. */
  maxTasks?: number;
  /** Fargate CPU units (256 | 512 | 1024 | 2048 | 4096). Defaults to 256. */
  cpu?: number;
  /** Fargate memory MiB. Defaults to 512. */
  memory?: number;
}

export class EcsFargateServiceStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: EcsFargateServiceStackProps = {}) {
    super(scope, id, props);

    // ── VPC ───────────────────────────────────────────────────────────────────
    const vpc = new ec2.Vpc(this, "Vpc", {
      maxAzs: 2,
      natGateways: 1,
      subnetConfiguration: [
        { cidrMask: 24, name: "Public", subnetType: ec2.SubnetType.PUBLIC },
        { cidrMask: 24, name: "Private", subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS },
      ],
    });

    const {
      containerImage,
      containerTag = "latest",
      containerPort = 8080,
      minTasks = 2,
      maxTasks = 10,
      cpu = 256,
      memory = 512,
    } = props;

    // ── ECR repository ────────────────────────────────────────────────────────
    const repo = new ecr.Repository(this, "Repo", {
      repositoryName: `${this.stackName.toLowerCase()}-app`,
      lifecycleRules: [
        { maxImageCount: 10, rulePriority: 1, description: "Keep last 10 images" },
      ],
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    // Resolve container image:
    //  - If containerImage prop is provided, use it directly
    //  - Otherwise fall back to the ECR repo (push your image before first deploy)
    const image = containerImage
      ? ecs.ContainerImage.fromRegistry(`${containerImage}:${containerTag}`)
      : ecs.ContainerImage.fromEcrRepository(repo, containerTag);

    // ── App secrets ───────────────────────────────────────────────────────────
    const appSecret = new secretsmanager.Secret(this, "AppSecret", {
      secretName: `${this.stackName}/app-config`,
      description: "Application secrets injected into ECS task",
      generateSecretString: {
        secretStringTemplate: JSON.stringify({ placeholder: "replace-me" }),
        generateStringKey: "appKey",
      },
    });

    // ── ECS Fargate + ALB ─────────────────────────────────────────────────────
    const fargateService = new ecsPatterns.ApplicationLoadBalancedFargateService(
      this,
      "Service",
      {
        vpc,
        serviceName: `${this.stackName}-service`,
        taskImageOptions: {
          image,
          containerPort,
          logDriver: ecs.LogDrivers.awsLogs({
            streamPrefix: id,
            logRetention: logs.RetentionDays.ONE_WEEK,
          }),
          environment: {
            NODE_ENV: "production",
            PORT: "8080",
          },
          secrets: {
            APP_SECRET: ecs.Secret.fromSecretsManager(appSecret, "appKey"),
          },
          enableLogging: true,
        },
        cpu,
        memoryLimitMiB: memory,
        desiredCount: minTasks,
        publicLoadBalancer: true,
        runtimePlatform: {
          cpuArchitecture: ecs.CpuArchitecture.ARM64,
          operatingSystemFamily: ecs.OperatingSystemFamily.LINUX,
        },
        healthCheck: {
          command: ["CMD-SHELL", "wget -q -O /dev/null http://localhost:8080/health || exit 1"],
          interval: cdk.Duration.seconds(30),
          timeout: cdk.Duration.seconds(5),
          retries: 3,
          startPeriod: cdk.Duration.seconds(60),
        },
      }
    );

    // ── Auto-scaling ──────────────────────────────────────────────────────────
    const scaling = fargateService.service.autoScaleTaskCount({
      minCapacity: minTasks,
      maxCapacity: maxTasks,
    });

    scaling.scaleOnCpuUtilization("CpuScaling", {
      targetUtilizationPercent: 70,
      scaleInCooldown: cdk.Duration.seconds(60),
      scaleOutCooldown: cdk.Duration.seconds(30),
    });

    scaling.scaleOnRequestCount("RequestScaling", {
      requestsPerTarget: 1000,
      targetGroup: fargateService.targetGroup,
      scaleInCooldown: cdk.Duration.seconds(60),
      scaleOutCooldown: cdk.Duration.seconds(30),
    });

    // ── ALB access logging (optional — requires S3 bucket) ────────────────────
    // fargateService.loadBalancer.logAccessLogs(logBucket);

    // ── CloudWatch alarms ─────────────────────────────────────────────────────
    new cloudwatch.Alarm(this, "HighCpuAlarm", {
      metric: fargateService.service.metricCpuUtilization({
        period: cdk.Duration.minutes(5),
      }),
      threshold: 80,
      evaluationPeriods: 2,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });

    new cloudwatch.Alarm(this, "UnhealthyHostAlarm", {
      metric: fargateService.targetGroup.metricUnhealthyHostCount({
        period: cdk.Duration.minutes(1),
      }),
      threshold: 1,
      evaluationPeriods: 2,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });

    // ── Outputs ───────────────────────────────────────────────────────────────
    new cdk.CfnOutput(this, "ServiceUrl", {
      value: `http://${fargateService.loadBalancer.loadBalancerDnsName}`,
      description: "ALB endpoint",
    });

    new cdk.CfnOutput(this, "EcrRepoUri", {
      value: repo.repositoryUri,
      description: "Push your Docker image here",
    });

    new cdk.CfnOutput(this, "ClusterName", {
      value: fargateService.cluster.clusterName,
    });
  }
}
