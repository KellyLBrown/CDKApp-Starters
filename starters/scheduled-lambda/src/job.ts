import { EventBridgeEvent, Handler } from "aws-lambda";
import { DynamoDBClient, PutItemCommand } from "@aws-sdk/client-dynamodb";
import { randomUUID } from "crypto";

const db = new DynamoDBClient({});

export const handler: Handler<EventBridgeEvent<string, unknown>> = async (event) => {
  const now = Math.floor(Date.now() / 1000);
  console.log("Scheduled job triggered:", JSON.stringify(event, null, 2));

  // Record run in state table
  await db.send(new PutItemCommand({
    TableName: process.env.STATE_TABLE!,
    Item: {
      jobName:   { S: process.env.JOB_NAME! },
      runId:     { S: randomUUID() },
      startedAt: { N: String(now) },
      expiresAt: { N: String(now + 90 * 24 * 60 * 60) }, // 90 day TTL
    },
  }));

  // TODO: replace with your actual job logic
  console.log("Job completed successfully");
  return { success: true, timestamp: now };
};
