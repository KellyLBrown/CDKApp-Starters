import * as cdk from "aws-cdk-lib";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as glue from "aws-cdk-lib/aws-glue";
import * as athena from "aws-cdk-lib/aws-athena";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import * as kinesis from "aws-cdk-lib/aws-kinesis";
import * as kinesisfirehose from "aws-cdk-lib/aws-kinesisfirehose";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { Construct } from "constructs";
import * as path from "path";

export class DataLakeStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // ── Storage zones (raw → processed → curated) ─────────────────────────────
    const makeBucket = (zone: string) =>
      new s3.Bucket(this, `${zone}Bucket`, {
        bucketName: `${cdk.Aws.ACCOUNT_ID}-${id.toLowerCase()}-${zone}`,
        blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
        encryption: s3.BucketEncryption.S3_MANAGED,
        enforceSSL: true,
        versioned: zone === "curated",
        lifecycleRules: [
          {
            id: `${zone}-transition`,
            transitions: [
              {
                storageClass: s3.StorageClass.INFREQUENT_ACCESS,
                transitionAfter: cdk.Duration.days(30),
              },
              {
                storageClass: s3.StorageClass.GLACIER,
                transitionAfter: cdk.Duration.days(90),
              },
            ],
          },
        ],
        removalPolicy: cdk.RemovalPolicy.RETAIN,
      });

    const rawBucket = makeBucket("raw");
    const processedBucket = makeBucket("processed");
    const curatedBucket = makeBucket("curated");

    // Athena query results bucket
    const athenaResultsBucket = new s3.Bucket(this, "AthenaResultsBucket", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      lifecycleRules: [{ expiration: cdk.Duration.days(30) }],
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    // ── Glue Data Catalog ─────────────────────────────────────────────────────
    const database = new glue.CfnDatabase(this, "GlueDatabase", {
      catalogId: this.account,
      databaseInput: {
        name: `${id.toLowerCase().replace(/-/g, "_")}_db`,
        description: "Data lake catalog",
      },
    });

    // Glue crawler role
    const crawlerRole = new iam.Role(this, "CrawlerRole", {
      assumedBy: new iam.ServicePrincipal("glue.amazonaws.com"),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName("service-role/AWSGlueServiceRole"),
      ],
    });

    rawBucket.grantRead(crawlerRole);
    processedBucket.grantRead(crawlerRole);

    // Crawler for raw zone
    new glue.CfnCrawler(this, "RawCrawler", {
      name: `${id}-raw-crawler`,
      role: crawlerRole.roleArn,
      databaseName: database.ref,
      targets: {
        s3Targets: [{ path: `s3://${rawBucket.bucketName}/` }],
      },
      schedule: { scheduleExpression: "cron(0 2 * * ? *)" }, // daily at 02:00 UTC
      schemaChangePolicy: {
        updateBehavior: "UPDATE_IN_DATABASE",
        deleteBehavior: "LOG",
      },
    });

    // ── Athena WorkGroup ──────────────────────────────────────────────────────
    new athena.CfnWorkGroup(this, "WorkGroup", {
      name: `${id}-workgroup`,
      workGroupConfiguration: {
        resultConfiguration: {
          outputLocation: `s3://${athenaResultsBucket.bucketName}/`,
          encryptionConfiguration: {
            encryptionOption: "SSE_S3",
          },
        },
        enforceWorkGroupConfiguration: true,
        publishCloudWatchMetricsEnabled: true,
        bytesScannedCutoffPerQuery: 1_000_000_000, // 1 GB guard rail
      },
      recursiveDeleteOption: true,
    });

    // ── Kinesis Data Stream (optional ingestion) ───────────────────────────────
    const ingestStream = new kinesis.Stream(this, "IngestStream", {
      streamName: `${id}-ingest`,
      shardCount: 1,
      retention: cdk.Duration.hours(24),
      encryption: kinesis.StreamEncryption.MANAGED,
    });

    // ── Kinesis Firehose → S3 raw zone ────────────────────────────────────────
    const firehoseRole = new iam.Role(this, "FirehoseRole", {
      assumedBy: new iam.ServicePrincipal("firehose.amazonaws.com"),
    });

    rawBucket.grantReadWrite(firehoseRole);
    ingestStream.grantRead(firehoseRole);

    new kinesisfirehose.CfnDeliveryStream(this, "Firehose", {
      deliveryStreamName: `${id}-firehose`,
      deliveryStreamType: "KinesisStreamAsSource",
      kinesisStreamSourceConfiguration: {
        kinesisStreamArn: ingestStream.streamArn,
        roleArn: firehoseRole.roleArn,
      },
      extendedS3DestinationConfiguration: {
        bucketArn: rawBucket.bucketArn,
        roleArn: firehoseRole.roleArn,
        prefix: "events/year=!{timestamp:yyyy}/month=!{timestamp:MM}/day=!{timestamp:dd}/",
        errorOutputPrefix: "errors/!{firehose:error-output-type}/year=!{timestamp:yyyy}/",
        bufferingHints: { intervalInSeconds: 60, sizeInMBs: 64 },
        compressionFormat: "GZIP",
      },
    });

    // ── ETL Lambda (raw → processed) ──────────────────────────────────────────
    const etlFn = new NodejsFunction(this, "EtlFn", {
      runtime: lambda.Runtime.NODEJS_22_X,
      entry: path.join(__dirname, "../src/etl.ts"),
      handler: "handler",
      timeout: cdk.Duration.minutes(15),
      memorySize: 1024,
      logRetention: logs.RetentionDays.ONE_WEEK,
      environment: {
        NODE_OPTIONS: "--enable-source-maps",
        RAW_BUCKET: rawBucket.bucketName,
        PROCESSED_BUCKET: processedBucket.bucketName,
        GLUE_DATABASE: database.ref,
      },
      bundling: { minify: true, sourceMap: true, target: "es2020" },
    });

    rawBucket.grantRead(etlFn);
    processedBucket.grantReadWrite(etlFn);

    // ── Outputs ───────────────────────────────────────────────────────────────
    new cdk.CfnOutput(this, "RawBucket", { value: rawBucket.bucketName });
    new cdk.CfnOutput(this, "ProcessedBucket", { value: processedBucket.bucketName });
    new cdk.CfnOutput(this, "CuratedBucket", { value: curatedBucket.bucketName });
    new cdk.CfnOutput(this, "IngestStreamName", { value: ingestStream.streamName });
    new cdk.CfnOutput(this, "GlueDatabaseName", { value: database.ref });
    new cdk.CfnOutput(this, "AthenaResultsBucket", { value: athenaResultsBucket.bucketName });
  }
}
