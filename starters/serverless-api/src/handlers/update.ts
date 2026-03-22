import { APIGatewayProxyHandler } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";

const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export const handler: APIGatewayProxyHandler = async (event) => {
  const id = event.pathParameters?.id;
  if (!id) {
    return { statusCode: 400, body: JSON.stringify({ error: "Missing id" }) };
  }

  const body = event.body ? JSON.parse(event.body) : {};
  const fields = Object.entries(body).filter(([k]) => k !== "id");

  if (fields.length === 0) {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: "No fields to update" }),
    };
  }

  const updateExpression =
    "SET " +
    fields.map(([k], i) => `#f${i} = :v${i}`).join(", ") +
    ", updatedAt = :updatedAt";

  const expressionAttributeNames = Object.fromEntries(
    fields.map(([k], i) => [`#f${i}`, k])
  );

  const expressionAttributeValues: Record<string, unknown> = Object.fromEntries(
    fields.map(([, v], i) => [`:v${i}`, v])
  );
  expressionAttributeValues[":updatedAt"] = new Date().toISOString();

  const result = await client.send(
    new UpdateCommand({
      TableName: process.env.TABLE_NAME,
      Key: { id },
      UpdateExpression: updateExpression,
      ExpressionAttributeNames: expressionAttributeNames,
      ExpressionAttributeValues: expressionAttributeValues,
      ReturnValues: "ALL_NEW",
    })
  );

  return {
    statusCode: 200,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(result.Attributes),
  };
};
