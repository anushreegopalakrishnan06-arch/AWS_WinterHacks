# Secret Santa, Sorted — local SAM demo

The organizer sets a budget, friends join with private wishlists, and the draw honors exclusions. If someone leaves, the matcher preserves purchased gifts and minimizes the number of other assignments changed. Impossible repairs leave the original exchange intact.

## Run on Windows

Use Node 22+, Java 17+ and AWS SAM CLI. Tested with Node 24, JDK 25 and SAM CLI 1.175.0. For a local SAM installation with Python 3.11, run these commands from the project in PowerShell if sam is not already installed.

    py -3.11 -m venv .venv-sam
    .\.venv-sam\Scripts\python.exe -m pip install aws-sam-cli==1.175.0
    $env:Path = "$PWD\.venv-sam\Scripts;$env:Path"

Keep the virtual environment out of commits. Use the following in the same shell. First setup needs internet for dependencies and the checksum-verified DynamoDB Local download. No AWS account, login or deployment is needed.

    .\Start-Demo.cmd --sam --test
    npm.cmd test
    node --import tsx stress.ts
    .\Start-Demo.cmd --sam

Open the printed address (default http://127.0.0.1:5173). If the old demo is running, set both $env:DEMO_PORT = '5193' and $env:DEMO_DB_PORT = '18553' first. Stop with Ctrl+C. Data and temporary keys disappear at shutdown. Use fictional information only.

## What to show in the video

1. Show Build-SAM.cmd running sam validate --lint, sam build and sam local generate-event apigateway http-api-proxy. Show the two built handlers, HTTP test results and DynamoDB Local terminal.
2. Sign in with host@test.local and demo1234. Open Winter friends. Exclude Maya giving to Dev and draw. Reveal time is one minute after startup.
3. In separate tabs sign in as maya, dev, priya and sam at test.local. Show each individual reveal and the organizer's restricted view. Remove Maya and refresh the remaining views. Show the test proving only one other assignment changed in this example.
4. Explain that Node runs the actual SAM build on localhost with AWS SDK v3 and DynamoDB Local. The local adapter inserts fictional identities into a SAM-generated event and simulates KMS with temporary keys. Assignment encryption runs locally. The unlock handler runs every two seconds. No Docker Lambda emulator, hosted Cognito, managed KMS, cloud IAM or live endpoint is claimed. Do not deploy this local-only template. See LOCAL-DEMO.md for details.

## Submission

Use a public repository pointing to the anushree branch. Include a short writeup of the problem, implementation and AWS tools. Credit OpenAI Codex / ChatGPT for coding assistance plus any other tools or libraries used. Verify both team members' student status and submit once per team. Upload a public or unlisted YouTube demo under three minutes and check the link signed out. See [rules](https://www.wemakedevs.org/aws/rules) and [Winter Hacks](https://www.wemakedevs.org/aws/winter).
