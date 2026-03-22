import * as cdk from "aws-cdk-lib";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import * as events from "aws-cdk-lib/aws-events";
import * as eventTargets from "aws-cdk-lib/aws-events-targets";
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch";
import * as cloudwatchActions from "aws-cdk-lib/aws-cloudwatch-actions";
import * as sns from "aws-cdk-lib/aws-sns";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { Construct } from "constructs";
import * as path from "path";

export class ScheduledLambdaStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // ── State table (optional — tracks last-run metadata) ─────────────────────
    const stateTable = new dynamodb.Table(this, "StateTable", {
      tableName: `${id}-state`,
      partitionKey: { name: "jobName", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: "expiresAt",
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // ── Lambda function ───────────────────────────────────────────────────────
    const jobFn = new NodejsFunction(this, "JobFunction", {
      runtime: lambda.Runtime.NODEJS_22_X,
      entry: path.join(__dirname, "../src/job.ts"),
      handler: "handler",
      timeout: cdk.Duration.minutes(5),
      memorySize: 512,
      logRetention: logs.RetentionDays.ONE_WEEK,
      tracing: lambda.Tracing.ACTIVE,
      environment: {
        NODE_OPTIONS: "--enable-source-maps",
        STATE_TABLE: stateTable.tableName,
        JOB_NAME: id,
      },
      bundling: {
        minify: true,
        sourceMap: true,
        target: "es2020",
      },
    });

    stateTable.grantReadWriteData(jobFn);

    // ── EventBridge rules ─────────────────────────────────────────────────────

    // Example 1: every day at 06:00 UTC
    const dailyRule = new events.Rule(this, "DailyRule", {
      ruleName: `${id}-daily`,
      description: "Runs the job every day at 06:00 UTC",
      schedule: events.Schedule.cron({ minute: "0", hour: "6" }),
    });

    dailyRule.addTarget(
      new eventTargets.LambdaFunction(jobFn, {
        event: events.RuleTargetInput.fromObject({
          source: "scheduled",
          schedule: "daily",
          time: events.EventField.fromPath("$.time"),
        }),
        retryAttempts: 2,
        maxEventAge: cdk.Duration.hours(1),
      })
    );

    // Example 2: every 15 minutes (comment out if not needed)
    // const frequentRule = new events.Rule(this, "FrequentRule", {
    //   schedule: events.Schedule.rate(cdk.Duration.minutes(15)),
    // });
    // frequentRule.addTarget(new eventTargets.LambdaFunction(jobFn));

    // ── CloudWatch alarms ─────────────────────────────────────────────────────
    const alarmTopic = new sns.Topic(this, "AlarmTopic", {
      topicName: `${id}-alarms`,
      displayName: `${id} job alarms`,
    });

    new cloudwatch.Alarm(this, "ErrorAlarm", {
      metric: jobFn.metricErrors({ period: cdk.Duration.minutes(5) }),
      threshold: 1,
      evaluationPeriods: 1,
      alarmDescription: "Scheduled job function errors",
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    }).addAlarmAction(new cloudwatchActions.SnsAction(alarmTopic));

    new cloudwatch.Alarm(this, "DurationAlarm", {
      metric: jobFn.metricDuration({ period: cdk.Duration.minutes(5) }),
      threshold: 4 * 60 * 1000, // 4 minutes in ms
      evaluationPeriods: 1,
      alarmDescription: "Scheduled job approaching timeout",
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    }).addAlarmAction(new cloudwatchActions.SnsAction(alarmTopic));

    // ── Outputs ───────────────────────────────────────────────────────────────
    new cdk.CfnOutput(this, "FunctionName", {
      value: jobFn.functionName,
      description: "Lambda function name (for manual invocation)",
    });

    new cdk.CfnOutput(this, "AlarmTopicArn", {
      value: alarmTopic.topicArn,
      description: "SNS topic ARN — subscribe to receive alarm notifications",
    });
  }
}
