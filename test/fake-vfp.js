'use strict';
// Stand-in for "wine vfp9.exe": VFP is proprietary, so tests can only check everything around it.
const fs = require('node:fs');
const env = process.env;
const unix = (file) => file.replace(/^Z:/, '').replace(/\\/g, '/');
const assert = require('node:assert');

assert.deepStrictEqual(process.argv.slice(3), ['-T', '-Cconfig.fpw']);
const program = /^COMMAND=DO "(.*)"\r$/m.exec(fs.readFileSync('config.fpw', 'latin1'))[1];
assert.ok(fs.existsSync(unix(program)));

const mode = env.FAKE_MODE;
const project = unix(env.FOXPRO_BUILD_PROJECT);
if (mode === 'hang') {
  setInterval(() => {}, 1000);
} else if (mode === 'crash') {
  process.exitCode = 3;
} else {
  if (mode !== 'no-output' && mode !== 'exception') {
    // Upper case name: FoxPro does not preserve case
    const out = unix(env.FOXPRO_BUILD_OUTPUT);
    fs.writeFileSync(out.replace(/[^/]*$/, (name) => name.toUpperCase()), JSON.stringify({
      type: env.FOXPRO_BUILD_TYPE, recompile: env.FOXPRO_BUILD_RECOMPILE, foxbin2prg: env.FOXPRO_BUILD_FOXBIN2PRG,
    }));
  }
  if (mode === 'err-file') fs.writeFileSync(project.replace(/pjx$/, 'ERR'), 'Unknown FOO - Undefined');
  fs.writeFileSync(unix(env.FOXPRO_BUILD_RESULT), mode === 'exception' ? 'FoxPro error 1: File does not exist.' : 'OK');
}
