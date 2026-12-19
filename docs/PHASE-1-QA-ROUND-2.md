# Phase 1 coaching QA, round 2

17 December 2026 · Windows · **All 13 original reproductions passed after remediation.** The numbered findings below describe the earlier build.

## Retest after fixes

- **Originals and privacy (1–3).** The save dialog returned the second source path and export refused it. The original bytes were unchanged. A same-size red replacement failed verification and history switched to “Verificar original”. A renamed byte-identical original linked successfully. Reassignment removed notes, drawings, feedback and undo history. Bruno's decoded report contained no Ana annotation.
- **Identity and history (4, 5, 9).** A namesake was given a distinct public name. A mismatched ID and name prompted explicit association. Moving the project and saving kept the original session ID. An intentional second copy appeared separately in the default list.
- **Media (6–8, 13).** Square footage kept the name visible and displayed a separate six-second summary. Anamorphic footage opened at 640 × 360. A rotated clip opened at 360 × 640. Both 0.6- and 3-second timestamp offsets opened at zero and exported with a bookmark and audio. A video-only source showed “Sem som original” even with the audio option selected.
- **Recovery and grades (10–12).** Truncated queue and history files were preserved as separate backups and a new practice completed. Switching priority retained both private grades through save. Old projects require manual selection of the original before a hash can be established. An old anamorphic project reopened and saved its corrected dimensions and SHA-256.
- **Verification.** 57 frontend and 50 backend tests passed, with type checking and lint. Packaged Windows smoke tests covered coaching, editor and comparison. The read-only audit stopped at its usage limit. Its legacy fingerprint concern was confirmed and addressed. Local retest evidence is under `.local/qa-round2/` in `fixswap`, `fixrecipient`, `fixmore`, `formatfix` and `packaged-*-qa-round2-verified`.

A fingerprint cannot authenticate the original recording retroactively. Coaches must identify the correct file on the first link of an old project and save it. Damaged history is preserved for recovery. Reopen and save intact projects to restore their history entries. Hashing reads the full file and positive timestamp offsets can require an in-memory remux. Large-file performance and physical-device validation remain open.

## Original assessment

The 57 frontend and 50 backend tests passed, as did type checking and lint. The rebuilt desktop UI matched the packaged test assets. The probes below ran in local Electron with isolated profiles, scripted file dialogs and disposable footage. Evidence paths are relative to the ignored `.local/qa-round2/` directory on the test machine. The native Windows overwrite prompt was outside the test. No real library or original recording was changed.

## Release blockers

### 1. An export can replace another session's original video

Open one clip from a two-clip practice. In the scripted save dialog, return the other clip's existing MP4 path. Stroke reported success and replaced the 230,129-byte source with a 1,554,095-byte report. This requires choosing an existing destination. It does not happen on every export.

`desktop/main.cjs:241–254` checks only the current video. Reject destinations matching any linked or queued source before writing. Retest both active and inactive sources and verify unchanged file hashes. Allow an unrelated output path. Evidence in `swap/qa.txt`.

### 2. Replacement footage inherits old tracking and export status

Save and export Ana's project, then replace camera.mp4 with a red MP4 of the same dimensions, duration and byte count. The test deliberately padded the replacement to match. Reopen the session. Stroke reported successful recovery, kept the exported state and rendered Ana's old skeleton over a solid red screen in a new MP4.

`app/app/Studio.tsx:523–529,872–889` and `desktop/main.cjs:199–211` rely on metadata. Check a stored content fingerprint on reopen, manual relink and queue resume. A renamed identical file should pass. Changed footage should require explicit replacement and invalidate dependent tracking, annotations, narration and report state. Compare `swap/before-frame.png` and `swap/after-frame.png`.

## High priority

### 3. Reassignment carries another athlete's annotations into a report

Start with a saved Ana project containing a whole-clip text drawing “ANA ONLY”, private notes and feedback. Confirm the change to Bruno, enter fresh feedback and export. The report names Bruno and still shows “ANA ONLY”. Ana's private notes remained in Bruno's saved project. The notes themselves stayed out of the MP4.

`app/app/Studio.tsx:2021–2025` clears feedback while `app/app/exportClip.ts:19–30` renders retained drawings. Make reassignment explicitly account for notes and annotations, including when feedback is empty. Retest save, reopen, undo and export for residual athlete-specific content. See `recipient/reassigned-frame.png` and `recipient/qa.txt`.

### 4. Imported namesakes cannot be distinguished during assignment

Open and save a project from another roster with the same display name and a different athlete ID. Both the roster and batch selector now offer two identical “Ana” entries. The Add flow's duplicate check never runs.

`app/app/Library.tsx:34–40,112–120,132–135,210–222` and `app/app/Studio.tsx:2028–2030`. Resolve collisions on import by letting the coach link an existing athlete or add a distinct public identifier. Verify both histories and all selectors after restart. See `portable/duplicate.png` and `portable/qa.txt`.

### 5. Conflicting imported identities produce contradictory recipients

In a disposable project copy, retain Ana's ID and change the athlete name to Carla. Open it. Review names Carla, the session selector says Ana, and saving files Carla's project under Ana. This test required inconsistent imported data.

`app/app/Library.tsx:35–40,85`, `app/app/Studio.tsx:2022–2030` and `app/app/exportClip.ts:65–67`. Resolve conflicts before filing or sharing. Verify the profile, selector, preview and MP4 agree after import. See `idcase/qa.txt`.

### 6. Square footage covers the athlete's name and correction

Export a 360 × 360 square-pixel crop. The video covers the name and the correction crosses the image boundary. In `app/app/exportClip.ts:48–70` a 720-pixel-high image occupies y=60–780, across the name at 83 and correction at 740.

Fit the image inside reserved text boundaries or move the correction to a separate card. Check square, near-square, landscape and portrait frames, including a marked moment. See `portable/square-frame.png`.

### 7. A valid anamorphic clip fails immediately after detection

Process a 360 × 360 coded MP4 with a 16:9 sample aspect ratio and 640 × 360 display size. The queue saves the project. Opening the unchanged source reports a size or duration mismatch and asks for the original. This differs from the square-pixel layout failure above.

`app/app/Studio.tsx:872–889,937–942`. Normalize analysis and playback to the same display geometry. Check reopening, overlay alignment and export. A 90° display-rotation control opened and previewed successfully. See `square.mp4`, `phone.mp4` and `format/qa.txt`.

### 8. A nonzero timestamp origin can prevent report export

Remux a 2.4-second clip with FFmpeg using `-output_ts_offset 3 -c copy`. Detection succeeds. Review opens at 2.98 seconds outside the displayed 0–2.42-second segment. Preview fails with “O trecho não contém imagens.”

`app/app/exportClip.ts:86–101,130–137` uses project times directly for source samples. Normalize timestamps across playback, analysis, video and audio. Compare the same clip at zero, fractional and three-second offsets for matching frames, bookmark and sound. See `offset.mp4` and `format/qa.txt`.

### 9. A relocated project leaves the queue pointing to a dead entry

Start with a saved queue whose indexed project path is missing. The queue still shows one exported project. Follow the prompt to open the relocated project, relink its video and save. Two session IDs now share one clip ID. Reloading the practice picks the dead ID. The default list hides the working copy. A separately imported duplicate also disappears from the default list while the queue is visible.

`desktop/main.cjs:65–72,199–203` and `app/app/Library.tsx:85–88,208–212`. Repair the existing link for a move, distinguish intentional copies and hide only displayed session IDs. Verify the row opens after restart and both intentional copies remain discoverable. See `moved/qa.txt` and `more/qa.txt`.

### 10. An unreadable history index is silently replaced

Truncate a disposable two-session locations.json. On startup the library shows zero sessions without a warning. Process one new video. The index now contains just that video. The old project files survive, but the recovery information in the damaged index is overwritten.

`desktop/main.cjs:53–62`. Treat a missing index separately from a read or parse failure. Preserve damaged data and offer recovery before writing. Verify the original bytes survive and old projects can be reindexed. See `index/qa.txt`.

### 11. A damaged queue permanently disables new practices until repaired

Start with truncated practice.json containing `{"clips":[`. The app warns that recovery failed and leaves “Novo treino” disabled. There is no queue to close or reset. Single-video import is still enabled.

`app/app/Studio.tsx:899–908` and `app/app/Library.tsx:153–154`. Preserve the unreadable file and offer retry or a fresh queue. Verify a new batch can start without manually editing application data. See `damage/blocked.png` and `damage/qa.txt`.

## Medium priority

### 12. Moving the priority erases a private rating

Rate Entrada “Bom” and Tração “A melhorar”. Select Entrada as priority, then switch to Tração. Entrada goes back to “Por avaliar” and the assessment falls from two rated areas to one.

`app/app/Review.tsx:104–110,141–154`. Keep priority separate from the underlying assessment. Switching or clearing priority should restore both grades, including after saving and reopening. See `more/qa.txt`.

### 13. Preview promises original sound on a silent report

Import a video-only MP4, opt into original audio and preview. The confirmation says “Som original incluído”. FFprobe found only a video stream in the exported MP4.

`app/app/Studio.tsx:2098` shows the requested option while `app/app/exportClip.ts:38–47` checks actual track availability. Report the audio actually encoded. Verify silent, source-only, narration-only and mixed reports. See `index/qa.txt` and `index/muted.mp4`.

## Remaining coverage

These are reproducible failures in the tested build. This round did not establish real-device microphone latency, physical phone playback, macOS behavior, large-file reliability or the two-minute coaching target. Keep the original coaching smoke checks alongside the regression cases.
