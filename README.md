# Stroke

Stroke is a local kayak technique studio for reviewing sprint footage. It tracks an athlete, overlays a pose on the video, and gives the coach a video-editor-style workspace for correcting joints, marking strokes, drawing over the picture, and sketching an ideal movement.

The app is currently a **desktop beta**, with build targets for Windows x64 and Apple Silicon Macs (M1 and newer). Analysis and project data stay on the computer; no account or cloud upload is required.

![Batch practice queue with assigned athlete videos](docs/screenshots/practice-queue.png)

## Current features

**Coach workflow on desktop**

1. Add athletes in **Atletas**. Use the optional public identifier to distinguish namesakes. The identifier appears on reports.
2. Choose **Novo treino**, preview each clip and assign its athlete. Detection uses up to 20 seconds from each chosen start time. Projects go to Documents/Stroke. Keep the original videos in place.
3. Open a completed row while the next video processes. **Retomar fila** resumes unfinished recordings after a restart. **Repetir** retries an individual failure.
4. In **Revisão**, verify the athlete and overlay, choose a priority, write one correction and a drill, and optionally mark a frame and record commentary. For group shots, check **Deteção → Área do atleta** before sharing. Missing tracking requires explicit manual review.
5. Use **Pré-visualizar relatório PDF** to check the selected frame, drawings, correction, exercise and goal together. With no bookmark, the first frame of the segment is used. **Ampliar atleta** lets you reframe wide shots. Set Portuguese or English headings in **Perfil** or override them in the review. Write the coaching text in the athlete’s language.
6. For another page, pause at a different moment in the same clip, draw on the frame and choose **Adicionar página**. Choose an area and write a cue for that moment. Each page follows the first page’s area until you choose its own. Use the page numbers to revisit a moment. Repeat for up to nine extra pages. **Guardar PDF** creates one offline file with a phone-sized page for each moment. The drill and goal appear on the first page. Check the crop on each page before saving. Private notes, ratings, goal status, source audio and recordings stay out. Use **Guardar áudio M4A** to export only the coach’s commentary separately. After sharing, tick **Já partilhei com o atleta** and save. **Exportado** records a local export. Keep the project private.

**Athlete progression**

1. Set shared values under **Novo treino → Contexto comum aos vídeos**. In **Sessão**, check each athlete’s boat, intensity, distance in metres, perspective, conditions, fatigue and speed in km/h. Stroke converts speed to pace per 500 m. Save the project. For a name-only project, confirm the profile or create a distinct athlete before saving. Speed and distance must be at least 0.01 when present.
2. Open **Revisão → Comparar sessões**. **Evolução** matches the same athlete, boat, distance, intensity, perspective, conditions and fatigue. **Fadiga** varies fatigue and allows speeds up to 5% apart relative to the lower speed. This is a working filter for the pilot. Differences do not establish a cause. Incomplete or unmatched sessions can still be replayed side by side. Confirm stroke marks in **Tempos** to align individual strokes. Non-overlapping segments of one verified recording can be compared. Duration ratios above 16:1 use original video playback only.
3. Choose an editable exercise in **Biblioteca de exercícios**. The selected priority comes first, along with previous drills for this athlete on earlier reviews. **Plano para o atleta** adds a goal and optional review date to the PDF. The goal status stays private. **Corrigir texto** keeps the status and date. **Novo objetivo** archives the old goal and resets both fields. Restore an accidentally replaced drill with **Restaurar exercício anterior**. If the priority changes, review the plan and confirm it before export.
4. Select an athlete in **Atletas** to see up to eight comparable recordings, change the reference and switch between speed, cadence and time in the water on each side. Click a bar to reopen its project. **Correções e objetivos** shows the coaching history. **Rever objetivo** opens the goal’s project so the coach can update its status in **Revisão**. Only completed, identified reviews dated through today count towards feedback history. A later review in a different practice with different footage is shown separately. Open goals stay visible in due-date order until marked **Atingido** or replaced in their own project. Delivery and playback on the athlete’s phone are not tracked.

**Editor layout**

- At launch, pick or add an athlete, reopen a recent project or import a video without an athlete. Archiving hides a name from the active roster and keeps all saved projects. The trash button beside each session can remove the history entry or recycle the desktop project file. Both keep the original video.
- **Deteção**, **Tempos**, **Sessão** and **Exportar** open and close the inspector. Athlete, date and notes live under **Sessão**. **Editar ideal** and **Desenhar** sit next to **Apresentar** on the transport bar.
- Scrub the filmstrip or hover to read the video time. Drag the handles to trim. Zoom with the wheel. Click the overview to seek or drag its window to pan. **Ver tudo** shows the whole video and **Ajustar ao trecho** fits the selected segment. **Camadas** controls the video overlays.
- In **Tempos**, arrows mark entry and exit. Striped spans are suggestions and solid spans are confirmed. Dragging a suggested boundary keeps the pair pending until you choose **Confirmar par**. Outside that panel, **Marcar** opens manual controls where available.
- A whole-clip map above the lanes shows the trecho, cuts, marks and playhead. Drag its window to pan; zoom with the buttons, **+**/**−** or the mouse wheel (Shift+wheel pans). Analysed clips longer than 30 s open on a 20 s window.
- **Apresentar** (**F**) leaves only the video and transport, for showing the athlete. **?** lists every shortcut.

**Analysis**

- Automatic pose tracking with progress and cancellation, an optional detailed mode (Heavy model, up to 30 fps) and an optional fixed athlete region saved with the project
- Camera cuts are detected and become transitions: tracking restarts after each cut, a cut next to a transition you drew extends it, and cuts you remove stay removed when you analyse again
- Start with clean video. Enable **Corpo** for editable joints. Low-confidence joints are hidden. The editor saves layer choices in the project.
- Experimental **Vista 3D**: synchronized, rotatable upper-body skeleton with front, side, and top views

**Marking strokes**

- One-click entry and exit marks: keys **1**–**4** mark left/right entry/exit, as do the buttons above the lanes
- Drag a mark along its lane to move it, or step it by single frames; **Delete**/**Backspace** removes the chosen mark or transition. Marks never land inside a transition
- Confirm, replay in slow motion, change side, ignore/restore, all undoable
- Set **Tempos → Tempo da gravação** per clip. Choose real time, or enter how many seconds of slow-motion footage correspond to one real second. Leave edited, variable or unknown footage on visual review. Playback speed does not calibrate the recording.
- Use **Sugerir entradas e saídas** to review pairs in a loop. Select either boundary and step by one frame, switch side, confirm the pair or ignore it. Cadence requires three alternating intervals. Side comparisons and history require three confirmed strokes per side for that side’s mean.
- **Tempos → Comparar sessões** aligns recordings at confirmed entries. Select **Tempo do vídeo** to normalize playback. CSV keeps source positions separate from calibrated durations and identifies both markers.
- **Exportar → Exportar trecho MP4** renders the selected interval with visible overlays, an optional cue and the source’s primary audio track. Requires H.264 encoding support. The desktop output limit is 512 MiB.

**Drawing over the video**

- **Desenhar** (**D**) opens a telestrator: pen, marker, arrow, line, rectangle, circle, text, angle, plumb line, spotlight, laser and eraser
- A drawing belongs to one moment (it fades while playing) or to the whole shot (**Plano inteiro**, until the next cut or transition)
- Lines and angles snapped to joints follow the athlete; **Exportar imagem** saves the current frame as a PNG
- Drawings are saved in the project

**Everything else**

- Slow playback, frame stepping, looping and wrist trails. The overlay follows the frame actually on screen, and a video that stops decoding is restarted automatically
- 2D elbow and knee angles, and an editable ideal-motion overlay for visual comparison
- Portable, versioned `.stroke.json` projects; older paddle annotations are preserved but hidden
- Native file dialogs, crash recovery and remembered video locations
- Light and dark themes, following the system by default and switchable from the header

![Review workspace with the clip, correction cue and timeline](docs/screenshots/review-workspace.png)

![Phone-sized multi-page PDF report preview](docs/screenshots/report-preview.png)

The interface is in European Portuguese.

## Install and run

The current release is built for Windows x64:

1. Run `release/Stroke-0.4.0-Windows-x64-Setup.exe`.
2. Install Stroke for the current Windows user.
3. Open **Stroke** from the desktop or Start menu.

The installer does not require administrator access, Python, or Node.js. The unpacked build is also available at `release/win-unpacked/Stroke.exe`; keep that folder together when moving it.

For local testing, an optional elite demo fixture can live in `desktop/demo/elite` with its `manifest.json`, `Clips` and `Projects` folders. The build packages it when present and seeds it only into a fresh Stroke profile. The footage is intentionally ignored by Git and is never required for a normal build.

For more detail about the packaged app, diagnostics, recovery, and release builds, see [DESKTOP.md](DESKTOP.md).

GitHub Actions builds and publishes both installers after merges into main. Download them from the [Latest release](https://github.com/DuarteFaria/Stroke/releases/latest). To rebuild manually, open **Actions → Desktop installers → Run workflow** on main. The workflow also runs for relevant pull requests and `v*` tags. macOS users choose `Stroke-macOS-arm64`, open the `.dmg`, and drag Stroke to Applications. These builds have no Apple Developer ID signature or notarization; first launch may require **System Settings → Privacy & Security → Open Anyway**. Intel Macs are not supported by the current analyzer dependency.

## Basic workflow

1. Pick an athlete and choose **Importar vídeo**. In **Deteção**, set the trecho (up to 120 seconds) with the grips or **I**/**O**, and optionally the detail level and athlete area.
2. Choose **Detetar a minha remada** to track the athlete. For a double-bladed kayak, open **Tempos → Sugerir entradas e saídas** for optional timing estimates. Check each against the video before confirming.
3. Mark entries and exits with **1**–**4** or the buttons above the lanes. Click a mark to replay it in slow motion, then **Confirmar**, **Ajustar** or **Remover**; drag it to move it, **Delete** to remove it.
4. Drag any joint on the video to correct it. **Ideal** sketches the target pose; **Desenhar** draws over the video for the athlete.
5. Read the timings in **Tempos**, and use **Apresentar** to review with the athlete.
6. Save the session as a `.stroke.json` project with **Guardar** or `Ctrl+S`.

Project files contain analysis and edits, but not the source video. Keep the original footage alongside the project or reconnect it when prompted.

For 3D, analyse a clip and select **Sessão → Experimental → Vista 3D**. Drag to rotate or use the view buttons and sliders. New analysis saves estimated hip-relative 3D landmarks in v2 projects; this app still opens v1 projects. Older analyses need the original video reanalysed, which replaces corrections within the selected segment through the existing confirmation flow. Save a copy first if you want to retain those edits. Older app releases cannot open v2 projects. Projects use compact JSON and support up to 192 MiB and 20,000 analysis samples.

The 3D view offers a short-window smoothed preview and an original-output toggle, independent of 2D corrections. Low-visibility joints are hidden by default and can be revealed. Smoothing may attenuate fast motion and does not fix incorrect depth or body geometry. The camera fits the selected clip at a fixed scale; reset restores the fitted view. Depth is inferred from a single camera and has not been validated for kayaking. Visibility is not depth accuracy. Missing estimates and marked transitions remain gaps. The view does not reconstruct the paddle, submerged limbs, boat-relative movement, or calibrated measurements; the existing angle readouts remain 2D.

## Project status

See the [blade detector tests](docs/benchmarks/blade-v1/README.md), [12-clip arm benchmark](docs/benchmarks/arms-v3/README.md) and [product audit and competitor research](docs/MARKET-AND-AUDIT.md).

Stroke is a functional editor prototype, not validated biomechanics software or an automatic coaching verdict.

Current limits:

- Standard samples up to 15 fps and Detailed up to 30. Both refine elbows and wrists locally with RTMPose Large. This adds CPU time. The 3D view still uses MediaPipe.
- Measurements are 2D image-plane projections, not 3D motion or force estimates.
- Entry and exit suggestions use wrist motion and look for supporting evidence near the estimated waterline. The paddle label indicates possible contact. Body overlap and camera angle can defeat this estimate. [Review each suggestion](docs/STROKE-REVIEW.md) before using its timing.
- Occlusion, crossing limbs, clothing and multiple athletes can reduce accuracy. Hard camera cuts are detected, but slow dissolves may need a transition drawn by hand.
- Video files are limited to 1 GB and analysis segments to 120 seconds.
- The ideal pose is a free 2D sketch; it does not enforce limb lengths or render a new video.
- The Windows installer is unsigned. Packaged Windows builds check for updates.

## Development

Requirements for a fresh development machine:

- Windows
- Python 3.12
- Node.js 24
- pnpm 11

Run `Setup-Stroke.ps1` once to install the pinned dependencies and models. Existing source users also need to run `python backend/setup_model.py` in the project environment to fetch the RTMPose model. Codex bundled runtimes are detected automatically when available.

### Browser development

```powershell
./Start-Stroke.ps1
```

This starts the local frontend and analyzer at `http://127.0.0.1:3000`. Use `Stop-Stroke.ps1` to stop them.

### Desktop development

```powershell
./Start-Desktop.ps1
```

### Validation

```powershell
cd app
pnpm build
pnpm typecheck
pnpm lint
pnpm test

cd ..
.venv/Scripts/python.exe -m pytest tests -q
```

The desktop smoke test covers the real renderer, authenticated local API, native project/video handling, decoding and inference, saving, reopening, and recovery. It can optionally save screenshots of the packaged app by setting `STROKE_SCREENSHOT_DIR` before running the test.

## Repository layout

```text
app/       React and TypeScript editor
backend/   FastAPI and MediaPipe analyzer
desktop/   Electron shell and desktop smoke test
examples/  Sample .stroke.json project
```

The core editor is in `app/app/Studio.tsx`, the timeline dock in `app/app/Timeline.tsx`, drawing in `app/app/Drawing.tsx` and `app/lib/drawings.ts`, motion and project logic in `app/lib/motion.ts`, and the local analyzer in `backend/main.py`.

## License

Stroke is licensed under the [MIT License](LICENSE). Third-party dependencies and pose models retain their respective licenses.

### 3D preview stabilization

The stabilized preview keeps robust arm lengths within each continuous tracking
run and preserves them between sampled frames. It corrects sudden complete
left/right flips only when both shoulders and hips agree in image and world
coordinates over adjacent samples. Crossed wrists or screen position alone never
change side labels. Cuts, tracking restarts and missing estimates reset continuity.
The first frame anchors identity; an initially mislabelled pose, isolated arm swap
or incorrect depth can still require better tracking or reanalysis.

The E/D labels and colours refer to the athlete's anatomical left/right, including
when the view is rotated. Original output remains available, and raw saved analysis
and 2D corrections are unchanged. Stable lengths are a display constraint, not
calibrated anatomy or proof that the inferred pose is correct.
