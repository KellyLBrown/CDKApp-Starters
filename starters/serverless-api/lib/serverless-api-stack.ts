import * as cdk from "aws-cdk-lib";
import * as apigateway from "aws-cdk-lib/aws-apigateway";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import * as iam from "aws-cdk-lib/aws-iam";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { Construct } from "constructs";
import * as path from "path";

export class ServerlessApiStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // ── DynamoDB Table ────────────────────────────────────────────────────────
    const table = new dynamodb.Table(this, "ItemsTable", {
      tableName: `${id}-items`,
      partitionKey: { name: "id", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      pointInTimeRecoverySpecification: {
        pointInTimeRecoveryEnabled: true,
      },
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    // ── Shared Lambda config ──────────────────────────────────────────────────
    const lambdaDefaults: Partial<NodejsFunction["node"]["defaultChild"]> & {
      runtime: lambda.Runtime;
      timeout: cdk.Duration;
      memorySize: number;
      logRetention: logs.RetentionDays;
      environment: Record<string, string>;
      bundling: object;
    } = {
      runtime: lambda.Runtime.NODEJS_22_X,
      timeout: cdk.Duration.seconds(29),
      memorySize: 256,
      logRetention: logs.RetentionDays.ONE_WEEK,
      environment: {
        TABLE_NAME: table.tableName,
        NODE_OPTIONS: "--enable-source-maps",
      },
      bundling: {
        minify: true,
        sourceMap: true,
        target: "es2020",
      },
    };

    // ── Lambda handlers ───────────────────────────────────────────────────────
    const listFn = new NodejsFunction(this, "ListItemsFn", {
      ...lambdaDefaults,
      entry: path.join(__dirname, "../src/handlers/list.ts"),
      handler: "handler",
    });

    const getFn = new NodejsFunction(this, "GetItemFn", {
      ...lambdaDefaults,
      entry: path.join(__dirname, "../src/handlers/get.ts"),
      handler: "handler",
    });

    const createFn = new NodejsFunction(this, "CreateItemFn", {
      ...lambdaDefaults,
      entry: path.join(__dirname, "../src/handlers/create.ts"),
      handler: "handler",
    });

    const updateFn = new NodejsFunction(this, "UpdateItemFn", {
      ...lambdaDefaults,
      entry: path.join(__dirname, "../src/handlers/update.ts"),
      handler: "handler",
    });

    const deleteFn = new NodejsFunction(this, "DeleteItemFn", {
      ...lambdaDefaults,
      entry: path.join(__dirname, "../src/handlers/delete.ts"),
      handler: "handler",
    });

    // ── DynamoDB permissions (least-privilege) ────────────────────────────────
    table.grantReadData(listFn);
    table.grantReadData(getFn);
    table.grantWriteData(createFn);
    table.grantWriteData(updateFn);
    table.grantWriteData(deleteFn);

    // ── API Gateway ───────────────────────────────────────────────────────────
    const logGroup = new logs.LogGroup(this, "ApiAccessLogs", {
      retention: logs.RetentionDays.ONE_WEEK,
    });

    const api = new apigateway.RestApi(this, "Api", {
      restApiName: `${id}-api`,
      description: "Serverless REST API — CDKApp starter",
      deployOptions: {
        stageName: "v1",
        accessLogDestination: new apigateway.LogGroupLogDestination(logGroup),
        accessLogFormat: apigateway.AccessLogFormat.jsonWithStandardFields(),
        loggingLevel: apigateway.MethodLoggingLevel.INFO,
        metricsEnabled: true,
        tracingEnabled: true,
      },
      defaultCorsPreflightOptions: {
        allowOrigins: apigateway.Cors.ALL_ORIGINS,
        allowMethods: apigateway.Cors.ALL_METHODS,
        allowHeaders: ["Content-Type", "Authorization"],
      },
    });

    // /items
    const items = api.root.addResource("items");
    items.addMethod("GET", new apigateway.LambdaIntegration(listFn));
    items.addMethod("POST", new apigateway.LambdaIntegration(createFn));

    // /items/{id}
    const item = items.addResource("{id}");
    item.addMethod("GET", new apigateway.LambdaIntegration(getFn));
    item.addMethod("PUT", new apigateway.LambdaIntegration(updateFn));
    item.addMethod("DELETE", new apigateway.LambdaIntegration(deleteFn));

    // ── Outputs ───────────────────────────────────────────────────────────────
    new cdk.CfnOutput(this, "ApiUrl", {
      value: api.url,
      description: "REST API base URL",
    });

    new cdk.CfnOutput(this, "TableName", {
      value: table.tableName,
      description: "DynamoDB table name",
    });
  }
}
