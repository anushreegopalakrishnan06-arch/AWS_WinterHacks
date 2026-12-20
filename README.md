<!-- API Gateway HTTP API + Lambda keeps authorization, atomic draw changes and private response shaping in one TypeScript handler. -->
# Secret Santa, Sorted

Friends join by invitation, share private wishlists and open their own match at a scheduled time. An organizer can play by joining with the same code.

## Architecture

```text
Amplify Hosting → React + Vite + TypeScript → Amplify Auth → Cognito email pool
                       ↓ access token
             API Gateway HTTP API (JWT)
                       ↓ POST /exchange
             Node.js 22 Lambda → KMS
                       ↓
                    DynamoDB ← unlock Lambda ← EventBridge (every minute)
```

Amplify Gen 2 provisions the custom CDK stack through CloudFormation. IAM scopes the API to the exchange table, Users index and specified symmetric KMS key. The scheduled function has table scan and update permissions only and accepts no user operations. CloudWatch receives Lambda logs. Bedrock is omitted.

One on-demand table keeps each small group's roster, directed exclusions, sealed assignments, purchase locks and seen/change status in a single versioned G# record. This lets one conditional transaction replace the entire draw without partial matches. Limits are 50 friends and 100 exclusions to stay below DynamoDB's item limit. J# points from a random code to a group (and can be rotated before drawing). U# membership links support the eventually consistent Users index, so a new group may take a moment to appear. Per-user minute counters expire via TTL and limit joins to ten and draw attempts to three. The minute scan trades read cost for simplicity in small exchanges. The unlock write increments the version. The API checks server time too. Expect up to a minute plus scheduling and browser polling delay.

## Supported features

- **Group management**: Create groups with budgets & scheduled reveal times, copy or rotate invite codes before drawing, join with 3–5 private wishlist items.
- **Private wishlist editing**: Participants can view and update their own wishlist (`wishlist` op) without exposing it to the organizer or other members.
- **Smart exclusions & draw**: Directed exclusion rules (deduplicated) with cycle + alternating-path fallback (`amplify/draw.ts`).
- **Minimum-change dropout repair**: Both host removal (`remove`) and participant self-withdrawal (`leave`) preserve valid remaining assignments and alert affected givers (`matchChanged`) to re-check before buying.
- **Purchase protection**: After revealing, participants can lock/unlock their match (`purchase` op with optimistic version check) so a later dropout cannot reassign a gift they already bought.

## Draw and dropout

The pure function in amplify/draw.ts shuffles distinct IDs with Fisher–Yates and connects consecutive members including last to first. Production supplies cryptographic randomness. After 1,000 failed attempts the organizer gets the exclusions to review. This limit cannot prove impossibility. Add both directions for mutual exclusions. Draft exclusions are saved with a successful draw.

When the organizer removes L from G → L → R, G gets R if allowed. Otherwise try each X → Y and replace the two outgoing edges with G → Y and X → R. This preserves one gift in and out per person but **splits a single circle into two**. Preserving one circle in this case would require changing more edges. If neither repair works, redraw everyone remaining and increment a persistent organizer-only notice. If even that fails, including when only one person would remain, the removal is rejected atomically. Changed givers lose their seen flag. Reopen the reveal to see the current match. Previously viewed information cannot be recalled.

## Privacy

The gateway verifies the pool issuer and client. Lambda checks access-token claims and membership, with authenticated creation and code-based enrollment as entry points. Only the host can draw or remove. The circle displays join order. Only the host sees the roster, budgets, completion and aggregate seen count. No API returns a match list. Each participant gets only their recipient's name and wishlist after unlock. Without rates, budgets are compared by midpoint within currency only.

KMS generates a fresh data key per assignment set. Each receiver ID is AES-256-GCM encrypted separately with a random nonce and authenticated group/giver context. Giver keys are sorted independently of draw order. Only ciphertext and the wrapped key persist for assignments. The API decrypts one box for reveal and the set for repair. Wishlist text relies on DynamoDB storage encryption and API access control. Privileged database administrators can read wishlist fields. Keep credentials out of Vite and Git.

## Local development

Use Node 22 or 24 for tooling. Lambda targets Node 22 (`NODEJS_22_X`) to match `sam-local.yaml`.

```bash
npm install
npm test
npm run stress
npm run build
cp -n .env.example .env.local
npm run dev
```

Tests mock AWS. Stress tests reserve a feasible cycle among random exclusions. Set VITE_POOL_ID, VITE_CLIENT_ID and VITE_API (full URL ending in /exchange) in .env.local to use a deployed backend. Without them the page displays setup guidance. Real sign-ins and API traffic can incur charges. Use http://localhost:5173.

## AWS setup and deployment

No account or region was detected locally. Start with AWS CLI v2 and a configured profile. Use the project's actual region in place of the provisional us-east-1. Use a Gen 2 app linked to this repository with an Amplify backend deployment service role and a dedicated branch. Check for existing resources first.

```bash
export AWS_PROFILE=default
export AWS_REGION="$(aws configure get region || true)"
export AWS_REGION="${AWS_REGION:-us-east-1}"
aws amplify list-apps --query 'apps[].[name,appId,defaultDomain]'
aws cognito-idp list-user-pools --max-results 60 --query 'UserPools[].[Name,Id]'
aws kms list-aliases --query 'Aliases[].[AliasName,TargetKeyId]'
read -rp 'Existing pool ID: ' VITE_POOL_ID
aws cognito-idp list-user-pool-clients --user-pool-id "$VITE_POOL_ID"
```

**Stop for approval before provisioning, pushing to auto-build branches or starting deployments.** Only if missing and separately approved, these are the creation commands. A new Amplify app also needs repository authorization, a branch connection and service role in Amplify Hosting.

```bash
VITE_POOL_ID=$(aws cognito-idp create-user-pool --pool-name SantaFriends --username-attributes email --auto-verified-attributes email --query UserPool.Id --output text)
VITE_CLIENT_ID=$(aws cognito-idp create-user-pool-client --user-pool-id "$VITE_POOL_ID" --client-name SantaWeb --no-generate-secret --explicit-auth-flows ALLOW_USER_SRP_AUTH ALLOW_REFRESH_TOKEN_AUTH --query UserPoolClient.ClientId --output text)
KEY_ARN=$(aws kms create-key --description 'Santa assignment envelopes' --query KeyMetadata.Arn --output text)
APP_ID=$(aws amplify create-app --name SantaSorted --platform WEB --query app.appId --output text)
```

For an existing pool use email login, self-registration, email verification and a public SRP client without a secret. The KMS key policy must permit IAM delegation. In Amplify branch environment settings supply VITE_POOL_ID, VITE_CLIENT_ID, KEY_ARN and SITE_ORIGIN (exact HTTPS hosting origin without trailing slash). Keep existing variables intact. Use a Node 24 build image. VITE_API is derived automatically from backend outputs.

After approval, on the connected branch with the reviewed files committed, use the following. A push triggers the build when auto-build is enabled. Only start a release manually when disabled. Review the branch and any existing backend before updating it.

```bash
read -rp 'Amplify app ID: ' APP_ID
read -rp 'Connected branch: ' BRANCH
AUTO=$(aws amplify get-branch --app-id "$APP_ID" --branch-name "$BRANCH" --query branch.enableAutoBuild --output text)
git push origin "HEAD:refs/heads/$BRANCH" && {
  if [ "$AUTO" = False ]; then
    aws amplify start-job --app-id "$APP_ID" --branch-name "$BRANCH" --job-type RELEASE
  fi
}
aws amplify list-jobs --app-id "$APP_ID" --branch-name "$BRANCH" --max-items 1
```

The checked-in amplify.yml runs `npm install --no-audit --no-fund`, then `npx ampx pipeline-deploy --branch "$AWS_BRANCH" --app-id "$AWS_APP_ID"` and builds dist for Hosting. Once successful, copy the API URL from the generated custom.api output for local use. No AWS deployment is required for unit tests.
