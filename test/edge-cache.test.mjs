import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchTextEdge } from '../dist/worker.js';
import { WORLDBANK_USER_AGENT } from '../dist/fetch-node.js';

async function withUpstream(status, fn) {
  const real = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url, init) => {
    seen.push({ url: String(url), cf: init?.cf, headers: init?.headers });
    return new Response(status === 200 ? '[{"total":1},[]]' : 'upstream error', { status });
  };
  try {
    await fn();
  } finally {
    globalThis.fetch = real;
  }
  return seen;
}

function assertOnly2xxCached(cf, ttl) {
  assert.ok(cf, 'edge fetch passes cf cache options');
  assert.equal(cf.cacheTtl, undefined, 'cf.cacheTtl caches every status including errors');
  assert.deepEqual(cf.cacheTtlByStatus, { '200-299': ttl, '300-599': 0 });
}

test('edge cache: 2xx answer is cached for requested TTL with compliant User-Agent', async () => {
  let body;
  const seen = await withUpstream(200, async () => {
    body = await fetchTextEdge('https://api.worldbank.org/v2/country/US?format=json', { cacheTtl: 3600 });
  });
  assert.equal(body, '[{"total":1},[]]');
  assert.equal(seen.length, 1);
  assertOnly2xxCached(seen[0].cf, 3600);
  assert.equal(seen[0].headers['User-Agent'], WORLDBANK_USER_AGENT);
  assert.equal(WORLDBANK_USER_AGENT, 'McpStamp-WorldBank/1.0 (support@zovo.one)');
});

test('edge cache: upstream 403, 404, and 503 errors are never cached', async () => {
  for (const status of [403, 404, 503]) {
    const seen = await withUpstream(status, async () => {
      await assert.rejects(
        fetchTextEdge(`https://api.worldbank.org/v2/country/US?test=${status}`, { cacheTtl: 3600 }),
        new RegExp(`HTTP ${status}`)
      );
    });
    assert.ok(seen.length >= 1);
    for (const s of seen) assertOnly2xxCached(s.cf, 3600);
  }
});
