import { defineBackend } from "@aws-amplify/backend";
import { Duration } from "aws-cdk-lib";
import { PolicyStatement } from "aws-cdk-lib/aws-iam";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { Runtime } from "aws-cdk-lib/aws-lambda";
import {
  HttpApi,
  HttpMethod,
  CorsHttpMethod,
} from "aws-cdk-lib/aws-apigatewayv2";
import { HttpUserPoolAuthorizer } from "aws-cdk-lib/aws-apigatewayv2-authorizers";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import { UserPoolClient } from "aws-cdk-lib/aws-cognito";
import { Rule, Schedule } from "aws-cdk-lib/aws-events";
import { LambdaFunction } from "aws-cdk-lib/aws-events-targets";
import { data } from "./data/resource";
import { auth } from "./auth/resource";
const backend = defineBackend({});
const stack = backend.createStack("Friends");
const pool = auth(stack),
  table = data(stack);
const client = UserPoolClient.fromUserPoolClientId(
  stack,
  "Web",
  process.env.VITE_CLIENT_ID!,
);
const key = process.env.KEY_ARN!;
const options = {
  runtime: Runtime.NODEJS_20_X,
  timeout: Duration.seconds(25),
  environment: { TABLE: table.tableName },
  bundling: { externalModules: [] },
};
const api = new NodejsFunction(stack, "ExchangeApi", {
  ...options,
  entry: "amplify/api.ts",
  environment: { ...options.environment, KEY_ARN: key },
});
api.addToRolePolicy(
  new PolicyStatement({
    actions: [
      "dynamodb:GetItem",
      "dynamodb:PutItem",
      "dynamodb:UpdateItem",
      "dynamodb:DeleteItem",
    ],
    resources: [table.tableArn],
  }),
);
api.addToRolePolicy(
  new PolicyStatement({
    actions: ["dynamodb:Query"],
    resources: [table.tableArn + "/index/Users"],
  }),
);
api.addToRolePolicy(
  new PolicyStatement({
    actions: ["kms:GenerateDataKey", "kms:Decrypt"],
    resources: [key],
    conditions: { Null: { "kms:EncryptionContext:group": "false" } },
  }),
);
const timer = new NodejsFunction(stack, "Unlock", {
  ...options,
  entry: "amplify/timer.ts",
  timeout: Duration.seconds(55),
});
timer.addToRolePolicy(
  new PolicyStatement({
    actions: ["dynamodb:Scan", "dynamodb:UpdateItem"],
    resources: [table.tableArn],
  }),
);
new Rule(stack, "Minute", {
  schedule: Schedule.rate(Duration.minutes(1)),
  targets: [new LambdaFunction(timer)],
});
const http = new HttpApi(stack, "Gateway", {
  corsPreflight: {
    allowOrigins: [process.env.SITE_ORIGIN!, "http://localhost:5173"],
    allowMethods: [CorsHttpMethod.POST],
    allowHeaders: ["authorization", "content-type"],
  },
});
http.addRoutes({
  path: "/exchange",
  methods: [HttpMethod.POST],
  authorizer: new HttpUserPoolAuthorizer("FriendsOnly", pool, {
    userPoolClients: [client],
  }),
  integration: new HttpLambdaIntegration("Handler", api),
});
backend.addOutput({ custom: { api: http.apiEndpoint + "/exchange" } });
