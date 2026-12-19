# iCare.Web

Angular client for ICare.Api. Keep the `ICare` and `ICare.Web` workspaces as sibling folders.

## Start development

```powershell
Set-Location D:\SEBL\Projects\GitHub\ICare.Web
npm start
```

The command now starts **both ICare.Api and Angular**. It reads proxy.conf.json, starts the API at its configured HTTP loopback target, waits for a healthy `/api/health` response, then starts Angular on port 4200. A healthy API already running (including one started through Visual Studio) is reused. Ctrl+C stops only the processes the launcher created; an existing API remains running. If either owned process exits, the other is stopped too, so a failed API does not leave a disconnected frontend running.

Alternatively double-click `Start-ICare.cmd` in the updated ICare folder. For a different layout, set `ICARE_API_PROJECT` to the API .csproj path before `npm start`, or pass the Angular folder to `Start-ICare.cmd`.

Stop the old Angular-only server before using the new command. The launcher builds its API into ICare/artifacts/dev-runtime, separate from Visual Studio/IIS Express output, avoiding locked DLL/PDB errors. Restart it to pick up backend code changes. Startup checks report missing SDK/source/dependencies, occupied ports and unhealthy API responses. No additional npm packages are required. On an offline machine retain the existing installed node_modules and the API's offline NuGet feed; the launcher does not install dependencies or alter execution policy. To use another frontend port, run `npm start -- --port 4201`.

Open http://localhost:4200/login. The public diagnostic screen at http://localhost:4200/api-connection can check health without signing in. The Login form posts to `/api/auth/login`; real password verification is pending its established implementation. Home and authorization-log data require an authenticated server session. Oracle/ASMX access still requires the server's private configuration and intranet access.

## Independent API / Visual Studio

```powershell
npm run start:web
```

This runs Angular alone and uses the target in proxy.conf.json. Use it for an independently hosted API or special IIS Express/HTTPS setups. The automatic joint launcher supports HTTP loopback targets only and retains certificate validation. The current proxy target is http://localhost:5100.

## Verify and build

```powershell
npm run test:startup
npm run test:ci
npm run build
```

Startup tests use Node's built-in test runner. Angular tests cover login/session navigation, connection diagnostics, branch/function filters and authorization logs. The production build is emitted to `dist/icare-web/browser`; it is not automatically copied into the API wwwroot.

## Target deployment

The joint launcher is for development. It does not install a Windows service or start after reboot or terminal closure. An unattended target needs the published API managed by the approved IIS/service host, with production `/api` routing configured. The development proxy is not included in the published frontend. Configure HTTPS and the appropriate application base path in the production host.

See the API workspace's `docs/development-startup.md`, `docs/login.md`, `docs/branch-directory.md` and `docs/authorization-logs.md` for the corresponding configuration and stored-procedure contracts. Source transfers do not include development User Secrets or a fresh npm dependency cache.
