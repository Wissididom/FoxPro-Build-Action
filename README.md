# FoxPro Build Action

Builds a Visual FoxPro 9 project into an EXE, APP or DLL on GitHub Actions and Forgejo Actions, without
anyone clicking through the IDE.

It starts `vfp9.exe` hidden (`SCREEN=OFF`) and runs FoxPro's own
[`BUILD EXE ... FROM ... RECOMPILE`](https://learn.microsoft.com/en-us/previous-versions/33yzk8kb(v=vs.90))
command, or its APP/DLL equivalent. The IDE window is not needed, but **the FoxPro installation is**: there is no
separate compiler.

> **Unmaintained, and never tested with a real FoxPro.** I don't have a licensed Visual FoxPro at home, so I could not
> try an actual build. The automated tests use a stand-in for `vfp9.exe` and only cover the logic around it. This
> repository is archived: issues and pull requests are closed, but you are welcome to fork it.

## Requirements

- A licensed **Visual FoxPro 9** (SP2 recommended). This action neither contains nor downloads it, and there is
  no way to build without a license, see [Licensing](#licensing).
- A **self-hosted runner** with FoxPro installed. Start FoxPro once interactively with the runner's user account.
- Every file the project references must be in the checkout or at the same path on the runner.

| Runner | Notes |
| --- | --- |
| GitHub, Windows | Self-hosted runner with FoxPro installed. Recommended. |
| GitHub, `windows-latest` | Not recommended: FoxPro would have to be in your repository, see [Licensing](#licensing). |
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
        uses: Wissididom/FoxPro-Build-Action@v0.1.0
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
        uses: https://github.com/Wissididom/FoxPro-Build-Action@v0.1.0
        with:
          project: src/myapp.pjx
          wine: xvfb-run -a wine
      - uses: https://code.forgejo.org/forgejo/upload-artifact@v4
        with:
          name: myapp
          path: ${{ steps.foxpro.outputs.output-path }}
```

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

## Licensing

The compiler is part of `vfp9.exe`, so an automated build needs the same license as the IDE. The free runtime cannot
build. This is how I read the license terms that come with VFP 9 (`eula.txt`); it is not legal advice, and your own
copy may come with different terms:

- **Licenses are per user.** "One user may install and use copies of the software to design, develop, test and
  demonstrate your programs." Build servers are not mentioned. If several people trigger builds on one runner, the
  cautious reading is that each of them needs a license.
- **Do not put FoxPro in a repository**, not even a private one that others can access. The terms forbid making "more
  copies of the software than specified" and to "publish the software for others to copy". They allow one backup copy,
  only for reinstalling. Every clone would be another full copy, and deleted files stay in the git history.
- **Only files listed in `redist.txt`** may be distributed with your program.

Microsoft offers both `eula.txt` and `redist.txt` as a
[download](https://www.microsoft.com/en-us/download/details.aspx?id=17504)
([announcement](https://learn.microsoft.com/en-us/archive/blogs/klevy/visual-foxpro-9-0-eula-posted-online)).

This project is not affiliated with Microsoft and contains no part of Visual FoxPro. Its MIT license covers only the
action itself.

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
