@echo off
setlocal
cd /d "%~dp0"
set "PATH=%CD%\node_modules\.bin;%PATH%"
set "NODE_PATH=%CD%\node_modules;%NODE_PATH%"
set "SAM_CLI_TELEMETRY=0"
set "__SAM_CLI_APP_DIR=%CD%\node_modules\.cache\sam-settings"
set "AWS_DEFAULT_REGION=ap-south-1"
set "AWS_EC2_METADATA_DISABLED=true"
set "AWS_ACCESS_KEY_ID=localDemo"
set "AWS_SECRET_ACCESS_KEY=localDemo"
set "AWS_SESSION_TOKEN="
set "AWS_PROFILE="
set "AWS_ENDPOINT_URL=http://127.0.0.1:1"
set "OUT=node_modules\.cache\santa-sam"
where sam >nul 2>nul
if errorlevel 1 (
  if exist "%~dp0..\sam\Scripts\sam.exe" (
    set "PATH=%~dp0..\sam\Scripts;%PATH%"
  ) else (
    echo Install AWS SAM CLI or follow SAM-LOCAL.md to set up a virtual environment.
    exit /b 1
  )
)
call sam --version || exit /b 1
call sam validate --lint -t sam-local.yaml || exit /b 1
call sam build -t sam-local.yaml -b "%OUT%" --no-cached || exit /b 1
call sam local generate-event apigateway http-api-proxy --method POST --path exchange > "%OUT%\event.json" || exit /b 1
echo SAM HTTP API event and both handlers are ready.
exit /b 0
