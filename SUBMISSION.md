# Secret Santa, Sorted — Winter Hacks Submission

Event: **WeMakeDevs × AWS Builder Center — Winter Hacks (Bharat Builds Tour, Event 03)**  
Link: https://www.wemakedevs.org/aws/winter

---

## Short Write-up (ready to paste into submission form)

### Problem
Coordinating a Secret Santa gift exchange across friends in different cities or hostels usually breaks down in three ways:
1. **Spoiled privacy:** The organizer (or a shared spreadsheet) accidentally sees who drew whom.
2. **Messy constraints:** Couples, roommates, or repeat pairs need directed exclusions without manual trial-and-error.
3. **Last-minute dropouts & already-bought gifts:** When someone drops out after names are drawn, redrawing everyone ruins gifts that other friends have already purchased.

### Solution — Secret Santa, Sorted
**Secret Santa, Sorted** is a privacy-first gift exchange web app built on AWS:
- **Zero-spoiler organizer view:** The organizer manages invite codes, budgets, wishlist completion, exclusion rules, and sees only aggregate seen counts — never the match list or anyone else's wishlist.
- **Envelope-encrypted assignments:** Every assignment is sealed separately using AWS KMS data keys + AES-256-GCM with authenticated `group:giver` context (`amplify/seal.ts`). Only the giver's own box is decrypted at reveal time.
- **Smart matching & minimal-change dropout repair:** Uses Fisher–Yates cycle shuffling with an alternating-path fallback (`amplify/draw.ts`). When a member leaves (`leave`) or is removed (`remove`), the app repairs the matching with the fewest possible changes, alerts affected givers (`matchChanged`), and refuses impossible removals atomically.
- **Purchase protection:** After revealing their recipient, a participant can lock their match (`purchase` op with optimistic concurrency check). Locked matches cannot be reassigned during later dropouts.
- **Private wishlist editing & invite rotation:** Participants can update their own 3–5 item wishlist anytime (`wishlist` op), and organizers can copy or rotate invite codes before drawing (`rotateCode` op).
- **Scheduled reveal:** EventBridge triggers an unlock Lambda every minute, and the API double-checks server time before unlocking matches.

### AWS Architecture
```text
Amplify Hosting → React + Vite + TypeScript → Amazon Cognito (Email User Pool)
                        ↓ JWT access token
              API Gateway HTTP API (JWT authorizer + CORS)
                        ↓ POST /exchange
              AWS Lambda (Node.js 22) → AWS KMS (envelope encryption)
                        ↓
              Amazon DynamoDB (on-demand, TTL rate limits, Users GSI)
                        ↑
              Unlock Lambda ← Amazon EventBridge (every 1 minute)
                        ↓
              Amazon CloudWatch Logs
```

An optional, standalone Python 3.12 + AWS SAM implementation is also included in `santagraph-backend/` (featuring Hungarian O(n³) minimum-change repair, Cognito PKCE web client, optional DynamoDB Streams + SES email alerts, and CloudWatch error alarms).

### Verification Summary
- `npm test` — 15/15 unit & API tests passing (matching optimality, KMS substitution rejection, privacy isolation, purchase locks, stale version conflicts, `wishlist`, `rotateCode`, `leave`, `matchChanged`).
- `npm run stress` — 1,000 randomized exclusion cycles passing.
- `npm run build` — TypeScript check + Vite production bundle passing (`dist/`).
- `python -B santagraph-backend/verify.py` — 11 passed, 1 skipped (`boto3`/`moto` optional locally).

---

## 3-Minute YouTube Demo Script

Prepare one organizer tab and 3–4 participant tabs (or separate browser profiles) with fictional wishes.

- **0:00–0:35 — Problem & Creation**
  - Sign in as the organizer and create **"Winter Friends"** with a budget and reveal time 1–2 minutes ahead.
  - Copy the generated invite code (also briefly mention code rotation).
- **0:35–1:05 — Joining & Private Wishlists**
  - Join as Maya, Dev, Sam, and Priya with 3 wishes each.
  - Show the organizer dashboard: **wishlists ready count & friend circle** (join order only — no wishlist text visible!).
  - Show a participant editing their own private wishlist.
- **1:05–1:40 — Exclusions, Draw & Scheduled Reveal**
  - Add exclusion `Maya → Dev` and draw names.
  - Show the countdown timer unlocking after EventBridge / minute check.
  - Reveal each participant's match — show Gobbo, recipient name, and private wishlist.
- **1:40–2:25 — Purchase Lock & Dropout Repair**
  - Show a participant clicking **"Mark gift purchased (lock match)"**.
  - Have another participant leave (or organizer remove them).
  - Show that the locked gift stays intact, unaffected friends keep their match, and any affected giver sees the **`matchChanged` warning** before buying!
- **2:25–3:00 — Architecture & Tests**
  - Briefly show the AWS architecture diagram (`Amplify → Cognito → API Gateway → Lambda → KMS → DynamoDB ← EventBridge`).
  - Show `npm test` / `npm run stress` passing in terminal.

---

## Final Submission Checklist
- [ ] Push latest changes to your public GitHub repository (`anushreegopalakrishnan06-arch/AWS_WinterHacks`).
- [ ] Deploy the AWS stack (`amplify/` or `santagraph-backend/`) using your AWS account & verify live endpoints.
- [ ] Record & upload an **unlisted or public YouTube demo under 3 minutes** (test the link signed out).
- [ ] Complete **AWS Builder Center student verification (SheerID)** for every team member.
- [ ] Submit once per team at https://www.wemakedevs.org/aws/winter with repo URL, video URL, and the write-up above.

---

## Credits & Disclosure
- AI coding assistance: OpenAI Codex / ChatGPT (earlier repository commits) and Antigravity (frontend/backend completion, `santagraph-backend/frontend`, tests, and docs).
- Libraries & AWS SDKs: React, Vite, Vitest, TypeScript, Zod, AWS Amplify, AWS CDK, AWS SDK for JavaScript v3, esbuild, and boto3 (Apache-2.0 for Python SAM backend).
