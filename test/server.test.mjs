import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStaticServer } from '../server.mjs';
import { fetchPublicValorantCatalog } from '../src/core/valorant-api.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('Static Server Security & GitHub Pages Subpath Safety', () => {
  let server;
  let baseUrl;

  before(async () => {
    server = createStaticServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  });

  it('serves index.html, styles.css, and ESM modules with nosniff & CORS headers', async () => {
    const r1 = await fetch(`${baseUrl}/`);
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r1.headers.get('access-control-allow-origin'), '*');
    assert.ok((await r1.text()).includes('OpScout VAL'));

    const r2 = await fetch(`${baseUrl}/src/ui/app.mjs`);
    assert.equal(r2.status, 200);
    assert.ok((r2.headers.get('content-type') || '').includes('javascript'));
  });

  it('blocks path traversal, .git, server.mjs, non-GET methods, and malformed percent encodings', async () => {
    assert.equal((await fetch(`${baseUrl}/..%2fpackage.json`)).status, 403);
    assert.equal((await fetch(`${baseUrl}/.git/config`)).status, 403);
    assert.equal((await fetch(`${baseUrl}/server.mjs`)).status, 403);
    assert.equal((await fetch(`${baseUrl}/package.json`)).status, 403);
    assert.equal((await fetch(`${baseUrl}/%E0%A4%A`)).status, 400);
    assert.equal((await fetch(`${baseUrl}/`, { method: 'POST' })).status, 405);
  });

  it('uses strictly relative ./ paths in index.html for GitHub Pages subpath hosting', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const rootAbs = html.match(/(?:href|src)="\/(?!\/)/g);
    assert.equal(rootAbs, null, `Found root-absolute paths: ${JSON.stringify(rootAbs)}`);
    assert.ok(fs.existsSync(path.join(ROOT, '.nojekyll')));
  });

  it('optionally checks live valorant-api.com catalog when OFFLINE != 1', async () => {
    if (process.env.OFFLINE === '1') return;
    const cat = await fetchPublicValorantCatalog();
    assert.ok(cat.mapCount >= 10);
    assert.ok(cat.agentCount >= 24);
  });
});
