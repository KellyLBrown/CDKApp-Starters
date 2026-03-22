import { Handler } from "aws-lambda";
export const handler: Handler = async (event) => {
  console.log("Step process input:", JSON.stringify(event, null, 2));
  // TODO: implement process logic
  return { ...event, "processAt": Date.now() };
};
