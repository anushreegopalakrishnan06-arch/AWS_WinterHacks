# Secret Santa, Sorted • local demo

Use Node 22+ and Java 17+ (tested with Node 24 and JDK 25). On Windows run Start-Demo.cmd from the extracted project. First launch uses npm and downloads AWS DynamoDB Local with SHA-256 verification. The ZIP uses a small demo-only dependency list. The full repository uses its existing package lock. No AWS credentials, credit purchases, cloud calls or paid plan are needed. Stop with Ctrl+C. The database and encryption keys are temporary.

Open http://127.0.0.1:5173 in separate tabs. Each tab has its own demo session. Use only fictional data. Choose a role with the **Enter as** buttons. The browser banner identifies this simulation. Never expose this demo on a public network.

1. Choose **Enter as Host (Organizer)** and open Winter friends. The four friends already have wishlists. The organizer is separate.
2. Exclude Maya from giving to Dev, then draw. Reveal opens one minute after server startup. Click Refresh after the countdown.
3. In a separate tab choose **Enter as Sam**, **Enter as Dev** or **Enter as Priya**. Open the exchange and reveal your recipient.
4. Remove Maya from the organizer tab. Refresh each participant view before revealing again. Previously displayed information cannot be recalled. This scenario needs only one changed assignment.
5. After the repair, select **Mark gift purchased (lock match)** on a participant tab. Use **Release purchase lock** to undo it.

The UI exposes **Mark gift purchased (lock match)** / **Release purchase lock**, self-wishlist editing, invite code copy/rotation, and participant **Leave group**. Use `Start-Demo.cmd --test` for the automated HTTP flow (which advances the test clock and exits) or `npm test` for unit/API tests.

## What runs

Browser → loopback /exchange → same TypeScript Lambda handler → AWS SDK for JavaScript v3 → DynamoDB Local. The existing timer handler runs every two seconds locally. Local sign-in and key management simulate Cognito and KMS. AES-GCM sealing, exclusion validation, transaction conditions, reveal checks and minimum-change repair use the repository code. No production credentials or endpoints are required. DynamoDB Local may listen on network interfaces, so use a trusted laptop network and fictional data only.

The matcher first tries a random cycle. If the restrictions require multiple cycles, alternating paths find a perfect matching when one exists. A dropout tries a direct repair, then a two-person swap, then a shortest alternating path. Existing purchase locks remain mandatory. The API refuses an impossible removal. Worst-case initial matching takes O(n³) time. Exchanges are capped at 50 participants. The Python SAM implementation is separate and is not used by this demo.

## Three-minute local walkthrough

Adapted from [Sanjay’s timed walkthrough](DEMO.md) for Anushree’s seeded local exchange. Label the simulated services and keep the test output ready.

**0:00–0:35** Show the DynamoDB Local process. Enter as Host and open Winter friends. Explain that this demo uses fictional accounts.

**0:35–1:15** Cut between the participant tabs. Refresh the host view. Show four completion checks without wishlist text.

**1:15–1:45** Add Maya → Dev as the only exclusion. Draw names. Show Gobbo and the friend circle. Explain that the layout follows join order to keep matches secret.

**1:45–2:25** Remove Maya and confirm. Her departure also removes the sole constraint, so the direct splice always works. Show the passing four-member API test that compares private results and verifies exactly one remaining giver changed. The host never gets a match list.

**2:25–3:00** Open a remaining friend’s reveal. Show Gobbo, the recipient and the three wishes. Mark the gift purchased, then return to the host and refresh to show the seen count.

## Credits and submission notes

AI coding assistance from OpenAI Codex / ChatGPT. Include any other tools used by the team. React and React DOM, Vite, Vitest, TypeScript, tsx, Zod, esbuild and AWS SDK for JavaScript use their respective package licenses. DynamoDB Local is downloaded separately under the AWS DynamoDB Local license. Keep author credits for the original UI and repository. See [AWS local setup](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DynamoDBLocal.DownloadingAndRunning.html) and [event rules](https://www.wemakedevs.org/aws/rules).
