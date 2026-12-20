@echo off
setlocal
cd /d "%~dp0"
if not defined DEMO_DB_DIR set "DEMO_DB_DIR=%LOCALAPPDATA%\SantaGraphDemo\dynamo"
if not defined LOCALAPPDATA exit /b 1
if not exist "%DEMO_DB_DIR%\DynamoDBLocal.jar" (
  echo Downloading free DynamoDB Local from AWS and checking SHA-256...
  powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop'; $p=$env:DEMO_DB_DIR; New-Item -ItemType Directory -Force $p | Out-Null; $z=$p+'.zip'; curl.exe -fSL 'https://s3.us-west-2.amazonaws.com/dynamodb-local/dynamodb_local_latest.zip' -o $z; if($LASTEXITCODE -or (Get-FileHash $z).Hash -ne 'A3CB28740EA3875A7B0E14CFB13CED686F36CE27BC00F13F8A7D72DDEEE6C9B1'){throw 'Download changed or failed. Check the official checksum.'}; Expand-Archive -LiteralPath $z -DestinationPath $p -Force"
  if errorlevel 1 goto fail
)
if not exist "node_modules\tsx" (
  echo Installing project dependencies...
  call npm.cmd install --ignore-scripts --no-audit --no-fund
  if errorlevel 1 goto fail
)
if /i "%~1"=="--sam" (
  call Build-SAM.cmd
  if errorlevel 1 goto fail
)
if exist "C:\Program Files\Java\jdk-25\bin\java.exe" set "DEMO_JAVA=C:\Program Files\Java\jdk-25\bin\java.exe"
node --import tsx local-demo.mjs %*
if errorlevel 1 goto fail
exit /b 0
:fail
echo Check Node 22+, Java 17+, internet access for first setup and available ports 5173 and 18547.
pause
exit /b 1
