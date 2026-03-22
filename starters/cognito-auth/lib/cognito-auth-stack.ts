import * as cdk from "aws-cdk-lib";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as apigateway from "aws-cdk-lib/aws-apigateway";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { Construct } from "constructs";
import * as path from "path";

export interface CognitoAuthStackProps extends cdk.StackProps {
  /** Allowed OAuth redirect URIs after sign-in. Defaults to localhost:3000. */
  callbackUrls?: string[];
  /** Allowed redirect URIs after sign-out. Defaults to localhost:3000. */
  logoutUrls?: string[];
}

export class CognitoAuthStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: CognitoAuthStackProps = {}) {
    super(scope, id, props);

    // ── Cognito User Pool ─────────────────────────────────────────────────────
    const userPool = new cognito.UserPool(this, "UserPool", {
      userPoolName: `${id}-users`,
      selfSignUpEnabled: true,
      signInAliases: { email: true },
      autoVerify: { email: true },
      standardAttributes: {
        email: { required: true, mutable: false },
        givenName: { required: false, mutable: true },
        familyName: { required: false, mutable: true },
      },
      passwordPolicy: {
        minLength: 12,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: false,
        tempPasswordValidity: cdk.Duration.days(3),
      },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      email: cognito.UserPoolEmail.withCognito(),
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // Hosted UI domain (optional — comment out if you don't need the Cognito UI)
    const userPoolDomain = userPool.addDomain("Domain", {
      cognitoDomain: {
        // Must be globally unique — change this prefix
        domainPrefix: `${id.toLowerCase()}-auth`,
      },
    });

    // ── App clients ───────────────────────────────────────────────────────────

    const {
      callbackUrls = ["http://localhost:3000/callback"],
      logoutUrls   = ["http://localhost:3000"],
    } = props;

    // SPA / public client (PKCE, no client secret)
    const spaClient = userPool.addClient("SpaClient", {
      userPoolClientName: `${this.stackName}-spa`,
      authFlows: {
        userSrp: true,
        userPassword: false, // disable for production
      },
      oAuth: {
        flows: { authorizationCodeGrant: true },
        scopes: [
          cognito.OAuthScope.OPENID,
          cognito.OAuthScope.EMAIL,
          cognito.OAuthScope.PROFILE,
        ],
        callbackUrls,
        logoutUrls,
      },
      preventUserExistenceErrors: true,
      accessTokenValidity: cdk.Duration.hours(1),
      idTokenValidity: cdk.Duration.hours(1),
      refreshTokenValidity: cdk.Duration.days(30),
    });

    // Server-side / M2M client (client credentials flow)
    const serverClient = userPool.addClient("ServerClient", {
      userPoolClientName: `${id}-server`,
      generateSecret: true,
      authFlows: { userSrp: true },
      preventUserExistenceErrors: true,
    });

    // ── Lambda handlers ───────────────────────────────────────────────────────
    const lambdaDefaults = {
      runtime: lambda.Runtime.NODEJS_22_X,
      timeout: cdk.Duration.seconds(29),
      memorySize: 256,
      logRetention: logs.RetentionDays.ONE_WEEK,
      environment: {
        NODE_OPTIONS: "--enable-source-maps",
        USER_POOL_ID: userPool.userPoolId,
        USER_POOL_CLIENT_ID: spaClient.userPoolClientId,
      },
      bundling: { minify: true, sourceMap: true, target: "es2020" },
    };

    const profileFn = new NodejsFunction(this, "ProfileFn", {
      ...lambdaDefaults,
      entry: path.join(__dirname, "../src/profile.ts"),
      handler: "handler",
    });

    const adminFn = new NodejsFunction(this, "AdminFn", {
      ...lambdaDefaults,
      entry: path.join(__dirname, "../src/admin.ts"),
      handler: "handler",
    });

    // Grant admin function ability to list/disable users
    userPool.grant(adminFn, "cognito-idp:ListUsers", "cognito-idp:AdminDisableUser");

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
        allowMethods: apigateway.Cors.ALL_METHODS,
        allowHeaders: ["Content-Type", "Authorization"],
      },
    });

    // Cognito JWT authorizer
    const authorizer = new apigateway.CognitoUserPoolsAuthorizer(
      this,
      "Authorizer",
      {
        cognitoUserPools: [userPool],
        authorizerName: `${id}-authorizer`,
        resultsCacheTtl: cdk.Duration.minutes(5),
      }
    );

    const authOptions: apigateway.MethodOptions = {
      authorizer,
      authorizationType: apigateway.AuthorizationType.COGNITO,
    };

    // Public route (no auth)
    api.root.addResource("health").addMethod(
      "GET",
      new apigateway.MockIntegration({
        integrationResponses: [
          { statusCode: "200", responseTemplates: { "application/json": '{"status":"ok"}' } },
        ],
        passthroughBehavior: apigateway.PassthroughBehavior.NEVER,
        requestTemplates: { "application/json": '{"statusCode": 200}' },
      }),
      { methodResponses: [{ statusCode: "200" }] }
    );

    // Protected routes (require valid JWT)
    const meResource = api.root.addResource("me");
    meResource.addMethod(
      "GET",
      new apigateway.LambdaIntegration(profileFn),
      authOptions
    );

    const adminResource = api.root.addResource("admin");
    adminResource
      .addResource("users")
      .addMethod("GET", new apigateway.LambdaIntegration(adminFn), authOptions);

    // ── Outputs ───────────────────────────────────────────────────────────────
    new cdk.CfnOutput(this, "UserPoolId", {
      value: userPool.userPoolId,
      description: "Cognito User Pool ID",
    });

    new cdk.CfnOutput(this, "SpaClientId", {
      value: spaClient.userPoolClientId,
      description: "SPA app client ID (public, no secret)",
    });

    new cdk.CfnOutput(this, "CognitoLoginUrl", {
      value: userPoolDomain.baseUrl(),
      description: "Cognito Hosted UI base URL",
    });

    new cdk.CfnOutput(this, "ApiUrl", {
      value: api.url,
      description: "API base URL",
    });

    new cdk.CfnOutput(this, "ServerClientId", {
      value: serverClient.userPoolClientId,
      description: "Server-side client ID (secret stored in console)",
    });
  }
}
