import * as cdk from "aws-cdk-lib";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as ecs from "aws-cdk-lib/aws-ecs";
import * as elbv2 from "aws-cdk-lib/aws-elasticloadbalancingv2";
import * as route53 from "aws-cdk-lib/aws-route53";
import * as route53Targets from "aws-cdk-lib/aws-route53-targets";
import * as logs from "aws-cdk-lib/aws-logs";
import * as rds from "aws-cdk-lib/aws-rds";
import * as secretsmanager from "aws-cdk-lib/aws-secretsmanager";
import { Construct } from "constructs";
import type { TemporalStackConfig } from "./config";

const TEMPORAL_GRPC_PORT = 7233;
const TEMPORAL_UI_PORT = 8080;
const POSTGRES_PORT = 5432;

export interface TemporalStackProps extends cdk.StackProps {
  config: TemporalStackConfig;
}

/**
 * Deploys Temporal Server as a single all-in-one (auto-setup) container.
 * Architecture:
 *   Internet → NLB :7233 → ECS Fargate (temporalio/auto-setup) → Aurora PostgreSQL
 *   Route53 A record → NLB
 */
export class TemporalStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: TemporalStackProps) {
    super(scope, id, props);

    const { config } = props;

    // ── VPC: 3 subnet tiers (public / app / data) ─────────────────────────────
    const vpc = new ec2.Vpc(this, "Vpc", {
      maxAzs: 2,
      natGateways: 1,
      subnetConfiguration: [
        { cidrMask: 24, name: "Public", subnetType: ec2.SubnetType.PUBLIC },
        { cidrMask: 24, name: "App", subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS },
        { cidrMask: 28, name: "Data", subnetType: ec2.SubnetType.PRIVATE_ISOLATED },
      ],
    });

    // ── Security Groups ───────────────────────────────────────────────────────
    const nlbSg = new ec2.SecurityGroup(this, "NlbSg", {
      vpc,
      description: "NLB security group — allow gRPC from internet",
      allowAllOutbound: true,
    });
    nlbSg.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(TEMPORAL_GRPC_PORT), "Temporal gRPC");
    if (config.enableUi) {
      nlbSg.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(TEMPORAL_UI_PORT), "Temporal Web UI");
    }

    const appSg = new ec2.SecurityGroup(this, "AppSg", {
      vpc,
      description: "ECS Fargate task security group",
      allowAllOutbound: true,
    });
    appSg.addIngressRule(nlbSg, ec2.Port.tcp(TEMPORAL_GRPC_PORT), "gRPC from NLB");
    if (config.enableUi) {
      appSg.addIngressRule(nlbSg, ec2.Port.tcp(TEMPORAL_UI_PORT), "UI from NLB");
    }

    const dataSg = new ec2.SecurityGroup(this, "DataSg", {
      vpc,
      description: "Aurora security group",
      allowAllOutbound: false,
    });
    dataSg.addIngressRule(appSg, ec2.Port.tcp(POSTGRES_PORT), "Postgres from app tier");

    // ── Aurora PostgreSQL Serverless v2 ───────────────────────────────────────
    const dbSecret = new secretsmanager.Secret(this, "DbSecret", {
      secretName: `${id}/db-credentials`,
      generateSecretString: {
        secretStringTemplate: JSON.stringify({ username: config.dbUsername }),
        generateStringKey: "password",
        excludePunctuation: true,
      },
    });

    const dbCluster = new rds.DatabaseCluster(this, "AuroraCluster", {
      engine: rds.DatabaseClusterEngine.auroraPostgres({
        version: rds.AuroraPostgresEngineVersion.VER_15_10,
      }),
      serverlessV2MinCapacity: config.dbMinAcu,
      serverlessV2MaxCapacity: config.dbMaxAcu,
      writer: rds.ClusterInstance.serverlessV2("Writer"),
      vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_ISOLATED },
      securityGroups: [dataSg],
      credentials: rds.Credentials.fromSecret(dbSecret),
      defaultDatabaseName: config.dbName,
      removalPolicy: cdk.RemovalPolicy.SNAPSHOT,
      storageEncrypted: true,
      backup: { retention: cdk.Duration.days(config.dbBackupRetentionDays) },
      deletionProtection: config.dbDeletionProtection,
    });

    // ── ECS Cluster ───────────────────────────────────────────────────────────
    const cluster = new ecs.Cluster(this, "Cluster", {
      vpc,
      clusterName: `${id}-cluster`,
      containerInsights: true,
    });

    // ── Network Load Balancer ─────────────────────────────────────────────────
    const nlb = new elbv2.NetworkLoadBalancer(this, "Nlb", {
      vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      internetFacing: true,
      crossZoneEnabled: true,
      securityGroups: [nlbSg],
    });

    const grpcListener = nlb.addListener("GrpcListener", {
      port: TEMPORAL_GRPC_PORT,
      protocol: elbv2.Protocol.TCP,
    });

    // ── Route53 ───────────────────────────────────────────────────────────────
    const zone = route53.HostedZone.fromLookup(this, "Zone", {
      domainName: config.hostedZoneDomain,
    });

    new route53.ARecord(this, "DnsRecord", {
      zone,
      recordName: config.recordName,
      target: route53.RecordTarget.fromAlias(
        new route53Targets.LoadBalancerTarget(nlb)
      ),
    });

    const fqdn = `${config.recordName}.${config.hostedZoneDomain}`;

    // ── Temporal ECS Task (conditional) ──────────────────────────────────────
    if (config.deployTemporalService) {
      const logGroup = new logs.LogGroup(this, "TemporalLogs", {
        logGroupName: `/ecs/${id}/temporal`,
        retention: logs.RetentionDays.ONE_WEEK,
        removalPolicy: cdk.RemovalPolicy.DESTROY,
      });

      const taskDef = new ecs.FargateTaskDefinition(this, "TaskDef", {
        cpu: config.temporalCpu,
        memoryLimitMiB: config.temporalMemoryMiB,
        runtimePlatform: {
          cpuArchitecture: ecs.CpuArchitecture.ARM64,
          operatingSystemFamily: ecs.OperatingSystemFamily.LINUX,
        },
      });

      dbSecret.grantRead(taskDef.taskRole);

      const temporalContainer = taskDef.addContainer("Temporal", {
        image: ecs.ContainerImage.fromRegistry(
          `${config.temporalImage}:${config.temporalImageTag}`
        ),
        logging: ecs.LogDrivers.awsLogs({
          streamPrefix: "temporal",
          logGroup,
        }),
        portMappings: [{ containerPort: TEMPORAL_GRPC_PORT }],
        environment: {
          BIND_ON_IP: "0.0.0.0",
          TEMPORAL_CLI_ADDRESS: `127.0.0.1:${TEMPORAL_GRPC_PORT}`,
          TEMPORAL_ADDRESS: `127.0.0.1:${TEMPORAL_GRPC_PORT}`,
          DB: "postgres12",
          DB_PORT: String(POSTGRES_PORT),
          DBNAME: config.dbName,
          POSTGRES_USER: config.dbUsername,
          POSTGRES_SEEDS: dbCluster.clusterEndpoint.hostname,
          POSTGRES_DB: config.dbName,
          DYNAMIC_CONFIG_FILE_PATH:
            "/etc/temporal/config/dynamicconfig/docker.yaml",
        },
        secrets: {
          POSTGRES_PWD: ecs.Secret.fromSecretsManager(dbSecret, "password"),
        },
        healthCheck: {
          command: [
            "CMD-SHELL",
            `temporal --address 127.0.0.1:${TEMPORAL_GRPC_PORT} operator cluster health 2>/dev/null || exit 1`,
          ],
          interval: cdk.Duration.seconds(30),
          timeout: cdk.Duration.seconds(10),
          retries: 5,
          startPeriod: cdk.Duration.minutes(2),
        },
      });

      // Optional: Temporal Web UI sidecar
      if (config.enableUi) {
        taskDef.addContainer("TemporalUi", {
          image: ecs.ContainerImage.fromRegistry(
            `${config.uiImage}:${config.uiImageTag}`
          ),
          logging: ecs.LogDrivers.awsLogs({
            streamPrefix: "temporal-ui",
            logGroup,
          }),
          portMappings: [{ containerPort: TEMPORAL_UI_PORT }],
          environment: {
            TEMPORAL_ADDRESS: `127.0.0.1:${TEMPORAL_GRPC_PORT}`,
            TEMPORAL_CORS_ORIGINS: `http://localhost:${TEMPORAL_UI_PORT}`,
          },
          essential: false,
        });
      }

      const service = new ecs.FargateService(this, "TemporalService", {
        cluster,
        taskDefinition: taskDef,
        serviceName: `${id}-temporal`,
        desiredCount: config.temporalDesiredCount,
        vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS },
        securityGroups: [appSg],
        assignPublicIp: false,
        enableExecuteCommand: true, // ecs execute-command for debugging
      });

      grpcListener.addTargets("TemporalTarget", {
        port: TEMPORAL_GRPC_PORT,
        protocol: elbv2.Protocol.TCP,
        targets: [service],
        healthCheck: {
          port: String(TEMPORAL_GRPC_PORT),
          protocol: elbv2.Protocol.TCP,
          healthyThresholdCount: 2,
          unhealthyThresholdCount: 3,
          interval: cdk.Duration.seconds(30),
        },
      });

      if (config.enableUi) {
        const uiListener = nlb.addListener("UiListener", {
          port: TEMPORAL_UI_PORT,
          protocol: elbv2.Protocol.TCP,
        });
        uiListener.addTargets("UiTarget", {
          port: TEMPORAL_UI_PORT,
          protocol: elbv2.Protocol.TCP,
          targets: [service],
        });
      }

      new cdk.CfnOutput(this, "TemporalServiceName", {
        value: service.serviceName,
      });
    }

    // ── Outputs ───────────────────────────────────────────────────────────────
    new cdk.CfnOutput(this, "TemporalGrpcEndpoint", {
      value: `${fqdn}:${TEMPORAL_GRPC_PORT}`,
      description: "Temporal gRPC endpoint — use as TEMPORAL_ADDRESS",
    });

    new cdk.CfnOutput(this, "TemporalNlbDnsName", {
      value: nlb.loadBalancerDnsName,
      description: "NLB DNS (use Route53 FQDN above in production)",
    });

    new cdk.CfnOutput(this, "AuroraEndpoint", {
      value: dbCluster.clusterEndpoint.hostname,
    });

    new cdk.CfnOutput(this, "AuroraSecretArn", {
      value: dbSecret.secretArn,
      description: "Secrets Manager ARN for DB credentials",
    });
  }
}
