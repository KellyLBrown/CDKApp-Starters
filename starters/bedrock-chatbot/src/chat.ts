import { APIGatewayProxyHandler } from "aws-lambda";
import { BedrockRuntimeClient, InvokeModelCommand } from "@aws-sdk/client-bedrock-runtime";
import { DynamoDBClient, QueryCommand, PutItemCommand } from "@aws-sdk/client-dynamodb";
import { randomUUID } from "crypto";

const bedrock = new BedrockRuntimeClient({ region: process.env.BEDROCK_REGION });
const db = new DynamoDBClient({});

interface Message { role: "user" | "assistant"; content: string }

export const handler: APIGatewayProxyHandler = async (event) => {
  if (event.httpMethod === "DELETE") {
    // TODO: delete session from DynamoDB
    return { statusCode: 204, body: "" };
  }

  const { sessionId = randomUUID(), message } = JSON.parse(event.body ?? "{}");
  if (!message) return { statusCode: 400, body: JSON.stringify({ error: "message is required" }) };

  // Fetch conversation history
  const historyResult = await db.send(new QueryCommand({
    TableName: process.env.HISTORY_TABLE!,
    KeyConditionExpression: "sessionId = :sid",
    ExpressionAttributeValues: { ":sid": { S: sessionId } },
    ScanIndexForward: true,
    Limit: Number(process.env.MAX_HISTORY_TURNS ?? 20) * 2,
  }));

  const history: Message[] = (historyResult.Items ?? []).map(item => ({
    role: item.role.S as "user" | "assistant",
    content: item.content.S!,
  }));
  history.push({ role: "user", content: message });

  // Invoke Bedrock
  const body = JSON.stringify({
    anthropic_version: "bedrock-2023-05-31",
    max_tokens: 1024,
    system: process.env.SYSTEM_PROMPT,
    messages: history,
  });

  const response = await bedrock.send(new InvokeModelCommand({
    modelId: process.env.BEDROCK_MODEL_ID,
    contentType: "application/json",
    accept: "application/json",
    body: Buffer.from(body),
  }));

  const parsed = JSON.parse(Buffer.from(response.body).toString());
  const reply = parsed.content[0].text as string;

  // Persist exchange
  const now = Math.floor(Date.now() / 1000);
  const ttl = now + 7 * 24 * 60 * 60;
  for (const [role, content] of [["user", message], ["assistant", reply]] as const) {
    await db.send(new PutItemCommand({
      TableName: process.env.HISTORY_TABLE!,
      Item: {
        sessionId: { S: sessionId },
        timestamp: { N: String(Date.now()) },
        role: { S: role },
        content: { S: content },
        expiresAt: { N: String(ttl) },
      },
    }));
  }

  return {
    statusCode: 200,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, reply }),
  };
};
