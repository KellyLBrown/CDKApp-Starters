import { Handler } from "aws-lambda";
export const handler: Handler = async (event) => {
  console.log("Step notify input:", JSON.stringify(event, null, 2));
  // TODO: implement notify logic
  return { ...event, "notifyAt": Date.now() };
};
