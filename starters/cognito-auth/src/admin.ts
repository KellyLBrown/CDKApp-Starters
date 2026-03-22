import { APIGatewayProxyHandler } from "aws-lambda";
import { CognitoIdentityProviderClient, ListUsersCommand } from "@aws-sdk/client-cognito-identity-provider";

const cognito = new CognitoIdentityProviderClient({});

export const handler: APIGatewayProxyHandler = async () => {
  const result = await cognito.send(new ListUsersCommand({
    UserPoolId: process.env.USER_POOL_ID!,
    Limit: 20,
  }));
  return {
    statusCode: 200,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ users: result.Users?.length ?? 0 }),
  };
};
