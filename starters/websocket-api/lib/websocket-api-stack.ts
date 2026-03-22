import * as cdk from "aws-cdk-lib";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as apigatewayv2 from "aws-cdk-lib/aws-apigatewayv2";
import * as integrations from "aws-cdk-lib/aws-apigatewayv2-integrations";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { Construct } from "constructs";
import * as path from "path";

export class WebsocketApiStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // ── Connections table ─────────────────────────────────────────────────────
    // Stores active WebSocket connection IDs, optionally keyed by userId
    const connectionsTable = new dynamodb.Table(this, "ConnectionsTable", {
      tableName: `${id}-connections`,
      partitionKey: { name: "connectionId", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: "ttl",
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // GSI: look up all connections for a given userId (optional)
    connectionsTable.addGlobalSecondaryIndex({
      indexName: "userId-index",
      partitionKey: { name: "userId", type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // ── Shared Lambda config ──────────────────────────────────────────────────
    const lambdaDefaults = {
      runtime: lambda.Runtime.NODEJS_22_X,
      timeout: cdk.Duration.seconds(29),
      memorySize: 256,
      logRetention: logs.RetentionDays.ONE_WEEK,
      environment: {
        NODE_OPTIONS: "--enable-source-maps",
        TABLE_NAME: connectionsTable.tableName,
        // APIGW_ENDPOINT is injected after stack creation via CFN custom resource
        // or you can hard-code it for simple cases
      },
      bundling: { minify: true, sourceMap: true, target: "es2020" },
    };

    // ── Lambda route handlers ─────────────────────────────────────────────────
    const connectFn = new NodejsFunction(this, "ConnectFn", {
      ...lambdaDefaults,
      entry: path.join(__dirname, "../src/handlers/connect.ts"),
      handler: "handler",
    });

    const disconnectFn = new NodejsFunction(this, "DisconnectFn", {
      ...lambdaDefaults,
      entry: path.join(__dirname, "../src/handlers/disconnect.ts"),
      handler: "handler",
    });

    const messageFn = new NodejsFunction(this, "MessageFn", {
      ...lambdaDefaults,
      entry: path.join(__dirname, "../src/handlers/message.ts"),
      handler: "handler",
    });

    const defaultFn = new NodejsFunction(this, "DefaultFn", {
      ...lambdaDefaults,
      entry: path.join(__dirname, "../src/handlers/default.ts"),
      handler: "handler",
    });

    connectionsTable.grantReadWriteData(connectFn);
    connectionsTable.grantWriteData(disconnectFn);
    connectionsTable.grantReadWriteData(messageFn);
    connectionsTable.grantReadData(defaultFn);

    // ── WebSocket API ─────────────────────────────────────────────────────────
    const webSocketApi = new apigatewayv2.WebSocketApi(this, "WsApi", {
      apiName: `${id}-ws`,
      connectRouteOptions: {
        integration: new integrations.WebSocketLambdaIntegration(
          "ConnectIntegration",
          connectFn
        ),
      },
      disconnectRouteOptions: {
        integration: new integrations.WebSocketLambdaIntegration(
          "DisconnectIntegration",
          disconnectFn
        ),
      },
      defaultRouteOptions: {
        integration: new integrations.WebSocketLambdaIntegration(
          "DefaultIntegration",
          defaultFn
        ),
      },
    });

    // Custom "sendmessage" route
    webSocketApi.addRoute("sendmessage", {
      integration: new integrations.WebSocketLambdaIntegration(
        "MessageIntegration",
        messageFn
      ),
    });

    const stage = new apigatewayv2.WebSocketStage(this, "Stage", {
      webSocketApi,
      stageName: "v1",
      autoDeploy: true,
    });

    // Allow Lambda handlers to call back to connected clients via the
    // @connections management API
    const connectionsArn = `arn:aws:execute-api:${this.region}:${this.account}:${webSocketApi.apiId}/${stage.stageName}/POST/@connections/*`;
    messageFn.addToRolePolicy(
      new cdk.aws_iam.PolicyStatement({
        actions: ["execute-api:ManageConnections"],
        resources: [connectionsArn],
      })
    );

    // Expose the management endpoint to the message handler
    messageFn.addEnvironment(
      "APIGW_ENDPOINT",
      `https://${webSocketApi.apiId}.execute-api.${this.region}.amazonaws.com/${stage.stageName}`
    );

    // ── Outputs ───────────────────────────────────────────────────────────────
    new cdk.CfnOutput(this, "WssEndpoint", {
      value: stage.url,
      description: "WebSocket URL — connect with: wscat -c <url>",
    });

    new cdk.CfnOutput(this, "ConnectionsTableName", {
      value: connectionsTable.tableName,
    });
  }
}
