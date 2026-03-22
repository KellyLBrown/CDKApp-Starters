import * as cdk from "aws-cdk-lib";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import * as apigateway from "aws-cdk-lib/aws-apigateway";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { Construct } from "constructs";

/**
 * The application stage — replace this with your real application stack(s).
 * A CDK Stage groups one or more stacks that are deployed together.
 */
export class AppStage extends cdk.Stage {
  constructor(scope: Construct, id: string, props?: cdk.StageProps) {
    super(scope, id, props);
    new AppStack(this, "App");
  }
}

/**
 * Sample application stack — replace with your real stacks.
 */
class AppStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const fn = new NodejsFunction(this, "Handler", {
      runtime: lambda.Runtime.NODEJS_22_X,
      code: lambda.Code.fromInline(`
        exports.handler = async (event) => ({
          statusCode: 200,
          body: JSON.stringify({ message: 'Hello from the pipeline!', env: process.env.STAGE })
        });
      `),
      handler: "index.handler",
      logRetention: logs.RetentionDays.ONE_WEEK,
      environment: {
        STAGE: id,
      },
    });

    const api = new apigateway.LambdaRestApi(this, "Api", {
      handler: fn,
      restApiName: `${id}-app-api`,
    });

    new cdk.CfnOutput(this, "ApiUrl", { value: api.url });
  }
}
