import * as cdk from "aws-cdk-lib";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import * as sqs from "aws-cdk-lib/aws-sqs";
import * as sns from "aws-cdk-lib/aws-sns";
import * as snsSubscriptions from "aws-cdk-lib/aws-sns-subscriptions";
import * as lambdaEventSources from "aws-cdk-lib/aws-lambda-event-sources";
import * as events from "aws-cdk-lib/aws-events";
import * as eventTargets from "aws-cdk-lib/aws-events-targets";
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch";
import * as cloudwatchActions from "aws-cdk-lib/aws-cloudwatch-actions";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { Construct } from "constructs";
import * as path from "path";

export class EventDrivenPipelineStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // ── Event store (audit log of all processed events) ───────────────────────
    const eventStore = new dynamodb.Table(this, "EventStore", {
      tableName: `${id}-events`,
      partitionKey: { name: "eventId", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "timestamp", type: dynamodb.AttributeType.NUMBER },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: "expiresAt",
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // ── SNS fan-out topic ─────────────────────────────────────────────────────
    const eventTopic = new sns.Topic(this, "EventTopic", {
      topicName: `${id}-events`,
      displayName: `${id} domain events`,
    });

    // ── SQS queues (one per consumer) ─────────────────────────────────────────
    const makeQueue = (name: string) => {
      const dlq = new sqs.Queue(this, `${name}Dlq`, {
        queueName: `${id}-${name}-dlq`,
        retentionPeriod: cdk.Duration.days(14),
        encryption: sqs.QueueEncryption.SQS_MANAGED,
      });

      const queue = new sqs.Queue(this, `${name}Queue`, {
        queueName: `${id}-${name}`,
        visibilityTimeout: cdk.Duration.seconds(30),
        encryption: sqs.QueueEncryption.SQS_MANAGED,
        deadLetterQueue: { queue: dlq, maxReceiveCount: 3 },
      });

      // Subscribe queue to the fan-out topic
      eventTopic.addSubscription(
        new snsSubscriptions.SqsSubscription(queue, {
          rawMessageDelivery: true,
        })
      );

      return { queue, dlq };
    };

    const { queue: notifyQueue, dlq: notifyDlq } = makeQueue("notify");
    const { queue: analyticsQueue, dlq: analyticsDlq } = makeQueue("analytics");
    const { queue: auditQueue, dlq: auditDlq } = makeQueue("audit");

    // ── Lambda consumers ──────────────────────────────────────────────────────
    const lambdaDefaults = {
      runtime: lambda.Runtime.NODEJS_22_X,
      timeout: cdk.Duration.seconds(29),
      memorySize: 256,
      logRetention: logs.RetentionDays.ONE_WEEK,
      environment: {
        NODE_OPTIONS: "--enable-source-maps",
        EVENT_STORE_TABLE: eventStore.tableName,
      },
      bundling: { minify: true, sourceMap: true, target: "es2020" },
    };

    const notifyFn = new NodejsFunction(this, "NotifyFn", {
      ...lambdaDefaults,
      entry: path.join(__dirname, "../src/handlers/notify.ts"),
      handler: "handler",
    });

    const analyticsFn = new NodejsFunction(this, "AnalyticsFn", {
      ...lambdaDefaults,
      entry: path.join(__dirname, "../src/handlers/analytics.ts"),
      handler: "handler",
    });

    const auditFn = new NodejsFunction(this, "AuditFn", {
      ...lambdaDefaults,
      entry: path.join(__dirname, "../src/handlers/audit.ts"),
      handler: "handler",
    });

    eventStore.grantReadWriteData(notifyFn);
    eventStore.grantReadWriteData(analyticsFn);
    eventStore.grantWriteData(auditFn);

    // Wire SQS → Lambda
    notifyFn.addEventSource(
      new lambdaEventSources.SqsEventSource(notifyQueue, { batchSize: 10, reportBatchItemFailures: true })
    );
    analyticsFn.addEventSource(
      new lambdaEventSources.SqsEventSource(analyticsQueue, { batchSize: 10, reportBatchItemFailures: true })
    );
    auditFn.addEventSource(
      new lambdaEventSources.SqsEventSource(auditQueue, { batchSize: 10, reportBatchItemFailures: true })
    );

    // ── EventBridge custom bus (optional — for cross-service events) ──────────
    const eventBus = new events.EventBus(this, "DomainBus", {
      eventBusName: `${id}-domain`,
    });

    new events.Rule(this, "OrderCreatedRule", {
      eventBus,
      ruleName: `${id}-order-created`,
      description: "Route order.created events to the SNS topic",
      eventPattern: {
        source: [`${id}`],
        detailType: ["order.created"],
      },
    }).addTarget(new eventTargets.SnsTopic(eventTopic));

    // ── Dead-letter queue alarms ──────────────────────────────────────────────
    const alarmTopic = new sns.Topic(this, "AlarmTopic", {
      topicName: `${id}-dlq-alarms`,
    });

    for (const [name, dlq] of [
      ["Notify", notifyDlq],
      ["Analytics", analyticsDlq],
      ["Audit", auditDlq],
    ] as const) {
      new cloudwatch.Alarm(this, `${name}DlqAlarm`, {
        metric: dlq.metricApproximateNumberOfMessagesVisible({
          period: cdk.Duration.minutes(5),
        }),
        threshold: 1,
        evaluationPeriods: 1,
        alarmDescription: `Messages in ${name} DLQ`,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      }).addAlarmAction(new cloudwatchActions.SnsAction(alarmTopic));
    }

    // ── Outputs ───────────────────────────────────────────────────────────────
    new cdk.CfnOutput(this, "TopicArn", {
      value: eventTopic.topicArn,
      description: "Publish events here to fan out to all consumers",
    });

    new cdk.CfnOutput(this, "EventBusName", {
      value: eventBus.eventBusName,
      description: "EventBridge custom bus for cross-service routing",
    });
  }
}
