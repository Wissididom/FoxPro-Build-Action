# FoxPro Build Action

Builds a Visual FoxPro 9 project into an EXE, APP or DLL on GitHub Actions and Forgejo Actions, without
anyone clicking through the IDE.

It starts `vfp9.exe` hidden (`SCREEN=OFF`) and runs FoxPro's own
[`BUILD EXE ... FROM ... RECOMPILE`](https://learn.microsoft.com/en-us/previous-versions/33yzk8kb(v=vs.90))
command, or its APP/DLL equivalent. The IDE window is not needed, but **the FoxPro installation is**: there is no
separate compiler.

> **Not tested with a real FoxPro yet.** I don't have a licensed Visual FoxPro at home, so I could not try an actual
> build. The automated tests use a stand-in for `vfp9.exe` and only cover the logic around it. If you try the action
> with a real installation, please open an issue and tell me whether it worked.

## Requirements

- A licensed **Visual FoxPro 9** (SP2 recommended). This action neither contains nor downloads it. Either
  - install it on a **self-hosted runner** and start it once interactively with the runner's user account, or
  - keep it in your own **private** source repository, see [below](#keeping-foxpro-in-your-private-repository).
- Every file the project references must be in the checkout or at the same path on the runner.

| Runner | Notes |
| --- | --- |
| GitHub, Windows | Self-hosted runner with FoxPro installed. Recommended. |
| GitHub, `windows-latest` | Only with FoxPro in your private repository. |
| Forgejo, Windows | Forgejo publishes no Windows binaries of its runner, but it can be built for Windows. Use a `host` label and have Node.js 24 in `PATH`. |
| GitHub or Forgejo, Linux | Runs FoxPro through Wine. Experimental. Needs Wine with 32-bit support, a display (`xvfb-run`), and FoxPro installed in the Wine prefix of the runner's user. In a container, all of this and Node.js must be in the image. |

## Usage

GitHub (`.github/workflows/build.yml`):

```yaml
on: push
jobs:
  build:
    runs-on: [self-hosted, windows]
    steps:
      - uses: actions/checkout@v7
      - id: foxpro
        uses: Wissididom/FoxPro-Build-Action@main
        with:
          project: src/myapp.pjx
          output: dist/myapp.exe
      - uses: actions/upload-artifact@v4
        with:
          name: myapp
          path: ${{ steps.foxpro.outputs.output-path }}
```

Forgejo (`.forgejo/workflows/build.yml`), here with Wine on a Linux runner:

```yaml
on: push
jobs:
  build:
    runs-on: foxpro   # the label of your runner
    steps:
      - uses: actions/checkout@v7
      - id: foxpro
        uses: https://your-forgejo.example/OWNER/FoxPro-Build-Action@main
        with:
          project: src/myapp.pjx
          wine: xvfb-run -a wine
      - uses: https://code.forgejo.org/forgejo/upload-artifact@v4
        with:
          name: myapp
          path: ${{ steps.foxpro.outputs.output-path }}
```

### Keeping FoxPro in your private repository

Copy the FoxPro installation folder into the private repository that holds your FoxPro source code, and point
`vfp-path` at it:

```yaml
jobs:
  build:
    runs-on: windows-latest
    steps:
      - uses: actions/checkout@v7
      - uses: Wissididom/FoxPro-Build-Action@main
        with:
          project: src/myapp.pjx
          vfp-path: vfp9/vfp9.exe
```

- Whether FoxPro runs when it is only copied and not installed is untested. It may need further files, such as the
  runtime DLLs from `Common Files\Microsoft Shared\VFP`, next to `vfp9.exe`. If it does not work, use a self-hosted
  runner with FoxPro installed.
- Check that your license allows storing FoxPro there and running it on the runner.
- Never make such a repository public. Deleted files stay in the git history.

### Building from FoxBin2Prg text files

If the repository contains text versions (`.pj2`, `.sc2`, `.vc2`, ...) instead of binaries, point the action at
[FoxBin2Prg](https://github.com/fdbozzo/foxbin2prg) on the runner. It regenerates the binaries before the build,
**overwriting** existing ones in the checkout.

```yaml
        with:
          project: src/myapp.pj2
          foxbin2prg: C:\Tools\FoxBin2Prg\foxbin2prg.exe
```

## Inputs

| Input | Default | Description |
| --- | --- | --- |
| `project` | required | `.pjx` file, or `.pj2` together with `foxbin2prg` |
| `type` | `exe` | `exe`, `app`, `dll` or `mtdll` |
| `output` | next to the project | File to create. An existing file is replaced. |
| `recompile` | `true` | Recompile all sources first |
| `fail-on-errors` | `true` | Fail if FoxPro writes a `.err` file, even if it created a binary |
| `foxbin2prg` | | Path to FoxBin2Prg (`.exe` or `.prg`) |
| `vfp-path` | standard folder | Path to `vfp9.exe` |
| `wine` | `wine` | Command that starts `vfp9.exe` on Linux |
| `timeout-minutes` | `15` | Kill FoxPro after this time |

Outputs: `output-path` (the built file) and `error-log` (the `.err` file, if there is one).

## Troubleshooting

- **Timeout:** FoxPro is probably waiting in a dialog nobody can see, typically "Locate file" for a missing file.
  Build the same checkout in the IDE on the runner to see it.
- **Unresolved references in the `.err` file:** declare names FoxPro cannot resolve with `EXTERNAL`, or set
  `fail-on-errors: false`.
- **COM servers:** building a project with `OLEPUBLIC` classes registers them in the runner's registry, which can
  require administrator rights.
- **Running the result** needs the VFP 9 runtime (`vfp9r.dll` and its language file) on the target machine.
- **Untrusted code:** a build executes code on your runner. Do not run it for pull requests from strangers.

## Development

`node --test test/main.test.js` (Linux or macOS, no dependencies)

The test workflow also runs the action on Windows, with a stand-in for `vfp9.exe`. Do not add FoxPro itself to this
repository: it is proprietary.
