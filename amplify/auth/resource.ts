import { UserPool } from "aws-cdk-lib/aws-cognito";
import type { Construct } from "constructs";
export function auth(scope: Construct) {
  return UserPool.fromUserPoolId(scope, "Friends", process.env.VITE_POOL_ID!);
}
