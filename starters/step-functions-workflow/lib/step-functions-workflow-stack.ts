import * as cdk from "aws-cdk-lib";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import * as sfn from "aws-cdk-lib/aws-stepfunctions";
import * as tasks from "aws-cdk-lib/aws-stepfunctions-tasks";
import * as apigateway from "aws-cdk-lib/aws-apigateway";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { Construct } from "constructs";
import * as path from "path";

export class StepFunctionsWorkflowStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // ── Results table ─────────────────────────────────────────────────────────
    const resultsTable = new dynamodb.Table(this, "ResultsTable", {
      tableName: `${id}-results`,
      partitionKey: { name: "executionId", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: "expiresAt",
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // ── Step Lambda functions ─────────────────────────────────────────────────
    const lambdaDefaults = {
      runtime: lambda.Runtime.NODEJS_22_X,
      timeout: cdk.Duration.seconds(30),
      memorySize: 256,
      logRetention: logs.RetentionDays.ONE_WEEK,
      environment: {
        NODE_OPTIONS: "--enable-source-maps",
        TABLE_NAME: resultsTable.tableName,
      },
      bundling: { minify: true, sourceMap: true, target: "es2020" },
    };

    const validateFn = new NodejsFunction(this, "ValidateFn", {
      ...lambdaDefaults,
      entry: path.join(__dirname, "../src/steps/validate.ts"),
      handler: "handler",
    });

    const processFn = new NodejsFunction(this, "ProcessFn", {
      ...lambdaDefaults,
      entry: path.join(__dirname, "../src/steps/process.ts"),
      handler: "handler",
      timeout: cdk.Duration.minutes(2),
      memorySize: 512,
    });

    const notifyFn = new NodejsFunction(this, "NotifyFn", {
      ...lambdaDefaults,
      entry: path.join(__dirname, "../src/steps/notify.ts"),
      handler: "handler",
    });

    const onErrorFn = new NodejsFunction(this, "OnErrorFn", {
      ...lambdaDefaults,
      entry: path.join(__dirname, "../src/steps/on-error.ts"),
      handler: "handler",
    });

    resultsTable.grantReadWriteData(validateFn);
    resultsTable.grantReadWriteData(processFn);
    resultsTable.grantReadWriteData(notifyFn);
    resultsTable.grantWriteData(onErrorFn);

    // ── Step Functions definition ─────────────────────────────────────────────

    const handleError = new tasks.LambdaInvoke(this, "HandleError", {
      lambdaFunction: onErrorFn,
      payload: sfn.TaskInput.fromObject({
        "error.$": "$.Error",
        "cause.$": "$.Cause",
        "input.$": "$$.Execution.Input",
      }),
      resultPath: "$.errorResult",
    }).next(
      new sfn.Fail(this, "WorkflowFailed", {
        error: "WorkflowError",
        causePath: "$.errorResult.Payload.message",
      })
    );

    const validate = new tasks.LambdaInvoke(this, "Validate", {
      lambdaFunction: validateFn,
      outputPath: "$.Payload",
    }).addCatch(handleError, { errors: ["States.ALL"], resultPath: "$.error" });

    const process = new tasks.LambdaInvoke(this, "Process", {
      lambdaFunction: processFn,
      outputPath: "$.Payload",
    })
      .addRetry({
        errors: ["Lambda.ServiceException", "Lambda.TooManyRequestsException"],
        interval: cdk.Duration.seconds(2),
        maxAttempts: 3,
        backoffRate: 2,
      })
      .addCatch(handleError, { errors: ["States.ALL"], resultPath: "$.error" });

    const notify = new tasks.LambdaInvoke(this, "Notify", {
      lambdaFunction: notifyFn,
      outputPath: "$.Payload",
    }).addCatch(handleError, { errors: ["States.ALL"], resultPath: "$.error" });

    // Choice: skip notification for dry-run mode
    const shouldNotify = new sfn.Choice(this, "ShouldNotify")
      .when(
        sfn.Condition.booleanEquals("$.dryRun", true),
        new sfn.Succeed(this, "DryRunComplete")
      )
      .otherwise(notify.next(new sfn.Succeed(this, "WorkflowComplete")));

    const definition = validate.next(process).next(shouldNotify);

    // ── State machine ─────────────────────────────────────────────────────────
    const logGroup = new logs.LogGroup(this, "SfnLogs", {
      retention: logs.RetentionDays.ONE_WEEK,
    });

    const stateMachine = new sfn.StateMachine(this, "StateMachine", {
      stateMachineName: `${id}-workflow`,
      definition,
      stateMachineType: sfn.StateMachineType.EXPRESS,
      timeout: cdk.Duration.minutes(15),
      logs: {
        destination: logGroup,
        level: sfn.LogLevel.ALL,
        includeExecutionData: true,
      },
      tracingEnabled: true,
    });

    // ── API Gateway trigger ───────────────────────────────────────────────────
    const apiLogGroup = new logs.LogGroup(this, "ApiLogs", {
      retention: logs.RetentionDays.ONE_WEEK,
    });

    const api = new apigateway.RestApi(this, "Api", {
      restApiName: `${id}-api`,
      deployOptions: {
        stageName: "v1",
        accessLogDestination: new apigateway.LogGroupLogDestination(apiLogGroup),
        loggingLevel: apigateway.MethodLoggingLevel.INFO,
        tracingEnabled: true,
      },
    });

    // POST /execute — start a workflow execution synchronously (Express)
    const sfnRole = new cdk.aws_iam.Role(this, "ApiSfnRole", {
      assumedBy: new cdk.aws_iam.ServicePrincipal("apigateway.amazonaws.com"),
    });
    stateMachine.grantStartSyncExecution(sfnRole);

    api.root.addResource("execute").addMethod(
      "POST",
      new apigateway.AwsIntegration({
        service: "states",
        action: "StartSyncExecution",
        options: {
          credentialsRole: sfnRole,
          requestTemplates: {
            "application/json": JSON.stringify({
              input: "$util.escapeJavaScript($input.body)",
              stateMachineArn: stateMachine.stateMachineArn,
            }),
          },
          integrationResponses: [
            {
              statusCode: "200",
              responseTemplates: {
                "application/json":
                  "#set($output = $util.parseJson($input.body))\n$output.output",
              },
            },
          ],
        },
      }),
      { methodResponses: [{ statusCode: "200" }] }
    );

    // ── CloudWatch alarms ─────────────────────────────────────────────────────
    new cloudwatch.Alarm(this, "FailedExecutionsAlarm", {
      metric: stateMachine.metricFailed({ period: cdk.Duration.minutes(5) }),
      threshold: 1,
      evaluationPeriods: 1,
      alarmDescription: "Step Functions workflow failures",
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });

    // ── Outputs ───────────────────────────────────────────────────────────────
    new cdk.CfnOutput(this, "StateMachineArn", {
      value: stateMachine.stateMachineArn,
      description: "State machine ARN",
    });

    new cdk.CfnOutput(this, "ApiUrl", {
      value: api.url,
      description: "POST /execute to start a workflow",
    });
  }
}
