import { SQSHandler } from "aws-lambda";
export const handler: SQSHandler = async (event) => {
  for (const record of event.Records) {
    const body = JSON.parse(record.body);
    console.log("Processing event (analytics):", JSON.stringify(body, null, 2));
    // TODO: implement analytics logic
  }
};
