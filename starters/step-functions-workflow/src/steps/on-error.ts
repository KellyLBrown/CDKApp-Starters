import { Handler } from "aws-lambda";
export const handler: Handler = async (event) => {
  console.log("Step on-error input:", JSON.stringify(event, null, 2));
  // TODO: implement on-error logic
  return { ...event, "on-errorAt": Date.now() };
};
