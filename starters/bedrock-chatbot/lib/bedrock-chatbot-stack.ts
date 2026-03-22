import * as cdk from "aws-cdk-lib";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as apigateway from "aws-cdk-lib/aws-apigateway";
import * as iam from "aws-cdk-lib/aws-iam";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { Construct } from "constructs";
import * as path from "path";

export interface BedrockChatbotStackProps extends cdk.StackProps {
  /**
   * Bedrock foundation model ID.
   * Common options:
   *   anthropic.claude-3-5-sonnet-20241022-v2:0  (default — best quality)
   *   anthropic.claude-3-haiku-20240307-v1:0      (fastest + cheapest)
   *   amazon.titan-text-express-v1                (Amazon native)
   * Full list: https://docs.aws.amazon.com/bedrock/latest/userguide/model-ids.html
   */
  modelId?: string;

  /** System prompt injected before every conversation. */
  systemPrompt?: string;

  /** Max conversation turns retained per session. Defaults to 20. */
  maxHistoryTurns?: number;

  /** Days to retain conversation history in DynamoDB (TTL). Defaults to 7. */
  historyRetentionDays?: number;
}

export class BedrockChatbotStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: BedrockChatbotStackProps = {}) {
    super(scope, id, props);

    const {
      modelId = "anthropic.claude-3-5-sonnet-20241022-v2:0",
      systemPrompt = "You are a helpful assistant. Be concise and accurate. If unsure, say so.",
      maxHistoryTurns = 20,
      historyRetentionDays = 7,
    } = props;

    // ── Conversation history table ────────────────────────────────────────────
    const historyTable = new dynamodb.Table(this, "HistoryTable", {
      tableName: `${this.stackName}-history`,
      partitionKey: { name: "sessionId", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "timestamp", type: dynamodb.AttributeType.NUMBER },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: "expiresAt",
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // ── Chat Lambda ───────────────────────────────────────────────────────────
    const chatFn = new NodejsFunction(this, "ChatFn", {
      runtime: lambda.Runtime.NODEJS_22_X,
      entry: path.join(__dirname, "../src/chat.ts"),
      handler: "handler",
      timeout: cdk.Duration.seconds(60),
      memorySize: 512,
      logRetention: logs.RetentionDays.ONE_WEEK,
      tracing: lambda.Tracing.ACTIVE,
      environment: {
        NODE_OPTIONS: "--enable-source-maps",
        HISTORY_TABLE: historyTable.tableName,
        BEDROCK_MODEL_ID: modelId,
        BEDROCK_REGION: this.region,
        MAX_HISTORY_TURNS: String(maxHistoryTurns),
        HISTORY_RETENTION_DAYS: String(historyRetentionDays),
        SYSTEM_PROMPT: systemPrompt,
      },
      bundling: {
        minify: true,
        sourceMap: true,
        target: "es2020",
        // Bundle AWS SDK v3 Bedrock clients (not included in Lambda runtime)
        externalModules: [],
      },
    });

    historyTable.grantReadWriteData(chatFn);

    // Grant Bedrock model invocation
    chatFn.addToRolePolicy(
      new iam.PolicyStatement({
        sid: "BedrockInvokeModel",
        actions: [
          "bedrock:InvokeModel",
          "bedrock:InvokeModelWithResponseStream",
        ],
        resources: [
          // Grant access to all Claude and Titan models in this region
          `arn:aws:bedrock:${this.region}::foundation-model/anthropic.*`,
          `arn:aws:bedrock:${this.region}::foundation-model/amazon.*`,
        ],
      })
    );

    // ── API Gateway ───────────────────────────────────────────────────────────
    const logGroup = new logs.LogGroup(this, "ApiLogs", {
      retention: logs.RetentionDays.ONE_WEEK,
    });

    const api = new apigateway.RestApi(this, "Api", {
      restApiName: `${id}-api`,
      deployOptions: {
        stageName: "v1",
        accessLogDestination: new apigateway.LogGroupLogDestination(logGroup),
        accessLogFormat: apigateway.AccessLogFormat.jsonWithStandardFields(),
        loggingLevel: apigateway.MethodLoggingLevel.INFO,
        tracingEnabled: true,
      },
      defaultCorsPreflightOptions: {
        allowOrigins: apigateway.Cors.ALL_ORIGINS,
        allowMethods: ["GET", "POST", "OPTIONS"],
        allowHeaders: ["Content-Type", "Authorization"],
      },
    });

    // POST /chat  — send a message, get a response
    // Body: { "sessionId": "uuid", "message": "Hello" }
    const chatResource = api.root.addResource("chat");
    chatResource.addMethod("POST", new apigateway.LambdaIntegration(chatFn));

    // DELETE /chat/{sessionId}  — clear conversation history
    chatResource
      .addResource("{sessionId}")
      .addMethod("DELETE", new apigateway.LambdaIntegration(chatFn));

    // ── Outputs ───────────────────────────────────────────────────────────────
    new cdk.CfnOutput(this, "ApiUrl", {
      value: `${api.url}chat`,
      description:
        'Chat endpoint — POST { "sessionId": "uuid", "message": "..." }',
    });

    new cdk.CfnOutput(this, "HistoryTableName", {
      value: historyTable.tableName,
    });

    new cdk.CfnOutput(this, "ModelId", {
      value: BEDROCK_MODEL_IDS.CLAUDE_3_5_SONNET,
      description: "Active Bedrock model — change BEDROCK_MODEL_ID env var to switch",
    });
  }
}
