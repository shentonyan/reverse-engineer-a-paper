import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function request(port, requestPath) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: requestPath }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, body, headers: res.headers }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('static server stays inside the repository and rejects malformed paths', async (t) => {
  const probe = fs.mkdtempSync(path.join(path.dirname(ROOT), path.basename(ROOT) + '-test-'));
  fs.writeFileSync(path.join(probe, 'secret.txt'), 'secret');
  const server = await serve(0);
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(probe, { recursive: true, force: true });
  });
  const port = server.address().port;

  const home = await request(port, '/');
  assert.equal(home.status, 200);
  assert.match(home.headers['content-type'], /^text\/html/);
  assert.match(home.body, /Reverse-Engineer a Paper/);

  const encodedProbe = encodeURIComponent(path.basename(probe));
  for (const separator of ['%2f', '%5c']) {
    const escaped = await request(port, `/%2e%2e${separator}${encodedProbe}${separator}secret.txt`);
    assert.equal(escaped.status, 404);
    assert.notEqual(escaped.body, 'secret');
  }

  for (const malformed of ['/%', '/%00']) {
    const rejected = await request(port, malformed);
    assert.equal(rejected.status, 400);
    assert.equal(rejected.body, 'bad request');
  }

  const stillServing = await request(port, '/index.html');
  assert.equal(stillServing.status, 200);
});
