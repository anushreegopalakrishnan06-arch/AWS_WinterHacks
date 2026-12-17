import {
  DynamoDBClient,
  ScanCommand,
  UpdateItemCommand,
} from "@aws-sdk/client-dynamodb";
const db = new DynamoDBClient({});
export async function handler() {
  const TableName = process.env.TABLE!;
  const names = { "#o": "open" };
  const values = { ":no": { BOOL: false }, ":now": { N: String(Date.now()) } };
  const due = "#o=:no AND revealAt<=:now";
  let cursor: import("@aws-sdk/client-dynamodb").ScanCommandOutput["LastEvaluatedKey"];
  do {
    const page = await db.send(
      new ScanCommand({
        TableName,
        ExclusiveStartKey: cursor,
        FilterExpression: due,
        ProjectionExpression: "pk",
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
      }),
    );
    for (const Key of page.Items || []) {
      try {
        await db.send(
          new UpdateItemCommand({
            TableName,
            Key,
            ConditionExpression: due,
            UpdateExpression: "SET #o=:yes ADD #v :one",
            ExpressionAttributeNames: { ...names, "#v": "version" },
            ExpressionAttributeValues: {
              ...values,
              ":yes": { BOOL: true },
              ":one": { N: "1" },
            },
          }),
        );
      } catch (e) {
        if (!(
          e instanceof Error && e.name === "ConditionalCheckFailedException"
        ))
          throw e;
      }
    }
    cursor = page.LastEvaluatedKey;
  } while (cursor);
}
