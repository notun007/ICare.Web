# iCare.Web

Angular client for the separate ICare.Api application. Angular 21 LTS supports the installed Node.js 24.11 runtime. Use the workspace-local CLI through npm scripts.

## Run locally

Start the API first in a separate PowerShell terminal:

```powershell
Set-Location D:\SEBL\Projects\GitHub\ICare
dotnet run --project src/ICare.Api --launch-profile sample
```

Then start this application:

```powershell
Set-Location D:\SEBL\Projects\GitHub\ICare.Web
npm ci
npm start
```

Open http://localhost:4200/authorization-logs and select **Load records**. The sample profile returns three clearly labeled fictional records without connecting to Oracle. For real database access use the http/https profile with AuthorizationLogs:UseSampleData=false. The development proxy forwards `/api/**` to the API on http://localhost:5100. This is local development traffic only. Production should use HTTPS and route `/api` to the API on the same origin.

The authorization log screen calls GET /api/authorization-logs with five editable filters. It shows all 23 columns with horizontal scrolling, local search/sort/paging, full record details, cancellation and empty/error states. The existing connection-check page remains at /health and does not access Oracle. Authentication must be integrated with the destination application before exposing real logs. Oracle credentials belong only on the API server; never put them in Angular configuration or browser code.

## Verify and build

```powershell
npm run test:ci
npm run build
```

Ten tests cover API health and the authorization grid, including filter validation, parameter requests, all columns, safe text rendering, search, sorting, paging, full details, cancellation and sanitized failures. Production output is written to `dist/icare-web/browser`. It is not automatically copied into the separate API project's `wwwroot`. Configure your web host with SPA fallback to `index.html`, while forwarding `/api` routes to the API.

Dependencies are pinned by package-lock.json; use `npm ci` for subsequent installations. No software installation, database migration, IIS deployment, or cloud deployment is performed by this project.

## Validation and dependency review

Validated during initial setup:

- Production Angular build succeeded.
- The original three connection-page tests passed; the feature suite now has ten total Angular tests.
- The browser displayed Connected / Healthy through the development proxy, with no browser warnings or errors.
- `npm audit --omit=dev` reported zero vulnerabilities.

The full development dependency audit reported 16 findings (15 moderate, one high), including Angular CLI/build transitive packages. A compatible `npm audit fix --ignore-scripts` did not resolve these findings. No forced major upgrades or unverified dependency overrides were applied. Review and update the build toolchain before production delivery; the newest Angular major requires a newer Node.js version than this machine currently has. These findings are in development tooling, not the browser runtime dependency set. Re-run the audit when updating dependencies.

## Connection unavailable

Keep the API running using the `http` launch profile on port 5100 while testing Angular. In Visual Studio select **http** or **https** for ICare.Api; the IIS Express profile uses different ports. Health checks are available directly at http://localhost:5100/api/health.

The Angular workspace configures the development proxy for both `ng serve` and `npm start`. Restart an already-running Angular development server after changing angular.json or proxy.conf.json. At http://localhost:4200/api/health the response must be JSON with service ICare.Api, not the Angular index.html page. Then open /health and click Check connection.


## Moving to the database-connected server

See D:\SEBL\Projects\GitHub\ICare\docs\authorization-logs.md for the procedure contract, deployment/configuration steps and date/type assumptions. Keep Oracle credentials on the API server. Set sample mode false on the destination and verify the returned isSampleData value is false. Grid paging/search/sorting are client-side over the fetched rows; the API default is at most 1000 rows, and the procedure must implement paging for larger datasets.

## Current API address

The Angular development proxy currently forwards /api/** to https://localhost:44312, the IIS Express HTTPS binding. Start ICare.Api with the IIS Express profile and restart npm start after proxy configuration changes. The development server must trust the API's localhost certificate; TLS certificate validation remains enabled. The proxy's address refers to the machine running the Angular development server. Production deployments still require their own /api routing configuration.

## Branch dropdown

Branch ID now loads its options from GET /api/branches, proxied through the API. The API calls the supplied ASMX method with pName_Value_List=5. See the API's docs/branch-directory.md for configuration. The list displays ID — branch name and submits only the ID. Real branch access needs intranet connectivity from the API server, not public internet. A failed/empty list prevents log loading and displays an appropriate retry/empty message. The existing IIS Express proxy remains https://localhost:44312 with certificate validation enabled.

For the offline target, copy/merge the updated source into the existing ICare.Web workspace and retain its installed node_modules. This feature adds no npm packages. The Angular source ZIP excludes node_modules; it is not a fresh offline dependency installation bundle. Restart the API and Angular after copying the updated code.

Validated: 13 Angular tests and a production build; browser selection/submission and Reset were checked with a separate sample API. Desktop and 390px layouts were inspected without page horizontal overflow, and no browser warnings/errors appeared. No live ASMX service request was made during development.
