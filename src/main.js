'use strict';
// GitHub/Forgejo action entry point. No dependencies, so nothing to bundle or install.
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const isWindows = process.platform === 'win32';
const EXTENSIONS = { exe: '.exe', app: '.app', dll: '.dll', mtdll: '.dll' };

const input = (name) => (process.env[`INPUT_${name.toUpperCase()}`] || '').trim();

function booleanInput(name) {
  const value = input(name).toLowerCase();
  if (value !== 'true' && value !== 'false') throw new Error(`Input "${name}" must be true or false, got "${value}"`);
  return value === 'true';
}

function setOutput(name, value) {
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

function logError(message) {
  const escaped = message.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  console.log(`::error::${escaped}`);
}

const withExtension = (file, ext) => path.join(path.dirname(file), path.parse(file).name + ext);

// FoxPro does not preserve file name case, which matters on Linux.
function findIgnoringCase(file) {
  const dir = path.dirname(file);
  if (!fs.existsSync(dir)) return undefined;
  const wanted = path.basename(file).toLowerCase();
  const match = fs.readdirSync(dir).find((name) => name.toLowerCase() === wanted);
  return match && path.join(dir, match);
}

// Wine maps the Unix root directory to drive Z: by default.
const toFoxProPath = (file) => (isWindows ? file : `Z:${file.replace(/\//g, '\\')}`);

function findVfp() {
  const configured = input('vfp-path');
  if (configured) {
    const file = path.resolve(configured);
    if (!fs.existsSync(file)) throw new Error(`vfp-path does not exist: ${file}`);
    return file;
  }
  const roots = isWindows
    ? [process.env['ProgramFiles(x86)'], process.env.ProgramFiles]
    : ['Program Files (x86)', 'Program Files'].map((dir) =>
        path.join(process.env.WINEPREFIX || path.join(os.homedir(), '.wine'), 'drive_c', dir));
  const candidates = roots.filter(Boolean).map((root) => path.join(root, 'Microsoft Visual FoxPro 9', 'vfp9.exe'));
  const found = candidates.map(findIgnoringCase).find(Boolean);
  if (!found) {
    throw new Error(`vfp9.exe not found (looked in: ${candidates.join(', ')}). ` +
      'Visual FoxPro 9 must be installed on the runner; set vfp-path if it is somewhere else.');
  }
  return found;
}

function kill(child) {
  if (isWindows) {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F']);
  } else {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
  }
}

function runFoxPro(vfp, workDir, env, timeoutMinutes) {
  // -T: no splash screen, -C: config file (relative, so that spaces need no quoting)
  const vfpArgs = ['-T', '-Cconfig.fpw'];
  const [command, ...args] = isWindows ? [vfp, ...vfpArgs] : [...input('wine').split(/\s+/), vfp, ...vfpArgs];
  if (!command) throw new Error('Input "wine" must not be empty on non-Windows runners');

  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: workDir,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'inherit', 'inherit'],
      detached: !isWindows, // own process group, so that a timeout also kills wrappers like xvfb-run
    });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      kill(child);
    }, timeoutMinutes * 60000);
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(new Error(`Could not start ${command}: ${error.message}`));
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      if (timedOut) {
        reject(new Error(`FoxPro did not finish within ${timeoutMinutes} minutes and was killed. It is most likely ` +
          'waiting in an invisible dialog, e.g. "Locate file" for a missing project file. ' +
          'Building the same checkout once in the IDE on the runner shows the dialog.'));
      } else {
        resolve(code);
      }
    });
  });
}

async function main() {
  if (!input('project')) throw new Error('Input "project" is required');
  const type = input('type').toLowerCase();
  if (!Object.hasOwn(EXTENSIONS, type)) throw new Error(`Input "type" must be one of ${Object.keys(EXTENSIONS).join(', ')}, got "${type}"`);
  const recompile = booleanInput('recompile');
  const failOnErrors = booleanInput('fail-on-errors');
  const timeoutMinutes = Number(input('timeout-minutes'));
  // setTimeout cannot wait longer than 2^31 ms
  if (!(timeoutMinutes > 0 && timeoutMinutes <= 35000)) throw new Error('Input "timeout-minutes" must be between 0 and 35000');

  const requested = path.resolve(input('project'));
  if (!['.pjx', '.pj2'].includes(path.extname(requested).toLowerCase())) {
    throw new Error('Input "project" must be a .pjx or .pj2 file');
  }
  const foxBin2Prg = input('foxbin2prg') && path.resolve(input('foxbin2prg'));
  if (foxBin2Prg && !fs.existsSync(foxBin2Prg)) throw new Error(`foxbin2prg does not exist: ${foxBin2Prg}`);
  if (!foxBin2Prg && path.extname(requested).toLowerCase() === '.pj2') {
    throw new Error('Building from a .pj2 file requires the foxbin2prg input');
  }
  const source = withExtension(requested, foxBin2Prg ? '.pj2' : '.pjx');
  if (!findIgnoringCase(source)) throw new Error(`Project file not found: ${source}`);

  const project = withExtension(requested, '.pjx');
  const output = input('output') ? path.resolve(input('output')) : withExtension(project, EXTENSIONS[type]);
  if (path.extname(output).toLowerCase() !== EXTENSIONS[type]) {
    throw new Error(`Input "output" must end in ${EXTENSIONS[type]} for type ${type}`);
  }
  const errorLog = withExtension(project, '.err');
  const vfp = findVfp();

  // Leftovers of an earlier build must not be mistaken for the result of this one.
  for (const file of [output, errorLog].map(findIgnoringCase).filter(Boolean)) fs.rmSync(file);
  fs.mkdirSync(path.dirname(output), { recursive: true });

  const workDir = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'foxpro-build-'));
  let result;
  try {
    const program = path.join(workDir, 'build.prg');
    const resultFile = path.join(workDir, 'result.txt');
    fs.copyFileSync(path.join(__dirname, 'build.prg'), program);
    fs.writeFileSync(path.join(workDir, 'config.fpw'),
      ['SCREEN=OFF', 'RESOURCE=OFF', 'SAFETY=OFF', 'TALK=OFF', `COMMAND=DO "${toFoxProPath(program)}"`, ''].join('\r\n'));

    console.log(`Building ${output} from ${source} with ${vfp}`);
    const exitCode = await runFoxPro(vfp, workDir, {
      FOXPRO_BUILD_PROJECT: toFoxProPath(project),
      FOXPRO_BUILD_OUTPUT: toFoxProPath(output),
      FOXPRO_BUILD_TYPE: type,
      FOXPRO_BUILD_RECOMPILE: recompile ? '1' : '0',
      FOXPRO_BUILD_FOXBIN2PRG: foxBin2Prg ? toFoxProPath(foxBin2Prg) : '',
      FOXPRO_BUILD_RESULT: toFoxProPath(resultFile),
    }, timeoutMinutes);
    if (!fs.existsSync(resultFile)) throw new Error(`FoxPro exited with code ${exitCode} before reporting a result`);
    result = fs.readFileSync(resultFile, 'latin1').trim();
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }

  const actualErrorLog = findIgnoringCase(errorLog);
  if (actualErrorLog) {
    setOutput('error-log', actualErrorLog);
    console.log(`${path.basename(actualErrorLog)}:\n${fs.readFileSync(actualErrorLog, 'latin1').trim()}`);
  }
  if (result !== 'OK') throw new Error(result);
  const actualOutput = findIgnoringCase(output);
  if (!actualOutput) throw new Error(`FoxPro reported success but did not create ${output}`);
  setOutput('output-path', actualOutput);
  if (actualErrorLog && failOnErrors) {
    throw new Error(`The build produced errors, see the contents of ${path.basename(actualErrorLog)} above`);
  }
  console.log(`Built ${actualOutput} (${fs.statSync(actualOutput).size} bytes)`);
}

main().catch((error) => {
  logError(error.message);
  process.exitCode = 1;
});
