import { Handler } from "aws-lambda";
export const handler: Handler = async (event) => {
  console.log("Step validate input:", JSON.stringify(event, null, 2));
  // TODO: implement validate logic
  return { ...event, "validateAt": Date.now() };
};
