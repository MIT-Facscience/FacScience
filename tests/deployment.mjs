import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const workflow = await readFile(new URL('../.github/workflows/action.yml', import.meta.url), 'utf8');
assert(!workflow.includes('rm -rf /var/www/facscience/*'));
assert(workflow.includes('cancel-in-progress: false'));
const directory = await mkdtemp(path.join(tmpdir(), 'facscience-deployment-'));
try {
  const live = path.join(directory, 'live');
  const release = path.join(live, '.deployments', 'release');
  const tools = path.join(directory, 'tools');
  for (const folder of [live + '/assets', release + '/assets', release + '/admission', tools]) await mkdir(folder, { recursive: true });
  await writeFile(live + '/index.html', '<html>previous version</html>');
  await writeFile(live + '/assets/previous.js', 'previous open tab');
  await writeFile(release + '/index.html', '<html>new version</html>');
  await writeFile(release + '/admission/inscription.html', '<html>new registration</html>');
  await writeFile(release + '/assets/new.js', 'new application');
  const script = workflow.split('          script: |')[1]
    .replace(/^ {12}/gm, '')
    .replace(/\/var\/www\/facscience\/\.deployments\/[^"\n]+/g, release)
    .replaceAll('/var/www/facscience', live);
  assert.equal(spawnSync('bash', ['-n'], { input: script }).status, 0);
  await writeFile(tools + '/cp', ['#!/bin/sh', 'exit 42', ''].join('\n'), { mode: 0o755 });
  const failure = spawnSync('bash', ['-c', script], { env: { ...process.env, PATH: tools + ':' + process.env.PATH } });
  assert.equal(failure.status, 42);
  assert.equal(await readFile(live + '/index.html', 'utf8'), '<html>previous version</html>');
  const success = spawnSync('bash', ['-c', script]);
  assert.equal(success.status, 0, success.stderr.toString());
  assert.equal(await readFile(live + '/index.html', 'utf8'), '<html>new version</html>');
  assert.equal(await readFile(live + '/admission/inscription.html', 'utf8'), '<html>new registration</html>');
  assert.equal(await readFile(live + '/assets/new.js', 'utf8'), 'new application');
  assert.equal(await readFile(live + '/assets/previous.js', 'utf8'), 'previous open tab');
  await assert.rejects(readFile(release + '/index.html'), { code: 'ENOENT' });
  console.log('PASS: upload failure preserves live HTML; successful publication retains assets for open tabs and cleans its staging directory');
} finally {
  await rm(directory, { recursive: true, force: true });
}
