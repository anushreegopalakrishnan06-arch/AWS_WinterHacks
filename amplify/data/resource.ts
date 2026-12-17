import {
  Table,
  AttributeType,
  BillingMode,
  ProjectionType,
} from "aws-cdk-lib/aws-dynamodb";
import type { Construct } from "constructs";
export function data(scope: Construct) {
  const table = new Table(scope, "Exchange", {
    partitionKey: { name: "pk", type: AttributeType.STRING },
    billingMode: BillingMode.PAY_PER_REQUEST,
    timeToLiveAttribute: "expires",
  });
  table.addGlobalSecondaryIndex({
    indexName: "Users",
    partitionKey: { name: "userId", type: AttributeType.STRING },
    projectionType: ProjectionType.INCLUDE,
    nonKeyAttributes: ["id", "name"],
  });
  return table;
}
