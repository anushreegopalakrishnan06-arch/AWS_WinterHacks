# SantaGraph backend

Independent Python implementation of Secret Santa, Sorted. It does not replace the repository's TypeScript Amplify API. The existing client would need an adapter for the /api contract below. No changes to the existing deployment are required to test this folder.

## Local development

Run from this directory using Python 3.11 or 3.12. No pip install required.

    python tests/test_app.py
    python local.py

The SQLite simulator listens on http://127.0.0.1:8765/api. Only use fictional data. X-Demo is a freely chosen local identity, never accepted by the Lambda. The separate local web preview requires the frontend folder, omitted from the backend-only branch.

PowerShell example

    $api = 'http://127.0.0.1:8765/api'
    $group = Invoke-RestMethod $api -Method Post -Headers @{'X-Demo'='maya'} -ContentType application/json -Body '{"op":"create","title":"Friendsmas","budget":750,"name":"Maya"}'
    foreach ($name in 'Dev','Priya') {
      $payload = @{op='join';id=$group.id;token=$group.token;name=$name} | ConvertTo-Json
      $latest = Invoke-RestMethod $api -Method Post -Headers @{'X-Demo'=$name} -ContentType application/json -Body $payload
    }
    $draw = @{op='draw';id=$group.id;revision=$latest.revision} | ConvertTo-Json
    Invoke-RestMethod $api -Method Post -Headers @{'X-Demo'='maya'} -ContentType application/json -Body $draw

## Client contract

POST /api with JSON. On AWS send Authorization: Bearer <Cognito access token>. All operations except create need id. All except create, get and join require the latest numeric revision. Refresh with get on HTTP 409 before deciding whether to retry.

| op | Additional fields | Result |
|---|---|---|
| create | title, name, budget (whole INR) | Organizer joins automatically. Store id and share token privately. |
| join | token, name | Unique display name, open events only |
| invite | none | Organizer rotates the seven-day invitation |
| get | none | Member-specific view, roster, status and own wishlist |
| wish | wish | Replace own wishlist, max 600 UTF-8 bytes |
| rules | rules, e.g. [[giverKey,receiverKey]] | Organizer replaces all directed exclusions using members[].key |
| draw | none | Organizer publishes a feasible matching or receives 422 |
| reveal | none | Returns recipient.name and recipient.wish only for this giver |
| leave | none | Non-host leaves, returns left=true. Refresh other clients. |

Errors use {"error":"message"}. The client must retain exchange IDs, refresh before buying and hide stale results. changed marks a different recipient since the last reveal. No email delivery, purchase locking, scheduled reveal or organizer transfer. Previously viewed information cannot be revoked. A small group may deduce matches.

## Algorithm and limits

A randomized row/column order breaks ties without promising uniform draws. Hungarian assignment costs 0 for a retained match, 1 for a new one, n+1 for a forbidden one. One forbidden edge costs more than any feasible draw. A single dropout tries reconnecting the predecessor to the successor, which changes the minimum possible one giver. Otherwise the solver finds the fewest changes in O(n³) time and O(n²) matrix space. If impossible, reveals pause until the organizer adjusts rules and draws anew. Below three members the group reopens and needs a fresh invitation.

The Lambda reads one strongly consistent item per exchange and conditionally replaces it by revision. Independent groups have distinct keys. This avoids partial publication but rewrites the entire item, and concurrent updates to one group may conflict. Limits are 100 members and 300 rules. For higher throughput split private data from draw state. Enforce request throttling and retention before wider use. DynamoDB stores readable application data for privileged administrators. Do not log tokens or assignments.

## Separate AWS deployment

Use a dedicated Amplify Hosting origin for the separate client. Install AWS CLI and SAM CLI, configure a sandbox AWS profile and check billing alerts. From this directory run:

    sam validate --lint
    sam build
    sam deploy --guided

Choose a new stack name, for example santagraph-anushree. Supply Origin as the Amplify HTTPS origin without a trailing slash and Prefix as a unique lowercase Cognito domain prefix. Review IAM changes. Do not target the existing Amplify stack. CloudFormation provisions Cognito, HTTP API with JWT authorization, Lambda and an on-demand DynamoDB table. Lambda uses the runtime-provided boto3 SDK. Test with distinct accounts and verify CORS, sign-in, forbidden reads, stale writes and withdrawals before recording. Cloud deployment is unverified.

For the optional separate preview client set window.cloud = {api:"<ApiUrl>",domain:"<DomainUrl>",client:"<ClientId>"} in config.js using stack outputs. Host only frontend/ on Amplify. Cognito uses authorization code with PKCE, callback and logout at the origin root. Never publish AWS secrets.

## Winter Hacks checklist

Show the actual AWS deployment and a withdrawal in the video. Submit one public repo, a public/unlisted YouTube demo under three minutes and a short write-up by the event deadline. Both teammates must register/check in and meet verification rules. Disclose Codex/ChatGPT assistance, credit dependencies and describe only features actually demonstrated. AWS SDK for Python (boto3, Apache-2.0) is provided by Lambda. See https://www.wemakedevs.org/aws/rules and https://www.wemakedevs.org/aws/winter.
