import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { summary } from '../lib/data.mjs';

const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3118'], { stdio: ['ignore', 'pipe', 'pipe'] });
let logs = '';
server.stdout.on('data', data => { logs += data; });
server.stderr.on('data', data => { logs += data; });
const closed = once(server, 'close');
try {
  let response;
  for (let attempt = 0; attempt < 40; attempt++) {
    if (server.exitCode !== null) throw new Error(logs);
    try { response = await fetch('http://127.0.0.1:3118/api/summary'); } catch {}
    if (response) break;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert.ok(response, `Server did not start: ${logs}`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), summary);
  const page = await fetch('http://127.0.0.1:3118/experiments/operations');
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.equal((html.match(/class="value"/g) ?? []).length, 3);
  assert.ok(html.includes('$638.99') && html.includes('0.76%'));
  const filtered = await fetch('http://127.0.0.1:3118/api/summary?service=search&from=2026-10-29&to=2026-10-30');
  const filteredData = await filtered.json();
  assert.equal(filteredData.metrics.spendUsd, 249.62);
  assert.equal(filteredData.metrics.servicesNeedingAttention, 1);
  const filteredPage = await fetch('http://127.0.0.1:3118/experiments/operations?service=search&from=2026-10-29&to=2026-10-30');
  const filteredHtml = await filteredPage.text();
  assert.ok(filteredHtml.includes('$249.62'));
  assert.ok(filteredHtml.includes('search needs attention.'));
  assert.ok(filteredHtml.includes('method="get"'));
  const noMatches = await fetch('http://127.0.0.1:3118/experiments/operations?search=absent');
  assert.ok((await noMatches.text()).includes('No records match these filters.'));
  const invalid = await fetch('http://127.0.0.1:3118/api/summary?from=bad');
  assert.equal(invalid.status, 400);
  assert.equal((await invalid.json()).error, 'Invalid start date: bad');
  const repeated = await fetch('http://127.0.0.1:3118/api/summary?service=search&service=reports');
  assert.equal(repeated.status, 400);
  const raw = await fetch('http://127.0.0.1:3118/service-usage.json');
  assert.equal(raw.status, 200);
  assert.equal((await raw.json()).length, 241);
  console.log('HTTP checks passed: summary equals shared calculation, dashboard renders three numbers, raw source is served.');
} finally {
  if (server.exitCode === null) server.kill('SIGTERM');
  await closed;
}
