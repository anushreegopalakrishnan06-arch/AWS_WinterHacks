# 🎅 Secret Santa, Sorted

> **Privacy-first gift exchange web app built on AWS for [WeMakeDevs × AWS Builder Center — Winter Hacks 2026](https://www.wemakedevs.org/aws/winter) (Bharat Builds Tour, Event 03).**

Friends join by invitation, share private wishlists, lock already-purchased gifts, and reveal only their own match at a scheduled time — **with zero spoilers, even for the organizer.**

---

## 🎥 Demo Video & Project Links

[![Watch the Demo Video](docs/demo-thumbnail.jpg)](https://youtu.be/6uA2scI5Sv0?si=m-tzz3QV39qdFE4o)

| Resource | Link / Command |
| :--- | :--- |
| **🎬 YouTube Demo Video** | https://youtu.be/6uA2scI5Sv0?si=m-tzz3QV39qdFE4o |
| **💻 GitHub Repository** | https://github.com/anushreegopalakrishnan06-arch/AWS_WinterHacks |
| **🏆 Hackathon Event** | https://www.wemakedevs.org/aws/winter |
| **🖥️ Main App (Local Demo)** | `http://127.0.0.1:5173` (via `Start-Demo.cmd` — DynamoDB Local) |
| **🐍 Python App (Local Simulator)** | `http://127.0.0.1:8765` (via `python santagraph-backend/local.py`) |
| **⚡ Vite Dev Server (with AWS)** | `http://localhost:5173` (via `npm run dev` after setting `.env.local`) |
| **☁️ Live AWS Cloud URL** | *Not deployed yet from this local environment — follow [AWS Deployment](#-aws-deployment) to deploy to your AWS account.* |

---

## 🎄 Problem Statement

**Winter Hacks Brief (WeMakeDevs × AWS Builder Center):**
> *"Make winter easier for someone or bring a little festive cheer."*

**Our Chosen Problem — Secret Santa Coordination:**  
Organizing a Secret Santa exchange across friends in different cities, college hostels, clubs, families, or remote teams usually breaks down in three ways:

1. **Spoiled Privacy:** Spreadsheets, group chats, and basic draw tools let the organizer accidentally see who drew whom (or read everyone's private wishlists).
2. **Tricky Exclusions:** Couples, roommates, or repeat pairs from last year need directed exclusion rules (`A` cannot give to `B`) without endless manual re-rolls.
3. **Last-Minute Dropouts & Wasted Gifts:** When someone leaves after names are drawn, doing a full redraw ruins gifts that other friends have already purchased.

**Our Solution:** **Secret Santa, Sorted** fixes all three with individual AWS KMS envelope-encrypted assignments, directed exclusion handling, purchase-protection locks, minimum-change dropout repair, and scheduled unlocks.

---

## ✨ Key Features

- **Zero-Spoiler Organizer Dashboard:** Host manages budgets, copyable/rotatable 16-character invite codes, wishlist completion status, and exclusions, while seeing only a circular **join-order Friend Circle** and aggregate **Matches viewed** counts — never match lists or private wishlist text.
- **Individual Envelope-Encrypted Matches:** Every assignment is sealed separately using **AWS KMS** data keys + **AES-256-GCM** with authenticated `group:giver` context. Only the caller's own box is decrypted at reveal time.
- **Smart Matching & Directed Exclusions:** Supports up to **50 participants** and **100 directed exclusions** (automatically deduplicated). Uses Fisher–Yates cycle shuffling with an alternating-path fallback so valid multi-cycle draws succeed even when no single cycle exists.
- **Scheduled Reveals:** An **EventBridge** rule triggers an unlock Lambda every minute while the API double-checks server time before unlocking matches. Paired with a live countdown and silent background polling that never interrupts unsaved typing.
- **Private Wishlist Editing:** Participants submit 3–5 private gift ideas on join and can edit their own wishlist anytime (`wishlist` op) without exposing it to the organizer or other members.
- **Purchase Protection Locks:** After revealing their recipient and buying the gift, participants click **Mark gift purchased (lock match)** (`purchase` op with optimistic version check). Locked matches cannot be reassigned during future dropouts.
- **Minimum-Change Dropout Repair & Alerts:** Both organizer removals (`remove`) and participant self-withdrawals (`leave`) repair the draw with the fewest possible changes, keep locked gifts pinned, reject impossible removals atomically, and flag affected givers with a `matchChanged` warning banner so they re-check before buying.
- **Festive Santa & Christmas UI:** Warm pine/crimson/gold holiday palette, candy-cane top bar, subtle CSS snowfall (`prefers-reduced-motion` safe), Gobbo mascot, circular wreath-style Friend Circle, and a clean **2×2 one-click role picker** in local demo mode (with real Cognito email/password auth in AWS production).
- **Optional Standalone Python + AWS SAM Backend (`santagraph-backend/`):** Independent Python 3.12 implementation with **O(n³) Hungarian** minimum-change repair, matching HTML/CSS/JS frontend (Cognito OAuth 2.0 PKCE + CSRF `state` check, live 600-byte UTF-8 wishlist counter, `409` auto-refresh, `PAUSED` banner), optional DynamoDB Streams + SES email alerts, and CloudWatch error alarms.

---

## 🏗️ System Architecture

![Secret Santa, Sorted — AWS Serverless Architecture](docs/architecture.jpg)

```mermaid
flowchart LR
    User["User / Browser<br/>(React + Vite + TypeScript)"] -->|HTTPS| Amplify["AWS Amplify Hosting"]
    Amplify -.->|Sign Up / Sign In| Cognito["Amazon Cognito<br/>(User Pool • JWT)"]
    Cognito -.->|Access Token| APIGW["API Gateway HTTP API<br/>(JWT Authorizer + CORS)"]
    Amplify -->|POST /exchange + JWT| APIGW
    APIGW -->|Invoke| ApiLambda["AWS Lambda: ExchangeApi<br/>(Node.js 22)"]
    ApiLambda -->|GenerateDataKey / Decrypt| KMS["AWS KMS<br/>(AES-256-GCM Envelope Keys)"]
    ApiLambda -->|Conditional Tx / GSI / TTL| DDB["Amazon DynamoDB<br/>(Exchange Single-Table)"]
    EB["Amazon EventBridge<br/>(Every 1 min Schedule)"] -.->|Trigger| UnlockLambda["AWS Lambda: Unlock<br/>(Node.js 22)"]
    UnlockLambda -->|Update open=true| DDB
    ApiLambda -.->|Logs| CW["Amazon CloudWatch<br/>(Lambda Logs)"]
    UnlockLambda -.->|Logs| CW
```

> **Note:** Our recorded demo video runs against **AWS DynamoDB Local** with simulated sign-in and KMS using fictional data. All backend handlers, AWS SDK v3 commands, conditional transactions, AES-256-GCM sealing, and matching/repair logic execute directly from the repository code.

---

## ☁️ AWS Tools & Services Used (and Why)

### AWS Services

| AWS Service | Where Used | Why We Used It |
| :--- | :--- | :--- |
| **AWS Amplify Hosting** | `amplify.yml`, `src/` | Builds and serves the React + Vite + TypeScript frontend cleanly via CI/CD with HTTPS hosting. |
| **Amazon Cognito** | `amplify/auth/resource.ts`, `santagraph-backend/template.yaml` | Provides email sign-up, verification, and signed JWT access tokens so every user has a verified identity (`sub` UUID) without rolling custom password storage. |
| **Amazon API Gateway (HTTP API)** | `amplify/backend.ts`, `santagraph-backend/template.yaml` | Exposes `POST /exchange` (and `/api` in SAM) with built-in Cognito JWT authorization and strict CORS preflight protection. |
| **AWS Lambda (Node.js 22)** | `amplify/api.ts`, `amplify/timer.ts` | Serverless zero-idle-cost compute for `ExchangeApi` (all group/draw/reveal/repair ops) and `Unlock` (scheduled reveal unlocking). Also Python 3.12 Lambdas in `santagraph-backend/`. |
| **AWS KMS** | `amplify/seal.ts` | Generates a fresh symmetric data key per draw for **AES-256-GCM envelope encryption** with authenticated `group:giver` context, preventing box swapping and ensuring only one box is decrypted per reveal. |
| **Amazon DynamoDB** | `amplify/data/resource.ts`, `amplify/api.ts` | On-demand single-table design (`Exchange`) storing versioned group records (`G#`), rotatable invite mappings (`J#`), membership links (`U#`) with the `Users` GSI, conditional transactions for atomic draws/repairs, and TTL-expiring per-minute rate-limit counters. |
| **Amazon EventBridge** | `amplify/backend.ts` | Triggers the `Unlock` Lambda every 1 minute to automatically open exchanges when `revealAt` arrives (paired with server-clock verification). |
| **Amazon CloudWatch** | `amplify/backend.ts`, `santagraph-backend/template.yaml` | Collects Lambda execution logs in the main stack and defines a 5-minute `Errors` alarm with 7-day log retention in the optional Python SAM stack. |
| **AWS IAM & CloudFormation** | `amplify/backend.ts`, `santagraph-backend/template.yaml` | Declares least-privilege IAM policies (scoping table, GSI, and KMS key with `EncryptionContext:group` condition) and deploys reproducibly via IaC. |
| **DynamoDB Streams & Amazon SES *(optional)*** | `santagraph-backend/backend/notifications.py` | Optional opt-in stream consumer that sends spoiler-free email alerts when a group's draw/state changes (disabled by default until a verified `Sender` address is configured). |

### AWS Open Source & Local Development Tools

| Tool / Library | Why We Used It |
| :--- | :--- |
| **AWS Amplify Gen 2** (`aws-amplify`, `@aws-amplify/backend`, `@aws-amplify/backend-cli`) | Connects frontend auth seamlessly and orchestrates backend deployment (`npx ampx pipeline-deploy`). |
| **AWS CDK** (`aws-cdk-lib`, `constructs`) | Defines API Gateway, Lambdas, DynamoDB, EventBridge, and IAM policies in strongly typed TypeScript. |
| **AWS SDK for JavaScript v3** (`@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`, `@aws-sdk/client-kms`) | Typed, modular client calls for DynamoDB consistent reads, conditional transactions, and KMS data-key encryption. |
| **AWS SDK for Python** (`boto3`, Apache-2.0) | Powers DynamoDB conditional writes, Cognito user lookup, and optional SES email alerts in `santagraph-backend/`. |
| **AWS SAM / SAM CLI** (`sam-local.yaml`, `santagraph-backend/template.yaml`, `Build-SAM.cmd`) | Validates/lints templates, builds Lambda handlers locally with `esbuild`, and generates API Gateway HTTP API v2 proxy test events. |
| **AWS DynamoDB Local** *(free AWS local dev tool)* | Used by `Start-Demo.cmd` / `local-demo.mjs` to run the real AWS SDK v3 calls locally with SHA-256 checksum verification and zero cloud cost. |

---

## 🧠 Matching, Dropout Repair & Privacy Design

### Single-Table DynamoDB Schema
| Key Pattern | Purpose |
| :--- | :--- |
| `G#<groupId>` | Versioned group document (budget, `revealAt`, `open`, roster, wishlists, exclusions, sealed `vault`, `seen`, `everSeen`, `purchased`, `redraws`). |
| `J#<inviteCode>` | Points a random 16-character invite code to a group ID (atomically replaced on `rotateCode`). |
| `U#<userId>#<groupId>` | Membership link indexed by the `Users` GSI so users list only their own exchanges. |
| `<op>#<userId>#<minute>` | TTL-expiring per-minute rate-limit counter (`10` joins/min, `3` draws/min). |

### Draw & Minimum-Change Dropout Algorithm (`amplify/draw.ts`)
1. **Initial Draw:** Tries Fisher–Yates cycle shuffling first (single gift circle), then falls back to breadth-first alternating paths (`augment`) if directed exclusions require multiple disjoint cycles.
2. **Dropout Repair (`remove` / `leave`):** When `L` leaves from `G → L → R`:
   - First tries direct splice `G → R`.
   - Next tries a single swap across an existing edge `X → Y` → (`G → Y`, `X → R`).
   - Finally falls back to shortest alternating-path augmentation starting from the surviving partial matching.
   - Any giver who marked `purchased: true` gets in-memory protected edges so their recipient **never changes** (never persisted as exclusions).
   - If no valid matching exists, the removal is **rejected atomically** — zero partial writes.
   - Any giver whose recipient changed loses their `seen` flag (while staying in `everSeen`), triggering the **`matchChanged`** warning on their next view.

### Privacy Guarantees
- API Gateway verifies Cognito issuer & client; Lambda verifies `token_use: "access"` and group membership.
- No endpoint ever returns a full match list.
- Organizer roster projections strip `wishlist` text, sealed `vault`, and `purchased` locks.
- Per-draw KMS data keys encrypt every receiver ID separately with AES-256-GCM, random 12-byte IV, and authenticated `group:giver` AAD; giver box keys are sorted independently of draw order.
- Wishlist text relies on DynamoDB storage encryption and API access control (privileged database administrators can still read unsealed wishlist fields).

---

## 🔌 API Operations (`POST /exchange`)

All requests send `Authorization: Bearer <Cognito access token>` and JSON `{ "op": "...", ... }`.

| `op` | Role | Description |
| :--- | :--- | :--- |
| `list` | Authenticated | Lists groups the user hosts or joined via the `Users` GSI. |
| `create` | Authenticated | Creates a new group with budget range, `revealAt`, and invite code. |
| `join` | Authenticated | Joins an un-drawn group via invite code with display name, budget & 3–5 wishlist items. |
| `view` | Host / Member | Returns role-scoped view (`host`, `hasRevealed`, `matchChanged`, `purchased`, own `myWishlist`, and host-only `code`, `roster`, `blocked`, `seen`, `redraws`). |
| `wishlist` | Member | Updates the caller's own 3–5 private wishlist items. |
| `rotateCode` | Host | Atomically replaces the invite code before the draw (deletes old `J#` item). |
| `draw` | Host | Deduplicates exclusions, solves matching, seals vault with KMS, saves atomically. |
| `reveal` | Member | Decrypts and returns only the caller's recipient `{ name, wishlist }` once unlocked. |
| `purchase` | Member | Locks/unlocks current match (requires optimistic `version` match & prior reveal). |
| `remove` | Host | Removes a member with minimum-change repair and purchase-lock protection. |
| `leave` | Member | Non-host self-withdrawal reusing the exact same atomic repair logic. |

*(For the optional Python SAM backend `/api` contract, see [santagraph-backend/README.md](santagraph-backend/README.md).)*

---

## 🚀 How to Run Locally

### Option 1: One-Click Local Demo with DynamoDB Local (Windows, No AWS Account Needed)
Prerequisites: **Node 22+** and **Java 17+**.
```cmd
Start-Demo.cmd
```
- Downloads checksum-verified AWS DynamoDB Local on first launch, runs the real `amplify/api.ts` & `amplify/timer.ts` handlers with AWS SDK v3, simulates Cognito & KMS, and opens **http://127.0.0.1:5173** with a one-click role picker (`Host`, `Maya`, `Dev`, `Sam`, `Priya`).
- Run the automated HTTP integration suite (exits on completion):
  ```cmd
  Start-Demo.cmd --test
  ```
- Optional SAM-built local handlers (requires AWS SAM CLI): see [SAM-LOCAL.md](SAM-LOCAL.md) and run `Start-Demo.cmd --sam --test`.

### Option 2: Standard Vite + Tests (Mocked AWS)
```bash
npm install
npm test
npm run stress
npm run build
cp -n .env.example .env.local
npm run dev
```
Set `VITE_POOL_ID`, `VITE_CLIENT_ID`, and `VITE_API` (ending in `/exchange`) in `.env.local` to connect to a deployed AWS backend at **http://localhost:5173**.

### Option 3: Standalone Python Backend + Web UI (`santagraph-backend/`)
Prerequisites: **Python 3.11 or 3.12** (zero `pip install` needed for local mode).
```bash
cd santagraph-backend
python -B verify.py
python local.py
```
Open **http://127.0.0.1:8765** to use the SQLite-backed simulator and festive HTML/CSS/JS frontend (`X-Demo` local identity).

---

## ☁️ AWS Deployment

> **Stop for approval before provisioning cloud resources or triggering Amplify auto-builds.** Check for existing resources in your target AWS account and region first.

```bash
export AWS_PROFILE=default
export AWS_REGION="$(aws configure get region || true)"
export AWS_REGION="${AWS_REGION:-ap-south-1}"

# 1. Check existing resources
aws amplify list-apps --query 'apps[].[name,appId,defaultDomain]'
aws cognito-idp list-user-pools --max-results 60 --query 'UserPools[].[Name,Id]'
aws kms list-aliases --query 'Aliases[].[AliasName,TargetKeyId]'

# 2. Provision only if missing
VITE_POOL_ID=$(aws cognito-idp create-user-pool --pool-name SantaFriends --username-attributes email --auto-verified-attributes email --query UserPool.Id --output text)
VITE_CLIENT_ID=$(aws cognito-idp create-user-pool-client --user-pool-id "$VITE_POOL_ID" --client-name SantaWeb --no-generate-secret --explicit-auth-flows ALLOW_USER_SRP_AUTH ALLOW_REFRESH_TOKEN_AUTH --query UserPoolClient.ClientId --output text)
KEY_ARN=$(aws kms create-key --description 'Santa assignment envelopes' --query KeyMetadata.Arn --output text)
APP_ID=$(aws amplify create-app --name SantaSorted --platform WEB --query app.appId --output text)
```

In **Amplify Hosting** branch environment variables, configure:
- `VITE_POOL_ID` — Cognito User Pool ID (email login, self-registration, email verification, public SRP client with no secret)
- `VITE_CLIENT_ID` — Cognito App Client ID
- `KEY_ARN` — Symmetric KMS key ARN (policy must permit IAM delegation)
- `SITE_ORIGIN` — Exact HTTPS Amplify hosting origin (no trailing slash)

`amplify.yml` runs `npm install --no-audit --no-fund`, deploys the backend via `npx ampx pipeline-deploy --branch "$AWS_BRANCH" --app-id "$AWS_APP_ID"`, derives `VITE_API` from `amplify_outputs.json`, and builds `dist/`.  
*(Note: We use `npm install` instead of `npm ci` in `amplify.yml` and `Start-Demo.cmd` due to an upstream bundled `@opentelemetry/core` version mismatch inside `@aws-amplify/data-construct` / `@aws-amplify/graphql-api-construct`.)*

---

## ✅ Verification Results

| Check | Result |
| :--- | :--- |
| `npm test` (Vitest) | **15 / 15 passed** (identity, model, matching optimality, KMS substitution rejection, privacy isolation, purchase locks, stale updates, `wishlist`, `rotateCode`, `leave`, `matchChanged`) |
| `npm run stress` | **1,000 randomized exclusion cycles passed** |
| `npm run build` (`tsc && vite build`) | **Passed** (`dist/` clean production build, 0 TypeScript errors) |
| `local-demo.mjs --test` (DynamoDB Local) | **Passed** (permissions, invalid budget, impossible draw, dual reveal checks, purchase locks, stale writes, concurrent reads, dropout & minimum repair) |
| `python -B santagraph-backend/verify.py` | **11 passed, 1 skipped** (`boto3` / `moto` optional locally) |
| `santagraph-backend/local.py` smoke test | **Passed** (serves frontend + full create/join/wish/draw/reveal/purchase/leave flow) |
| Live Chrome QA (`http://127.0.0.1:5173`) | **0 console, JS, CSS, or API errors** across landing, Host dashboard, exclusion, sealed draw, Maya reveal, purchase lock, `priya` removal & intact locked match |

---

## 📁 Project Structure

```text
AWS_WinterHacks/
├── amplify/                  # Amplify Gen 2 TypeScript backend (API, draw, KMS seal, timer, CDK)
│   ├── auth/resource.ts      # Cognito User Pool reference
│   └── data/resource.ts      # DynamoDB single-table + Users GSI + TTL
├── src/                      # Main React + Vite + TypeScript frontend (Christmas theme)
│   ├── main.tsx              # App UI, auth, role picker, host dashboard, reveal & purchase lock
│   ├── style.css             # Festive pine/crimson/gold theme, snowfall, true circular wreath
│   └── budget.ts             # Within-currency budget outlier warnings
├── public/gobbo.svg          # Gobbo mascot & favicon
├── docs/
│   ├── architecture.jpg      # Topological AWS serverless architecture diagram
│   └── demo-thumbnail.jpg    # YouTube demo video thumbnail
├── santagraph-backend/       # Optional standalone Python 3.12 + AWS SAM implementation
│   ├── backend/              # app.py, matching.py (Hungarian), notifications.py (SES stream)
│   ├── frontend/             # Standalone HTML/CSS/JS UI (X-Demo + Cognito OAuth PKCE)
│   ├── tests/                # Python unit tests
│   └── template.yaml         # AWS SAM template (ap-south-1 ready)
├── api.test.ts               # End-to-end mocked Lambda API tests
├── app.test.ts               # Unit tests (auth, model, draw, KMS, budget)
├── stress.ts                 # 1,000-cycle matching stress test
├── local-demo.mjs            # DynamoDB Local runner + automated HTTP suite
├── Start-Demo.cmd            # One-click Windows launcher
├── Build-SAM.cmd             # Local SAM build/lint/event generator
├── amplify.yml               # Amplify Hosting build specification
├── SUBMISSION.md             # Hackathon write-up & checklist
└── DEMO.md / LOCAL-DEMO.md / SAM-LOCAL.md
```

---

## 👥 Team Contributions

- **Anushree G (`anushreegopalakrishnan06-arch`) — Backend, Matching Algorithms, AWS Infrastructure & Testing**
  - Implemented private draws, directed exclusions, KMS/AES-256-GCM envelope sealing, purchase-protection locks, minimum-change dropout repair, `wishlist`/`leave`/`rotateCode` APIs, `matchChanged` tracking, EventBridge unlock Lambda, and Node.js 22 runtime upgrade (`amplify/`).
  - Built the standalone Python 3.12 + AWS SAM backend (`santagraph-backend/`), DynamoDB Local tooling (`local-demo.mjs`, `Start-Demo.cmd`, `Build-SAM.cmd`), `amplify.yml` build fix, unit/API/stress tests, and documentation (`README.md`, `SUBMISSION.md`).
- **Sanjay S (`sanjay-offl`) — Frontend Development, UI/UX & Repository Integration**
  - Co-initialized the project with AWS Amplify Gen 2 setup and managed repository PR reviews/merges (`PR #1` & `PR #2`).
  - Completed the entire frontend across both apps: the React/Vite app (`src/main.tsx`, `src/style.css`, `index.html` — auth screens, organizer dashboard, reveal & purchase-lock UI, wishlist editor, `matchChanged` banner, circular Friend Circle, Santa/Christmas theme, and one-click demo role picker) and the standalone `santagraph-backend/frontend/` client (Cognito OAuth PKCE with CSRF `state` check, UTF-8 byte counter, `PAUSED` banner, and `409` auto-refresh).

---

## 📜 Credits & AI Disclosure

- **Open Source & SDKs:** React, React DOM, Vite, Vitest, TypeScript, tsx, Zod, esbuild, AWS Amplify, AWS CDK, AWS SDK for JavaScript v3, and AWS SDK for Python (`boto3`, Apache-2.0). AWS DynamoDB Local is downloaded separately under its AWS license.
- **AI Coding Assistance:** OpenAI Codex / ChatGPT and Antigravity (architecture review, implementation assistance, testing, docs, and generated `docs/architecture.jpg` & `docs/demo-thumbnail.jpg` visuals).
- **Event Rules:** https://www.wemakedevs.org/aws/rules | https://www.wemakedevs.org/aws/winter
