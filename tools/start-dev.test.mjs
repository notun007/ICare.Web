import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { superviseApi, getApiOrigin, probeHealth, waitForApi, portInUse, getWebOptions } from './start-dev.mjs';

async function withHealthServer(handler, check) {
  const server = createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  try { await check(origin); }
  finally { await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }); }
}

test('reads the API origin from the same proxy configuration Angular uses', () => {
  assert.equal(getApiOrigin({ '/api/**': { target: 'http://localhost:5100/' } }), 'http://localhost:5100');
  for (const target of ['http://example.com', 'http://localhost:5100/api', 'http://user:password@localhost:5100', 'http://localhost:5100?x=1'])
    assert.throws(() => getApiOrigin({ '/api/**': { target } }));
  assert.throws(() => getApiOrigin({}));
});

test('supports an explicit Angular port without duplicate CLI flags', () => {
  assert.deepEqual(getWebOptions([]), { port: 4200, forwarded: [] });
  assert.deepEqual(getWebOptions(['--host', '127.0.0.1', '--port', '4201']), { port: 4201, forwarded: ['--host', '127.0.0.1'] });
  assert.deepEqual(getWebOptions(['--port=4202']), { port: 4202, forwarded: [] });
  for (const args of [['--port'], ['--port', '0'], ['--port=65536'], ['--port=abc']]) assert.throws(() => getWebOptions(args));
});

test('accepts only a healthy ICare.Api, without relying on port availability alone', async () => {
  await withHealthServer((request, response) => {
    assert.equal(request.url, '/api/health');
    response.setHeader('Content-Type', 'application/json'); response.end(JSON.stringify({ service: 'ICare.Api', status: 'Healthy' }));
  }, async origin => {
    assert.equal((await probeHealth(origin)).healthy, true);
    assert.equal(await portInUse('127.0.0.1', Number(new URL(origin).port)), true);
  });
});

test('rejects a frontend HTML response and an unhealthy API', async () => {
  for (const body of ['<html>Angular</html>', '{"service":"ICare.Api","status":"Unhealthy"}', '{"service":"Other.Api","status":"Healthy"}']) {
    await withHealthServer((_, response) => response.end(body), async origin => {
      const result = await probeHealth(origin); assert.equal(result.healthy, false); assert.equal(result.reachable, true);
    });
  }
});

test('does not follow a redirect and treat a different endpoint as healthy', async () => {
  await withHealthServer((_, response) => { response.writeHead(302, { Location: '/login' }); response.end(); }, async origin => {
    assert.deepEqual(await probeHealth(origin), { healthy: false, reachable: true, reason: 'HTTP 302' });
  });
});

test('waits for readiness before allowing frontend startup', async () => {
  let checks = 0;
  await withHealthServer((_, response) => {
    if (++checks < 3) { response.writeHead(503); response.end(); }
    else response.end('{"service":"ICare.Api","status":"Healthy"}');
  }, async origin => { await waitForApi(origin, { timeoutMs: 2000, intervalMs: 10 }); assert.equal(checks, 3); });
});

test('stops waiting when API startup fails or exceeds its timeout', async () => {
  await assert.rejects(waitForApi('http://127.0.0.1:1', { hasExited: () => true }), /exited before/);
  await withHealthServer((_, response) => { response.writeHead(500); response.end(); }, async origin => {
    await assert.rejects(waitForApi(origin, { timeoutMs: 100, intervalMs: 10 }), /Angular was not started/);
  });
});

test('recovers a reused API and then a launcher-owned API without duplicates', async () => {
  const server = createServer((req, res) => res.end(JSON.stringify({ service: 'ICare.Api', status: 'Healthy' })));
  const listen = port => server.listen(port, '127.0.0.1');
  const close = () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
  listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  const port = server.address().port;
  const launches = [];
  const stop = await superviseApi('http://127.0.0.1:' + port, () => {
    listen(port);
    const child = { exitCode: null, signalCode: null };
    launches.push(child);
    return child;
  }, 30);
  try {
    assert.equal(launches.length, 0);
    for (let i = 1; i <= 2; i++) {
      await close();
      if (launches.length) launches.at(-1).exitCode = 1;
      for (let n = 0; n < 100 && launches.length < i; n++)
        await new Promise(resolve => setTimeout(resolve, 25));
      await new Promise(resolve => setTimeout(resolve, 120));
      assert.equal(launches.length, i);
    }
  } finally {
    stop();
    await close();
  }
});

test('leaves an occupied port alone', async () => {
  await withHealthServer((req, res) => res.end('other service'), async origin => {
    await assert.rejects(superviseApi(origin, () => assert.fail('unexpected launch')), /occupied/);
  });
});
