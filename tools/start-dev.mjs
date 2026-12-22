import { spawn, spawnSync } from 'node:child_process';
import { readFile, access } from 'node:fs/promises';
import { createConnection } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function getApiOrigin(proxy) {
  const target = proxy['/api/**']?.target;
  let url;
  try { url = new URL(target); } catch { throw new Error('Set /api/**.target in proxy.conf.json to the local API URL.'); }
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      || url.username || url.password || url.search || url.hash || url.pathname !== '/')
    throw new Error('Automatic API startup requires an HTTP loopback target, such as http://localhost:5100. For an independently hosted API use npm run start:web.');
  return url.origin;
}

export async function probeHealth(origin, timeoutMs = 2000) {
  try {
    const response = await fetch(`${origin}/api/health`, { signal: AbortSignal.timeout(timeoutMs), redirect: 'manual' });
    if (!response.ok) return { healthy: false, reachable: true, reason: `HTTP ${response.status}` };
    let body;
    try { body = await response.json(); } catch { return { healthy: false, reachable: true, reason: 'Invalid health JSON' }; }
    return body?.service === 'ICare.Api' && body?.status === 'Healthy'
      ? { healthy: true, reachable: true, reason: 'Healthy' }
      : { healthy: false, reachable: true, reason: 'The response is not a healthy ICare.Api service' };
  } catch { return { healthy: false, reachable: false, reason: 'No readable health response' }; }
}

export async function waitForApi(origin, { timeoutMs = 120_000, intervalMs = 500, hasExited = () => false } = {}) {
  const deadline = Date.now() + timeoutMs;
  let result;
  while (Date.now() < deadline) {
    if (hasExited()) throw new Error('ICare.Api exited before it became healthy. Fix the API startup error shown above.');
    result = await probeHealth(origin, Math.min(2000, Math.max(1, deadline - Date.now())));
    if (result.healthy) return;
    await delay(Math.min(intervalMs, Math.max(0, deadline - Date.now())));
  }
  throw new Error(`ICare.Api did not become healthy within ${Math.round(timeoutMs / 1000)} seconds (${result?.reason ?? 'no response'}). Angular was not started. Check the API output above.`);
}

export function portInUse(host, port) {
  return new Promise(resolveResult => {
    const socket = createConnection({ host, port });
    const finish = inUse => { socket.destroy(); resolveResult(inUse); };
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
    socket.setTimeout(1500, () => finish(true)); // Be conservative when availability is uncertain.
  });
}

export function getWebOptions(args) {
  let port = '4200';
  const forwarded = [];
  for (let index = 0; index < args.length; index++) {
    if (args[index] === '--port') port = args[++index];
    else if (args[index].startsWith('--port=')) port = args[index].slice(7);
    else forwarded.push(args[index]);
  }
  if (!/^\d+$/.test(port ?? '') || Number(port) < 1 || Number(port) > 65535)
    throw new Error('Supply a valid Angular --port from 1 to 65535.');
  return { port: Number(port), forwarded };
}

function stopOwnedChild(child) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === 'win32') {
    // dotnet run creates an ICare.Api child. Stop only the process tree created by this launcher.
    spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  } else child.kill('SIGTERM');
}

async function launchApi(apiOrigin, start) {
  const apiProject = process.env.ICARE_API_PROJECT
    ? resolve(process.env.ICARE_API_PROJECT)
    : resolve(webRoot, '../ICare/src/ICare.Api/ICare.Api.csproj');
  try { await access(apiProject); } catch { throw new Error(`API project not found at ${apiProject}. Keep ICare and ICare.Web as sibling folders or set ICARE_API_PROJECT to the API .csproj path.`); }
  const sdk = spawnSync('dotnet', ['--version'], { cwd: dirname(apiProject), encoding: 'utf8', windowsHide: true });
  if (sdk.error || sdk.status !== 0 || !/^10\./.test(sdk.stdout?.trim() ?? ''))
    throw new Error('A compatible .NET 10 SDK is required to start ICare.Api. Check dotnet --version in the API folder.');
  console.log(`[iCare] Starting ICare.Api at ${apiOrigin} and waiting for /api/health…`);
  const apiRoot = resolve(dirname(apiProject), '../..');
  return start('dotnet', ['run', '--project', apiProject, '--artifacts-path', resolve(apiRoot, 'artifacts/dev-runtime'),
    '--launch-profile', 'http', '--urls', apiOrigin], apiRoot, 'ICare.Api');
}

export async function superviseApi(apiOrigin, launch, intervalMs = 5000) {
  const apiUrl = new URL(apiOrigin);
  let api;
  async function ensureApi() {
    const existing = await probeHealth(apiOrigin);
    if (existing.healthy) return;
    if (api && api.exitCode === null && api.signalCode === null) return;
    if (existing.reachable || await portInUse(apiUrl.hostname.replace(/^\[|\]$/g, ''), Number(apiUrl.port || 80)))
      throw new Error(apiOrigin + ' is occupied but does not report a healthy ICare.Api. Check that server.');
    api = await launch(apiOrigin);
    await waitForApi(apiOrigin, { hasExited: () => api.exitCode !== null || api.signalCode !== null });
  }

  await ensureApi();
  console.log('[iCare] API is healthy. Monitoring ' + apiOrigin);
  let timer;
  let failures = 0;
  let stopped = false;
  async function check() {
    try {
      await ensureApi();
      failures = 0;
    } catch (error) {
      console.error('[iCare] ' + error.message);
      failures++;
    }
    if (!stopped) schedule();
  }
  function schedule() {
    timer = setTimeout(check, Math.min(60000, intervalMs * 2 ** failures));
    timer.unref();
  }
  schedule();
  return () => { stopped = true; clearTimeout(timer); };
}

export async function runDevelopment({ apiOnly = false } = {}) {

  const children = [];
  let stopping = false;
  const cleanup = () => { for (const child of [...children].reverse()) stopOwnedChild(child); };
  const shutdown = code => {
    if (stopping) return;
    stopping = true; cleanup(); process.exit(code);
  };
  process.once('SIGINT', () => shutdown(0));
  process.once('SIGTERM', () => shutdown(0));
  process.once('exit', cleanup);
  const start = (command, args, cwd, name) => {
    const child = spawn(command, args, { cwd, stdio: 'inherit', windowsHide: true });
    children.push(child);
    child.once('error', error => { console.error(`[iCare] Could not start ${name}: ${error.message}`); shutdown(1); });
    child.once('exit', (code, signal) => {
      children.splice(children.indexOf(child), 1);
      if (!stopping && name === 'ICare.Api') {
        console.warn('[iCare] API stopped (' + (signal ?? code) + '). Checking for recovery.');
        return;
      }
      if (!stopping) {
        console.error(`[iCare] ${name} stopped (${signal ?? code}). Stopping the development workspace to avoid a disconnected frontend.`);
        shutdown(code === 0 ? 0 : 1);
      }
    });
    return child;
  };

  try {
    const proxy = JSON.parse(await readFile(resolve(webRoot, 'proxy.conf.json'), 'utf8'));
    const apiOrigin = getApiOrigin(proxy);
    if (apiOnly) return await superviseApi(apiOrigin, origin => launchApi(origin, start));
    const web = getWebOptions(process.argv.slice(2));
    const angularCli = resolve(webRoot, 'node_modules/@angular/cli/bin/ng.js');
    try { await access(angularCli); } catch { throw new Error('Angular dependencies are missing. Run npm ci in ICare.Web before starting.'); }
    if (await portInUse('localhost', web.port)) throw new Error(`Port ${web.port} is already in use. Stop the existing Angular server, then run npm start again, or choose --port with a different port.`);

    await superviseApi(apiOrigin, origin => launchApi(origin, start));

    console.log(`[iCare] Open http://localhost:${web.port}/login or http://localhost:${web.port}/api-connection. Press Ctrl+C to stop this workspace.`);
    start(process.execPath, [angularCli, 'serve', '--port', String(web.port), '--proxy-config', 'proxy.conf.json', ...web.forwarded], webRoot, 'Angular');
  } catch (error) { console.error(`[iCare] ${error.message}`); shutdown(1); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await runDevelopment();
