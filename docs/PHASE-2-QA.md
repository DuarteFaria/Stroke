# Phase 2 QA · 17 December 2026

## Fix verification · Windows x64

All 16 original findings are addressed in the working tree. The original failures and line references below describe the pre-fix build.

- **1–2 · Athlete separation.** During a delayed switch the previous header and both players disappeared. A failed local request returned an error with zero players. A name-only Joana remained outside the existing profile, required an identity decision on open and saved under a separate ID. Her feedback stayed out of the other athlete’s review.
- **3–5, 8–9 · Follow-up.** Replacement archived the achieved goal and reset status and date. Text correction retained achievement. A year of 10000 left the prior 9999-12-31 intact through save and reopen. A previously broken project with both a five-digit year and a speed of 0.001 reopened after accepting removal of the invalid fields. The saved goal and status survived. Drafts and future sessions did not count towards completed feedback. The overdue December goal stayed visible alongside January’s goal. The latest feedback and comparable effort named different projects and dates.
- **6–7, 10 · Comparisons.** A standalone session produced no chart. The 14.3 / 15 / 15.75 cohort displayed 15 and 15.75 together. The two disjoint segments of one verified source produced numerical deltas. Unit tests cover touching and overlapping boundaries and clip fallback.
- **11–14 · Review and report.** Restoring the previous drill recovered custom text. The priority gate blocked preview, survived save and reopen and allowed export after confirmation. A decoded 720 × 1280 H.264 card at 360 px wide showed the complete unbroken goal on five lines. An invalid speed and negative distance preserved 14.5 km/h and 500 m. A background-window retest also preserved 14.5 when the coach typed 1 followed by 1e-3 in one edit.
- **15 · Replay.** The 0.5 s / 24 s pair offered real-time playback only, in both orders. Normalization is limited to ratios up to 16:1.
- **16 · Performance.** Local median of seven Node runs for 1,500 rows was 2.90 ms without a fatigue match and 2.41 ms with a match at the end. The earlier no-match measurement was 260 ms. These timings exclude React and disk access.

61 frontend and 50 backend tests passed. TypeScript, lint and whitespace checks passed. The unsigned unpacked Windows build passed 10 coach, 15 comparison and 32 editor checks, including report audio decoding. Targeted Electron probes used disposable data and simulated delays. No physical phone, live microphone, macOS or field validation. The separate review agent hit its usage limit.

Local evidence under `.local/p2audit/` includes `fix-*`, `done-*`, `reject-done`, `reverse-final`, `final-series.txt`, `repair-done`, `both-verified` and `packaged-*-verified`.

## Original QA findings

## What ran

Windows x64, Stroke 0.3.2. All 60 frontend tests and 50 backend tests passed. TypeScript, lint, diff whitespace checks and the packaged coaching smoke test passed. The three desktop UI asset hashes matched the packaged Phase 2 build. The separate Electron harness ran 15 scenarios using isolated app data, scripted controls, real media and disposable project copies. A successful harness run means the scenario completed. The observations below are the failures.

Evidence paths are relative to the ignored local directory `.local/p2audit/`. Each scenario has a probe script, log and local project data. Names are test labels. The delay in #1 is injected. The legacy, multi-date, disjoint-segment and speed cohorts use seeded histories. No live roster was touched. No external delivery, real microphone, physical phone, macOS or field validation was performed.

## Release blockers

### 1. The reference can play the wrong athlete's recording

Compare Joana with Maria, then select Joana's earlier portrait clip while delaying that clip's video request. The header, cue and fatigue delta changed immediately. The reference kept Maria's exact media URL and 640 × 360 dimensions. Both players advanced to 0.96 seconds after pressing Repetir juntas. A second run reproduced stale footage with a rejected fetch. This concerns comparison playback. I did not observe a cross-athlete MP4 export in this test.

`app/app/Sessions.tsx:49–72,118–121` sets the project ahead of the media. Clear the previous pair immediately and publish metadata and source together only for the current request. On failure, leave playback disabled. Test a delay, a rejection and switching during relink. See `cross/qa.txt`, `cross/wrongref.png` and `cmp/qa.txt`.

### 2. Name-only history can silently merge two athletes

Seed a project and history row with the same display name as an existing profile but no athlete ID. The profile displayed the other Joana's goal before the project was opened. Opening and saving wrote the local ID into the project with no identity prompt. A later review surfaced the foreign cue and goal. This requires a name-only record, such as a legacy import.

`app/app/Library.tsx:34–40`, `app/app/Studio.tsx:511–527`, `app/app/Review.tsx:28–36`. Keep unresolved history separate and require an explicit link or a new identity before indexing it under a profile. Verify the dashboard, drill suggestions and saved ID before and after confirmation. See `legacy/qa.txt` and `legacy/old.png`.

## High priority

### 3. A saved follow-up date can make the project unreadable

Set the native date control to 10000-01-03 using an input event. Guardar reported success and wrote that exact string. Returning to the library and reopening failed with “Isto não é um projeto Stroke v1/v2 válido.” The file still exists. This tests a programmatically entered edge value, not typical calendar use.

`app/app/Review.tsx:169`, `app/app/Studio.tsx:407–423`, `app/lib/motion.ts:490–491`. Apply the same date contract before writing and when reading. Keep the last valid file until validation succeeds. Test the maximum accepted year, invalid years and leap dates through save and reopen. See `goal/qa.txt` and `goal/reopen.png`.

### 4. A replacement goal inherits the old achievement

Select all text in an achieved goal and replace it in one input event. The unrelated new goal saved as Atingido with the old review date. Clearing to an empty field first gives a different result.

`app/app/Review.tsx:163–175`. Distinguish editing an existing goal from starting another. Preserve the completed goal in history and start a replacement with an explicit status and date. Test paste, clear and retype, and a spelling correction. See `goal/qa.txt`, first entry.

### 5. Drafts and future sessions can satisfy overdue follow-ups

Set a goal due 10 December. Save a later draft with only the cue “RASCUNHO” and no drill. The dashboard counted two feedback days and replaced the pending reminder with “Nova revisão em 12/12/2026”. Review also showed the draft as the previous correction. A future-dated entry separately produced “Nova revisão em 03/01/2028” during 2026.

`app/app/Progression.tsx:36–40,70–76`, `app/app/Review.tsx:28–36`. Define a completed review consistently. Exclude drafts and future dates from completed counts and follow-up resolution. Preserve drafts as editable work. See `draft/qa.txt`, `draft/false-return.png` and `future/qa.txt`.

### 6. One project produces a two-point progression chart

Open a single older standalone project without clip ID or fingerprint. Before relinking, enter 13.5 km/h in Sessão and save. The profile listed one session and two identical 13.5 bars dated 01/12. Both opened the same entry.

`app/lib/strokes.ts:109–112,125–139`. The reference is added explicitly and visited again in the measured list. Skip the same history ID before applying source overlap checks. Require two distinct measurements for any chart. See `single/duplicate.png` and `single/qa.txt`.

### 7. The fatigue chart contradicts direct comparison

Use three fatigue levels at 14.3, 15 and 15.75 km/h with otherwise identical context. The 15 km/h reference admitted both extremes. The chart described a 5% range relative to the lowest speed. The actual spread was 10.14%. Comparing the extremes directly correctly refused a numerical delta.

`app/lib/strokes.ts:109–139`, `app/app/Progression.tsx:55–68`. Enforce the range across the displayed group or explicitly show separate comparisons against the reference and label the tolerance accordingly. Test both sides of the reference together. See `anchor/series.png`, `anchor/pair.png` and `anchor/qa.txt`.

## Medium priority

### 8. A newer goal hides earlier unresolved work

Keep a goal due 10 December in progress, then create another goal due in January. Only the January goal and its action appear in Acompanhamento. The earlier one is still marked Em curso inside collapsed history. There is no overdue indication for it.

`app/app/Progression.tsx:36–40,72–87`. Track open goals separately, surface overdue ones first and let the coach explicitly close superseded goals. See `multi/qa.txt` and `multi/hidden.png`.

### 9. Two controls called “Revisão anterior” identify different sessions

With an easy session on 12 December between two hard sessions, the review inspector showed 12 December and the comparison shortcut showed 1 December. The different selection rules are useful, but a coach can attribute one cue to another recording.

`app/app/Review.tsx:28–36,123–126` and `app/app/Sessions.tsx:87,123–125`. Label the most recent feedback and last comparable effort distinctly. Show the project name with each date. See `multi/qa.txt`.

### 10. Disjoint parts of one clip cannot be compared for fatigue

Two saved versions shared a practice, clip and source. Their segments were 0–1.1 and 1.2–2.4 seconds. The comparison reported “Mesmo trecho” despite no overlap. This prevents an early-versus-late comparison from a continuous effort.

`app/lib/strokes.ts:109–112`. Prefer verified source and interval overlap when available. Use clip identity as a fallback. Verify disjoint, touching, overlapping and copied segments. See `nonoverlap/pair.png` and `nonoverlap/qa.txt`.

### 11. Selecting a library exercise loses a custom drill

Write a custom drill and choose a library exercise. The previous text disappeared and Anular was disabled. The library describes filling the field but offers no recovery for an accidental click.

`app/app/Review.tsx:143–160`, `app/app/Studio.tsx:2055–2057`. Offer undo for the substitution or confirm before replacing nonempty custom text. See `drill/qa.txt`.

### 12. Changing priority can ship a stale plan

Switch an existing Entrada review to Pernas and export. The rendered MP4 said PERNAS above the old entry cue, drill and goal. A coach may intentionally reuse these fields. The risk is that the app considers them reviewed without asking.

`app/app/Review.tsx:132–145`, `app/app/exportClip.ts:62–85`. Flag existing content for confirmation when the priority changes. Preserve the writing. See `drill/outro.png` and `drill/wrongPriority.mp4`.

### 13. Long unbroken goals become illegible on a phone

Put a 136-character URL in the goal and export. The goal was squeezed into one line, while a similarly long spaced correction wrapped normally. The decoded 720 × 1280 report confirmed the defect.

`app/app/exportClip.ts:83–99`. Break oversized tokens by measured width, keep a minimum font size and verify the decoded card at phone width. See `long/outro.png` and `long/long.mp4`.

### 14. Invalid effort numbers can be saved or silently erase prior values

Enter 0.001 km/h. The field reported range underflow, but the project stored it, the pace read 30000:00 per 500 m and the chart showed 0.0. Entering a negative number instead silently blanked an existing value. Saving removed the previous distance.

`app/app/Progression.tsx:19–26`, `app/lib/motion.ts:478–486`, `app/lib/strokes.ts:142–145`. Keep transient input separate from saved numbers, show invalid fields and use consistent limits and precision. See `speed/qa.txt`, `speed/graph.png` and `future/qa.txt`.

### 15. Normalized replay skips ahead at extreme duration ratios

Compare unmarked 0.5-second and 24-second segments. Midpoint scrubbing correctly landed at 0.25 and 12 seconds. Playing required a 1/48 rate, but the player clamped to 1/16. The reference jumped from 2.75 to 4.97 seconds between samples 200 ms apart. Hidden Electron timing can amplify the size of the jumps. The rate mismatch is deterministic.

`app/app/Sessions.tsx:149–188`. Limit normalized playback to supported ratios or use controlled synchronized stepping. Retest both orderings in a foreground window. See `slow/qa.txt`.

## Performance

### 16. No-match chart selection scales quadratically

Synthetic same-fatigue rows force the automatic fatigue reference search to scan all pairs. In one local Node run 300 rows took 12 ms, 1,000 took 114 ms and 1,500 took 260 ms, excluding React rendering. This is a stress measurement for one athlete, not a measured club-wide delay.

`app/lib/strokes.ts:125–130` and `app/app/Progression.tsx:38`. Group by comparable context and avoid recalculating the series on unrelated renders. Retest matched and unmatched histories. See `series.txt`.

## Original release retest plan

First prove that delayed media and unresolved identities cannot cross athlete boundaries. Next require save/reopen round trips, unique chart entries, consistent comparison eligibility and explicit follow-up completion. Keep the packaged smoke suite and add these failure cases. Only the coaching smoke suite was rerun on the packaged binary in this round.
