# Phase 1 coaching QA

17 December 2026 · Windows · Stroke 0.3.2 · **Remediation verified on Windows. Field testing remains open.**

## Retest after the fixes

The numbered findings below describe the original build. The current build addresses all twelve. The following results come from local Electron runs with isolated test data and a simulated microphone.

- **Recipient and privacy (1, 2, 10, 11).** After changing the recipient, editing private notes and undoing a trim, both the preview and exported report retained Bruno. The note stayed in the project. Changing the recipient of an existing review required confirmation and cleared the old feedback. A case-only duplicate was rejected and a public identifier allowed a namesake. Bulk assignment required an explicit choice. With a 997 Hz source tone, the default MP4 had no audio track. The opt-in MP4 carried the tone. The narration-only MP4 carried the test microphone.
- **Timing and review (3–6).** Trimming past the bookmark and commentary blocked preview until resolved. A black video required explicit manual acceptance, which survived saving and reopening. The partial cue remained under Por exportar. The mixed batch showed wrist visibility of 52% for multiple1 and incomplete detection for seven consecutive missing samples in sideTransition1. A separate clip triggered a camera-cut warning. These are inspection prompts, not accuracy guarantees.
- **Practice continuity (7–9, 12).** Opening another project preserved unstarted assignments. Closing during detection raised a warning. A restart, stop and immediate resume finished all three projects under one practice ID without duplicates. A separate selection with 15 readable clips, one corrupt file and one unavailable path saved all 15 good clips with their intended assignments. Retrying the corrupt clip preserved those results.
- **Report and recording.** Portrait footage fills up to 1,130 pixels of the 1,280-pixel frame. A marked moment gets a 2.5-second hold. The final correction and drill remain visible for at least six seconds. The encoded MP4 plays before saving. Simulated playback stalls rejected the interrupted take. Delayed file reads kept editing locked. The packaged test also cancelled during playback startup and delayed recorder finalization by 400 ms.
- **Automated verification.** 57 frontend and 50 backend tests passed. Type checking, lint, the packaged coach flow, editor regression suite, comparison and blank-video checks passed. Both review rounds produced actionable findings. All six were addressed.

Local retest artifacts live under the ignored `.local/phase1-qa` directory in `fixed2`, `stress2`, `restart2`, `names` and `packaged`. Earlier directories contain pre-fix reproductions. Physical phones, microphone permissions and latency on real hardware, macOS, large-file pressure and the two-minute coaching target still need field validation.

## Original assessment

## Release blockers

1. **Undo can put another athlete's name on the report and erase notes.** Start with Ana, change the clip start to 0.3 s, change the session athlete to Bruno, enter private notes, then write Bruno's review. Press Anular once and export. The header, suggested filename and saved history now say Ana. The cue still addresses Bruno. The notes field is empty. The MP4 reproduces the mismatch. Studio.tsx lines 375–392 restore the entire old project except feedback, while session fields bypass history at lines 1967–1986. Keep unrelated session fields out of video undo and redo. Test both directions after saving and reopening, including a date change and narration.

2. **The editor is muted but the report includes ambient audio without disclosure.** I added a 997 Hz test tone to a clip, left narration off and exported. The source and report AAC packet streams had identical SHA-256 hashes. The editor is muted in Studio.tsx around line 1627. The report conversion keeps source audio and mixes it under narration in exportClip.ts lines 72–136. The normal clip export discloses this. Review does not. Default athlete reports to silent footage plus optional narration. Require explicit opt-in and an audible preview for original audio. Check with and without narration, including after narration ends.

## High priority

3. **Trimming silently drops the explanation.** I stopped a recording after 0.54 s, moved the start to 1.6 s and exported. Review retained the playable comment. The output audio peaked at −91 dB against 0 dB for the recorded test signal. A bookmark at 0.8 s also stayed clickable after a trim to 1.8 s, but disappeared from the MP4. Review.tsx lines 91–109 and exportClip.ts lines 48–51, 112–134 disagree about what is included. Flag excluded or clipped feedback and preview the actual export range. Never shift narration to the wrong stroke.

4. **No usable pose can still look like a reviewed result.** A three-second black video showed “Rever enquadramento” only in the queue. Closing it and reopening the session showed “Arrasta os pontos” and allowed a black report. Studio.tsx lines 904 and 1024 count samples differently. Keep quality information on the session and in Review. Support intentional manual coaching, with an explicit choice to continue without tracking.

5. **“Pronto” says little about what a coach can trust.** All 12 reference clips passed. On multiple1, 114 of 119 samples had a pose but only 62 had both wrists at visibility ≥0.5. On sideTransition1, frame 80 lacked all four benchmark arm landmarks. The threshold in Studio.tsx line 904 uses any pose in 60% of frames. Show processing completion separately from visibility, cuts and athlete selection. Give the coach a direct way to inspect suspect frames. Visibility cannot establish identity or anatomical accuracy.

6. **A partial review disappears from the only unfinished-work filter.** Type just a cue, save and choose “Sem correção”. The session vanishes even though export is disabled without a priority and drill. Conversely, after a successful MP4 export the library still had no cue until I separately saved the project. Library.tsx line 85, Review.tsx line 18 and Studio.tsx lines 401–448 use different completion criteria. Distinguish draft, ready and exported. Persist review edits when exporting, handle cancellation and save failures explicitly, and invalidate export status on later edits. Export does not prove delivery.

7. **An unstarted practice disappears when opening another project.** Assign two clips to Bruno and Ana, open a recent project, return to Atletas. Both selections are gone without a prompt. Library.tsx lines 24–28 own the draft and Studio.tsx line 1500 unmounts it. Preserve draft assignments or confirm discard before leaving.

8. **Closing during detection drops the remainder.** Close the window after one of two clips is saved while the next runs. No prompt appeared. Restart retained the first project only. Studio.tsx lines 868–907 keep the queue in memory. Desktop main.cjs line 374 checks only dirty project state. Warn on close, retain unfinished assignments and allow resume without duplicating finished projects.

9. **Retry fragments one practice into indistinguishable entries.** Stop midway, start another import with default values. Two separate IDs both display “Treino · 2026-12-17”. Failed or cancelled rows have no retry. Studio.tsx line 872 always creates a new ID and Library.tsx lines 86, 193–206 label by name and date. Retry selected failures under the existing ID. Distinguish separate same-day practices.

10. **Athlete identity is a free-text label.** Change Ana to ANA in Sessão and save. Both appear as separate profiles, although the Add flow disallows that duplicate. Two distinct people who actually share a name also cannot be added normally. Library.tsx lines 36–42, 84 and 109–116 and Studio.tsx lines 1967–1969. Use stable athlete IDs, explicit reassignment and a disambiguator. Never silently merge people by normalized name.

11. **Batch assignment invites wrong recipients.** Starting from Ana prefilled all 15 videos with Ana. The only identification was a filename, often a camera counter. The queue gave no athlete preview or opportunity to select the right paddler in group footage. Library.tsx lines 145–188. Show thumbnails and quick playback, make assigning everyone to one person explicit, and confirm the athlete with the clip before export.

12. **One inaccessible file rejects the entire selection.** A missing path alongside two readable clips produced a generic warning with no filename. The warning stayed visible after a successful retry. A readable but corrupt MP4 correctly failed individually. Desktop main.cjs lines 170–174 use Promise.all and Library.tsx lines 145–153 retain the error. Keep good selections, identify the failed files, and clear stale errors.

## What I would cut or redesign

- **Cut the competing export paths from the coaching view.** The visible top-level Exportar opens a different MP4 workflow with a separate cue and no structured feedback. At 1024×768 the report button started 109 pixels below the visible panel edge. Put one persistent athlete-report action in Review and move raw clip export to secondary tools.
- **Cut the mandatory hunt through nine dropdowns.** Keep the optional assessment, but put the single priority selector beside the cue. Choosing a different priority silently rated the previous area “A melhorar”. Changing focus should not invent another assessment.
- **Replace the fixed report card.** A vertical recording occupied just 267×474 pixels of a 720×1280 frame, about 14% of its area. The 0.6-second trimmed export gave 0.6 seconds to read the entire card. Use the available screen for motion, pause or replay at the bookmark and hold the cue and drill long enough to read. A timestamp alone makes athletes scrub manually.
- **Cut the full editing console from routine review.** On a small laptop the empty timing tracks, ideal model, drawing controls and body tools compete with the cue and video. Start with playback, one moment, one correction, one drill and voice. Keep full editing one action away.
- **Make the queue the work list.** The 15-row status list pushed the actual clickable sessions below the viewport. Completed rows themselves were inert. Return to the same practice and offer the next unfinished athlete. Make the first 20 seconds a selectable default for long recordings.

## Verification and limits

The Windows Electron tests used the desktop UI build, local analyzer, isolated data, scripted dialogs and a simulated microphone. Original videos and athlete data were untouched. A 15-file run used copies of the same 2.4-second portrait crop, alternating two test athletes. The first result arrived after 3.44 seconds. All 15 assignments and the shared practice ID survived, including a report exported during processing. Total elapsed time was 43.83 seconds. Stopping a separate batch preserved the completed project.

The 12 original reference videos were processed again. Against the existing approximate labels, 101 of 113 elbow and wrist points were within 15 pixels at 640×360. This reproduces the existing spot check. It cannot establish accuracy on unseen athletes. All 53 frontend and 50 backend tests passed, as did type checking and lint. The coach smoke test checks success messages and saved project fields, but does not decode the report to verify the intended person, audio, timing or privacy.

Local evidence is under the ignored .local/phase1-qa folder. The wrong-person report is flow2/wrong.mp4, the blank export is quality/empty.mp4, the silent trim is cancel/voice.mp4 and its source is cancel/voice.webm. The compact screen is cancel/editor.png. The portrait and bookmark examples are batch/portrait.mp4 and batch/trimmed.mp4. The per-run qa.txt files hold observations. Evidence is local to this checkout.

Still unverified are real microphone permissions and latency, physical phone playback, macOS, large-file memory pressure, and whether unaided coaches can deliver feedback in under two minutes. Before a pilot, test the full sequence with two similarly named athletes, a distracting source conversation, a mid-review trim and an interrupted practice. Require the correct recipient, audible intended narration, no unintended audio or notes, and no lost work.
