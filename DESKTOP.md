# Stroke desktop

The desktop edition runs entirely on the local computer. It bundles the editor, Python analyzer, native libraries and pose model. No account, upload to the cloud, Python installation or Node installation is required for testers.

## Running a release

Run `release/Stroke-0.4.0-Windows-x64-Setup.exe`, install for your Windows user, then open **Stroke** from the desktop or Start menu. The unpacked edition is `release/win-unpacked/Stroke.exe`; keep its entire folder together.

For Apple Silicon Macs (M1 and newer) running macOS 14 or newer, download `Stroke-0.4.0-macOS-arm64.dmg`, open it, and drag Stroke to Applications. Open Stroke from Applications. The Mac build has a free ad-hoc signature, with no Developer ID certificate, notarization, or Apple membership. If macOS blocks first launch, use **System Settings â†’ Privacy & Security â†’ Open Anyway** after trying to open the app, then confirm. Managed Macs may prohibit this. Do not disable Gatekeeper globally. Intel Macs are not supported: MediaPipe 1.0.1 supplies only an arm64 macOS wheel.

Open a video, select up to 120 seconds and choose **Detetar o atleta**. The 1 GB video limit still applies. Use **Guardar** or Ctrl+S to save a portable `.stroke.json` project. Videos remain separate files.

The app remembers the video location for projects on this computer. If the video moves, use **Escolher o original** to reconnect it. Name, size, dimensions and duration are checked; this is not a cryptographic content check.

Recovery snapshots are written about a second after editor state changes, never in the middle of a drag. If the previous session has unsaved edits, the next launch offers recovery. These snapshots are not a project archive or a substitute for saving. Closing with unsaved changes offers a return to the editor or closing with recovery retained. A second launch focuses the existing window.

The **Stroke** menu shows the version. **Ajuda â†’ Exportar diagnÃ³sticoâ€¦** exports the application/analyzer log. Local recovery, video-location records, temporary analysis files and logs live in Electron's per-user application data folder (`%APPDATA%/stroke-desktop` by default). Ordinary job completion/cancellation removes temporary videos; the next launch removes leftovers from interrupted jobs.

## Development

Run the existing `Setup-Stroke.ps1` on a fresh development computer first. Then:

```powershell
cd app
pnpm exec vite build --config vite.desktop.config.ts
cd ../desktop
pnpm install --frozen-lockfile
node node_modules/electron/install.js
cd ..
./Start-Desktop.ps1
```

This developer launch uses `.venv`; release builds use the bundled executable. The existing browser launcher still works independently.

## Build the installer

```powershell
./Build-Desktop.ps1
```

`-Unpacked` produces the standalone application folder. `-SkipAnalyzer` reuses an already-built analyzer when only the desktop UI or shell changed. Release artifacts go to `release/`. The build checks command exit codes, uses frozen frontend/desktop lockfiles, and pins Python packaging dependencies in `requirements-desktop.txt`.

`Build-Desktop.ps1` finds Codex's bundled Node/pnpm tools automatically, with installed tools on PATH as a fallback, and restores PATH afterward. Run it in an ordinary PowerShell window; administrator privileges are not needed.

### GitHub Actions and Releases (Windows and macOS)

Open the repository's **Actions â†’ Desktop installers â†’ Run workflow**. The workflow must be merged into the default branch before this manual button is available. Relevant pull requests and version tags such as `v0.4.0` also trigger builds. No signing secrets are needed. Only a version tag publishes to GitHub Releases; pushes to main and pull requests just build, test and keep the installers as workflow artifacts.

Each job builds on its native OS using Python 3.12, Node 24, pnpm 11.19.0, and the checked-in dependencies. Windows produces `Stroke-Windows-x64`; macOS produces `Stroke-macOS-arm64`. Download and extract the artifact ZIP to get the `.exe` or `.dmg`. Workflow artifacts and smoke diagnostics expire after seven days; published Release assets remain available. Standard runners are free for this public repository; private repositories are subject to their account's included allowance.

macOS pins MediaPipe 0.10.32 because 1.0.1 aborts CPU pose graphs with a missing Metal service ([upstream issue](https://github.com/google-ai-edge/mediapipe/issues/6356)). Windows retains 1.0.1. Both use the same downloaded Full and Heavy models.

The shared build command is `python scripts/build_desktop.py`, using a development Python environment with Node and pnpm on PATH. On macOS, use an arm64 Python environment on an Apple Silicon Mac. `--unpacked` builds only the application folder; `--skip-analyzer` reuses an existing native analyzer. For example, Windows developers can run `.venv/Scripts/python.exe scripts/build_desktop.py` after setup. Outputs go to `release/`.

Before uploading an installer, CI runs backend tests, frontend type checks/tests, and `python scripts/smoke_desktop.py`. The latter launches the packaged app, checks the renderer and API authentication, and runs video decoding plus both Full and Heavy pose models on a generated blank clip. This verifies the native analyzer and its bundled resources without downloading personal footage; it does not assess athlete detection accuracy. Mac installation and first-launch security prompts still need a real tester because hosted builds do not simulate a downloaded app on another Mac.

The desktop frontend is a static Vite build of the same Studio component. It does not need Vinext's server at runtime. Electron serves these bundled assets on a random loopback port and launches the Python sidecar on another random loopback port. A fresh session token protects analyzer requests, which the renderer sends through the local server's `/api` path. Each selected video is served at its own unguessable path with byte ranges, so playback streams from disk; the whole file is read only to upload it for analysis. The renderer is sandboxed with context isolation and no Node integration; its preload bridge exposes only project, video and recovery operations. External navigation and new windows are blocked.

## Verification

Run the usual frontend and backend checks from README.md. To exercise a release with the supplied sample project and its matching video:

```powershell
$env:STROKE_SMOKE_PROJECT = (Resolve-Path examples/first-stroke.stroke.json).Path
$env:STROKE_SMOKE_VIDEO = "$env:USERPROFILE/Downloads/videoplayback.mp4"
Start-Process -FilePath release/win-unpacked/Stroke.exe -ArgumentList '--smoke-test' -WindowStyle Hidden -Wait
Get-Content "$env:TEMP/stroke-desktop-smoke/smoke-result.json"
```

This uses separate test application data and a copy of the project. It checks the actual renderer, authenticated API, video decoding, real inference, native file handlers, save cancellation, video reconnection and recovery. Dialog selections are automated, so it does not replace human checks of the operating system dialogs. Without fixture variables it runs startup/security checks only. Results and a screenshot are saved in that test directory.

## Before distributing widely

- Test installation, uninstall/reinstall and first launch on a clean Windows x64 computer without development runtimes.
- Test real footage and tracking speed on a slower tester's computer. Current Windows-host checks do not establish a minimum hardware specification.
- Test interrupted analysis, recovery and video relocation with testers.
- The Windows installer is unsigned, so SmartScreen warns on the first install (**More info â†’ Run anyway**). Installed copies check the Latest release on launch, download a newer version in the background and install it silently when Stroke closes; the next launch runs the new version. Updates are Windows-only: macOS needs Developer ID signing before it can update itself, so Mac users download new DMGs manually.
- Test the downloaded macOS DMG on another Apple Silicon Mac, including first-launch approval, video playback, save/reopen, and analysis. The macOS runner's version is the initial validation baseline; compatibility with older macOS releases is not yet established.
- Intel Mac/Linux packages and cloud features are deferred.

To release, bump `version` in `desktop/package.json`, add a matching `## <version>` section of short pt-PT `- ` lines to `CHANGELOG.md` (the app shows them in the update card; publishing fails without it), merge, then push a matching tag (for example `git tag v0.3.0 && git push origin v0.3.0`). The tag build rejects a mismatched version, publishes both installers plus `latest.yml` and the blockmap the Windows updater reads, and marks the release Latest. Both installers must build and pass tests before publication. Uploads go to a draft first, so a failed upload cannot expose a partial release. Reruns resume drafts and leave published releases unchanged. Download the current pair from [Latest release](https://github.com/DuarteFaria/Stroke/releases/latest).

### Startup diagnostics

The editor loads as soon as the local server is up. The analyzer starts in the
background and **Analisar** shows "A preparar a anÃ¡liseâ€¦" until it is ready. Requests
reach it through the local server's `/api` proxy, so the document connection policy
never needs its port. The persistent cache keeps repeat launches fast.
`desktop.log` now records elapsed milliseconds for analyzer spawn, editor load and
analyzer readiness, plus Python import time. The packaged entry restores
`STROKE_MPL_CACHE` as `MPLCONFIGDIR` after PyInstaller's runtime hooks, so MediaPipe's
Matplotlib dependency can reuse its font cache under the app's `cache/matplotlib`
directory. Previously PyInstaller assigned a fresh temporary cache every launch.
The first launch still builds the cache; subsequent launches reuse it. This does
not bypass macOS signature or first-launch security checks.
