'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..');

function run(t, { inputs = {}, mode = '', files = ['my app.pjx'] } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'foxpro test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const file of [...files, 'vfp9.exe']) fs.writeFileSync(path.join(dir, file), 'stale');
  const temp = path.join(dir, 'temp');
  fs.mkdirSync(temp);
  const outputFile = path.join(dir, 'github_output');
  const all = {
    project: 'my app.pjx', type: 'exe', output: '', recompile: 'true', 'fail-on-errors': 'true', foxbin2prg: '',
    'vfp-path': 'vfp9.exe', wine: `${process.execPath} ${path.join(__dirname, 'fake-vfp.js')}`, 'timeout-minutes': '1',
    ...inputs,
  };
  const env = { ...process.env, FAKE_MODE: mode, GITHUB_OUTPUT: outputFile, RUNNER_TEMP: temp };
  for (const [name, value] of Object.entries(all)) env[`INPUT_${name.toUpperCase()}`] = value;
  const result = spawnSync(process.execPath, [path.join(root, 'src/main.js')], { cwd: dir, env, encoding: 'utf8', timeout: 30000 });
  assert.deepStrictEqual(fs.readdirSync(temp), [], 'temporary files are cleaned up');
  return { ...result, dir, outputs: fs.existsSync(outputFile) ? fs.readFileSync(outputFile, 'utf8') : '' };
}

function assertFails(result, pattern) {
  assert.strictEqual(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stdout, pattern);
}

test('builds an exe next to the project by default', (t) => {
  const r = run(t);
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  const exe = path.join(r.dir, 'MY APP.EXE');
  assert.strictEqual(r.outputs, `output-path=${exe}\n`);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(exe)), { type: 'exe', recompile: '1', foxbin2prg: '' });
});

test('creates the output directory and passes options on', (t) => {
  const r = run(t, { inputs: { type: 'mtdll', output: 'dist/x.dll', recompile: 'false' } });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(r.dir, 'dist/X.DLL'))).recompile, '0');
});

test('builds from text sources with FoxBin2Prg', (t) => {
  const r = run(t, { inputs: { project: 'app.pj2', foxbin2prg: 'foxbin2prg.exe' }, files: ['app.pj2', 'foxbin2prg.exe'] });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  assert.match(JSON.parse(fs.readFileSync(path.join(r.dir, 'APP.EXE'))).foxbin2prg, /^Z:\\.*\\foxbin2prg\.exe$/);
});

test('fails on a .err file unless told otherwise', (t) => {
  assertFails(run(t, { mode: 'err-file' }), /Unknown FOO - Undefined[\s\S]*::error::The build produced errors/);
  const tolerant = run(t, { mode: 'err-file', inputs: { 'fail-on-errors': 'false' } });
  assert.strictEqual(tolerant.status, 0, tolerant.stdout);
  assert.match(tolerant.outputs, /error-log=.*my app\.ERR/);
});

test('ignores a stale .err file', (t) => {
  assert.strictEqual(run(t, { files: ['my app.pjx', 'my app.err'] }).status, 0);
});

test('does not mistake a stale exe for a result', (t) => {
  assertFails(run(t, { mode: 'no-output', files: ['my app.pjx', 'my app.exe'] }), /did not create/);
});

test('reports FoxPro exceptions, crashes and hangs', (t) => {
  assertFails(run(t, { mode: 'exception' }), /::error::FoxPro error 1/);
  assertFails(run(t, { mode: 'crash' }), /exited with code 3/);
  assertFails(run(t, { mode: 'hang', inputs: { 'timeout-minutes': '0.02' } }), /invisible dialog/);
});

test('rejects invalid input', (t) => {
  assertFails(run(t, { inputs: { project: '' } }), /"project" is required/);
  assertFails(run(t, { inputs: { project: 'missing.pjx' } }), /Project file not found/);
  assertFails(run(t, { inputs: { type: 'msi' } }), /"type" must be one of/);
  assertFails(run(t, { inputs: { output: 'x.app' } }), /must end in \.exe/);
  assertFails(run(t, { inputs: { recompile: 'yes' } }), /must be true or false/);
  assertFails(run(t, { inputs: { project: 'my app.pj2' } }), /requires the foxbin2prg/);
  assertFails(run(t, { inputs: { 'vfp-path': 'nope.exe' } }), /vfp-path does not exist/);
});
