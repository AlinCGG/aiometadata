// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

test('build info identifies the installed commit without Git or a network connection', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiometadata-revision-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = name => path.join(dir, name);
  for (const name of ['scripts', 'addon/lib', '.git/refs/heads']) {
    fs.mkdirSync(file(name), { recursive: true });
  }
  fs.writeFileSync(file('package.json'), JSON.stringify({ name: 'test', version: '1.2.3' }));
  fs.copyFileSync(path.resolve(__dirname, '../scripts/generate-build-info.js'), file('scripts/generate-build-info.js'));
  const read = (override = '') => {
    execFileSync(process.execPath, ['scripts/generate-build-info.js'], {
      cwd: dir, env: { ...process.env, PATH: '', GIT_COMMIT: override },
    });
    const output = file('addon/lib/buildInfo.js');
    delete require.cache[output];
    const build = require(output);
    assert.equal(build.version, '1.2.3');
    return build.commit;
  };
  const sha = 'a'.repeat(40);
  const other = 'b'.repeat(40);
  assert.equal(read('invalid'), null);
  assert.equal(read(sha), sha);
  fs.writeFileSync(file('.git/HEAD'), other + '\n');
  assert.equal(read(), other);
  fs.writeFileSync(file('.git/HEAD'), 'ref: refs/heads/randomize-entire-catalog\n');
  fs.writeFileSync(file('.git/packed-refs'), sha + ' refs/heads/randomize-entire-catalog\n');
  assert.equal(read(), sha);
  fs.writeFileSync(file('.git/refs/heads/randomize-entire-catalog'), other + '\n');
  assert.equal(read(), other);
  assert.equal(read(sha), sha);
});
