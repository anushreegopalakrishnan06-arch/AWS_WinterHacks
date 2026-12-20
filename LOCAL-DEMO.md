# Secret Santa, Sorted • local demo

Use Node 22+ and Java 17+ (tested with Node 24 and JDK 25). On Windows run Start-Demo.cmd from the extracted project. First launch uses npm and downloads AWS DynamoDB Local with SHA-256 verification. The ZIP uses a small demo-only dependency list. The full repository uses its existing package lock. No AWS credentials, credit purchases, cloud calls or paid plan are needed. Stop with Ctrl+C. The database and encryption keys are temporary.

Open http://127.0.0.1:5173 in separate tabs. Each tab has its own demo session. Use only fictional data. The sign-in adapter selects a fixed role by email prefix and ignores the password. The browser banner identifies this simulation. Never expose this demo on a public network.

1. Sign in as host@test.local with demo1234 and open Winter friends. The four friends already have wishlists. The organizer is separate.
2. Exclude Maya from giving to Dev, then draw. Reveal opens one minute after server startup. Click Refresh after the countdown.
3. Sign in on another tab as maya@test.local, dev@test.local, sam@test.local or priya@test.local with demo1234. Open the exchange and reveal your recipient.
4. Remove Maya from the organizer tab. Refresh each participant view before revealing again. Previously displayed information cannot be recalled. This scenario needs only one changed assignment.
5. The UI exposes **Mark gift purchased (lock match)** / **Release purchase lock**, self-wishlist editing, invite code copy/rotation, and participant **Leave group**. Use `Start-Demo.cmd --test` for the automated HTTP flow (which advances the test clock and exits) or `npm test` for unit/API tests.

## What runs

Browser → loopback /exchange → same TypeScript Lambda handler → AWS SDK for JavaScript v3 → DynamoDB Local. The existing timer handler runs every two seconds locally. Local sign-in and key management simulate Cognito and KMS. AES-GCM sealing, exclusion validation, transaction conditions, reveal checks and minimum-change repair use the repository code. No production credentials or endpoints are required. DynamoDB Local may listen on network interfaces, so use a trusted laptop network and fictional data only.

The matcher first tries a random cycle. If the restrictions require multiple cycles, alternating paths find a perfect matching when one exists. A dropout tries a direct repair, then a two-person swap, then a shortest alternating path. Existing purchase locks remain mandatory. The API refuses an impossible removal. Worst-case initial matching takes O(n³) time. Exchanges are capped at 50 participants. The Python SAM implementation is separate and is not used by this demo.

## Suggested video under three minutes

Show the real DynamoDB Local process and AWS SDK commands, then the organizer's restrictions, a private reveal, a dropout, and the remaining matches using fictional accounts. Close with the passing tests. Explicitly label simulated services. Do not claim a cloud deployment.

## Credits and submission notes

AI coding assistance from OpenAI Codex / ChatGPT. Include any other tools used by the team. React and React DOM, Vite, Vitest, TypeScript, tsx, Zod, esbuild and AWS SDK for JavaScript use their respective package licenses. DynamoDB Local is downloaded separately under the AWS DynamoDB Local license. Keep author credits for the original UI and repository. See [AWS local setup](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DynamoDBLocal.DownloadingAndRunning.html) and [event rules](https://www.wemakedevs.org/aws/rules).
