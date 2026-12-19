# Stroke • product audit and competitive research

16 December 2026 · Desktop checkout a10c30e plus the local detection changes. The checkout trails the locally recorded origin/main by two commits. Feature and price claims below are from public listings, not hands-on tests of competitors. No customer interviews, purchases or outreach were conducted. Prices are in the currencies displayed and can change.

## Verdict

A coach can spend ten minutes making an excellent correction and still have to screen-record it to send it to the athlete. A paddler can return next week with a better stroke and has to open projects one at a time to see the difference. **Fix those two moments first.** More drawing tools and a more impressive 3D view would leave both problems intact.

The strongest product promise worth testing is **review a sprint kayak stroke, verify it frame by frame and send one clear correction without uploading the original**. The account-free editor, editable joints, explicit left/right events, cut handling and portable projects already support that promise. A moving stick figure alone is easy to substitute. The defensible part would be reliable paddle timing and a dataset of consented, independently reviewed sprint clips.

## Market size that can actually be defended

Portugal is a sensible first market because the UI is European Portuguese. These are counts for **all canoeing disciplines**, including non-sprint participants. They are upper bounds for the registered population in each category, not active buyers or independent segments to add together.

| Portugal, Canoagem | 2023 | 2024 | 2025 | Primary source |
| --- | ---: | ---: | ---: | --- |
| Registered participants | 3,713 | 3,639 | 3,560 | [IPDJ, Tabela 1, row 23](https://ipdj.gov.pt/documents/20117/37701/Tabelas_DF_Praticantes_Inscritos_v.2026.07.16.xlsx/864aa0bd-3b32-71ad-46df-a6c5c1759b9c) |
| Registered clubs | 92 | 92 | 89 | [IPDJ, Tabela 1, row 22](https://ipdj.gov.pt/documents/20117/37701/Tabelas_DF_Clubes_Inscritos_v.2026.07.17.xlsx/d0e689ee-1f1c-75b6-8d66-7335f39d4172?download=true) |
| Registered coaches | 154 | 167 | 171 | [IPDJ, Tabela 1, row 23](https://ipdj.gov.pt/documents/20117/37701/Tabelas_DF_Treinadores_Inscritos_v.2026.07.23.xlsx/e71b937b-b297-f0f4-6119-6fbf4970fc86) |

The [IPDJ series](https://ipdj.gov.pt/desporto/desporto-federado/estatisticas) shows participants down 4.1% and coaches up 11.0% over these two years. No dataset here identifies sprint-only clubs, active video users or purchasing power. A fictional 100% club adoption at €249/year yields only €22,161/year in Portugal. Ten clubs would be €2,490. Separately, even 5% of all registered participants buying a €39 individual license would generate €6,942 once. These scenarios exclude taxes, support and overlap. **A Portuguese-only paid desktop niche has a low ceiling.** Use it to validate the workflow. Test English with international sprint programs before building a subscription platform.

## What the alternatives already do

| Substitute | Public offer and evidence | What it exposes in Stroke |
| --- | --- | --- |
| [PaddleLens for paddlers](https://paddlelens.com/paddlers) · closest direct alternative | Includes kayak and surfski. Asks for 15–30 seconds of side-on phone footage, offers one cue and a report. Says the original is deleted after processing, with reports and up to about 60 marked stills retained. [First analysis free, US$5/10, $8.99/20, $12.99/30, 45-day validity](https://paddlelens.com/pricing). [Free club tools](https://paddlelens.com/coaches) include lineups and attendance. | It answers “what do I work on?” and makes filming concrete. Stroke gives the user more editing control, but no capture guidance or portable coaching report. Keep local analysis and give the coach final approval over the cue. Avoid a commodity per-clip pricing fight. |
| [Kinovea](https://www.kinovea.org/) · desktop baseline | Free, open source, time and angle measurement, tracking and spreadsheet export. [Synchronizes two clips on a common event](https://www.kinovea.org/help/en/observation/comparison.html). | Free software already handles the generic video tasks. Align two clips on a confirmed catch and step both through release. Export the underlying event table. |
| [CoachNow Analyze](https://coachnow.com/analyze) | Advertises plans from $4.99/month billed annually, side-by-side, overlay, unlimited voiceovers, camera commentary and a cloud library. | A solo athlete can compare with their previous attempt and a coach can explain it remotely. A hand-drawn ideal pose cannot show a real previous stroke. |
| [Onform](https://onform.com/pricing/) | The entry coaching offer lists 2,000 videos, 20 voiceovers/month, 20 workspaces, messaging and video sharing. The fetched price selector did not expose a reliable amount. | Clubs organize communication and history around people. Add an athlete/date index and an export queue before considering chat. |
| [Dartfish](https://www.dartfish.com/plans/) | Mobile offering from €7/month, billed annually, iOS/Android and cloud sync. Features vary by platform. | A coach on a bank has a phone. Make transfer from phone and return playback painless. A native editor on every device is a much larger investment. |
| [Nelo Coach](https://play.google.com/store/apps/details?id=com.nelocoach.mobile.android) | Live cadence, speed, distance per stroke, tags, sensor pairing, laps and online session comparisons. | The Portugal-relevant substitute for tracking progress on water. A coach should be able to match a video to a split and understand when technique changed. Verify available export formats before promising an integration. |
| [Rowlytics](https://apps.apple.com/us/app/rowlytics-rowing-paddling/id1168928353) | Describes phone motion sensors and GPS, automatic stroke detection, splits, recovery ratios and weekly comparison. | A solo athlete can already measure their whole workout from a phone. Stroke should show the video evidence behind a change in cadence, not become another GPS logger. |
| [Vaaka](https://www.vaakacadence.com/shop/vaaka-paddle-cadence-sensor/) | US$225 cadence sensor. Feedback goes to a compatible watch or phone with GPS session logging. | Automatic stroke counts while paddling are available without filming. Import cadence for context and use known intervals to cross-check video estimates. |
| [One Giant Leap](https://onegiantleap.co.nz/power-meter) · [Paddlemate](https://www.thepaddlemate.com/) | One Giant Leap lists US$800 before duties/taxes for a power meter with balance and stroke rate. Paddlemate offers shaft force curves, a power meter and a boat tracker with live telemetry. | Time in the water cannot establish applied force or efficiency. Match sensor traces to video if available. Never infer watts from an elbow angle. |
| [Lympik](https://www.lympik.com/en/solutions/rowing) · [APLab e-kayak](https://www.aplab.it/en/projects/e-kayak.html) | Lympik advertises 10 Hz boat GPS and video sync. APLab describes 100 Hz instrumented paddles and footrests with video synchronization. | High-performance staff need time alignment and provenance. Start with timestamped CSV plus a visible synchronization point and a drift check. |
| [Training in Paradise](https://www.traininginparadise.eu/technique-analysis/) · human service | Reviews 11 basic stroke parameters with video, speed, stroke rate and distance per stroke, including fresh versus tired comparisons. | Athletes buy an explanation and a next practice task. A useful report needs one issue, a frame showing it, a drill chosen by a coach and a repeat-test condition. |

The free alternative in practice may simply be phone slow motion and a voice message. Include that in every trial. Product pages establish what is offered. They do not establish accuracy, adoption, or willingness to pay. I found no comparable independent public accuracy benchmark across these vendors.

## Two equally important users

| Decision | Coach or club | Individual paddler |
| --- | --- | --- |
| First useful result | Select the correct boat in a group, flag one stroke, send a 10-second annotated clip. | Know how to film, find a clean stroke and understand which side to review. |
| Reason to come back | Review all athletes after a session without searching through files. | Align today with last week at the same pace, side and camera angle. |
| Biggest risk | A convincing skeleton follows another boat or a project cannot be saved after a long review. | An uncertain estimate looks like a diagnosis. Missing markers and ambiguous numbers create false confidence. |
| Best first paid test | Three squads using a weekly review queue and batch export. Record minutes per athlete and how often the coach sends the output. | Twelve athletes making two recordings a week apart. Measure unaided setup, repeat use and whether they can name the change they are testing. |
| Price hypothesis | €149 vs €249 per club/year for multi-athlete history, templates, support and exports. Ask for a paid pilot after use. | Keep review free. Test €29 vs €49 once for polished comparison and export. Test a recurring fee only after proving weekly value. |

The repository is MIT-licensed. Plan around the value of convenient distribution, service, workflow and support. Validate third-party model redistribution rights separately before a commercial release. No licensing conclusion is assumed here.

## App audit

The review covered the renderer, timeline, analytics, project handling, analyzer, build scripts and desktop shell. The Windows source smoke run covered both inference modes, a real clip, 3D, suggestion/undo, manual edits, save, reopen and recovery. No macOS run, adversarial security assessment or test of a newly packaged installer was performed. Findings below are follow-up work unless explicitly marked fixed.

| Priority | Finding and concrete failure | Smallest useful next change |
| --- | --- | --- |
| P0 | **A valid editing session can outgrow Save.** [Studio.tsx](../app/app/Studio.tsx#L424) pretty-prints projects, [desktop/main.cjs](../desktop/main.cjs#L41) rejects over 100 MiB, and [motion.ts](../app/lib/motion.ts#L441) accepts up to 20,000 frames. A local serialization experiment repeating real two-model poses at 30 fps reached 100.10 MiB at 10,800 frames, only six minutes spread over three analyses. Compact JSON took 58.65 MiB. The browser can download a project that import refuses. | Use the same compact serializer and size check in save, snapshot and import. Warn before a merge exceeds either limit. Test reopening after three long segments. |
| P1 | **The video can be relinked incorrectly.** [Studio.tsx](../app/app/Studio.tsx#L483) accepts the same name and byte size, then checks dimensions and duration. A different same-length re-export can meet these tests. [desktop/main.cjs](../desktop/main.cjs#L92) remembers the path before metadata validation succeeds. | Remember after verification. Save a fingerprint for new projects, and clearly label an unverifiable legacy relink. |
| P1 | **Memory grows across reviews.** [desktop.ts](../app/lib/desktop.ts#L63) materializes the full video even for a short segment and [backend/main.py](../backend/main.py#L267) retains full results for an hour, pruning only on a later submission. The last job may remain until exit. A 1 GB race file plus many detailed analyses is the stress case. | Release completed jobs after the renderer acknowledges them. Stream the already authorized video on desktop. Measure peak memory and cancel latency on a low-memory laptop. |
| P1 | **Uncertainty is uneven.** [StrokeComparison.tsx](../app/app/StrokeComparison.tsx#L11) issues a comparison from one pair per side, rounds small differences to equality and divides percentage difference by the larger duration. A 0.30 vs 0.40 s pair reports 25% while “right longer than left” normally suggests 33%. [motion.ts](../app/lib/motion.ts#L279) uses a single visibility threshold for projected angles. | Show signed milliseconds, per-metric counts, source frame duration and spread. Suppress verdicts for tiny samples. State the denominator if retaining percentages. Flag foreshortened joints. |
| P1 | **Automatic timing is a first pass.** [strokes.ts](../app/lib/strokes.ts#L9) uses the wrists, not the blade. It reads analyzed frames, so subsequent joint corrections do not change these estimates. Crossing hands, splash, partial strokes and single blades break the assumptions. Pending marks can interrupt pair and cycle calculations. | Phase two should detect blade endpoints and the local waterline. Use corrected poses for reruns and provide a next-unreviewed shortcut. Keep explicit confirmation. |
| P1 | **A single camera cannot establish reliable depth.** The 3D world landmarks come from MediaPipe and remain independent of refined 2D joints and user corrections. A clean 2D wrist can disagree with the 3D view. | Mark the source and uncertainty beside the view. Prioritize calibrated side-on 2D and supported views before more 3D controls. |
| P2 | **Review work is hard to move between people.** [Drawing.tsx](../app/app/Drawing.tsx#L271) exports a PNG. Full projects need a separate original video. A coach cannot send a timed replay or sort this week's athletes within the app. | Export a short annotated MP4, a still with the cue, and confirmed timing CSV. Add a local index after validating handoff. |
| P2 | **Camera and capture limits are easy to miss.** [main.py](../backend/main.py#L111) samples at an integer stride. A 25 fps clip gets 12.5 samples/s in Standard. The 120-second limit concerns analysis, but the 1 GB limit concerns the whole file. [Studio.tsx](../app/app/Studio.tsx#L2080) treats notes outside the main edit history, so undoing an older action can also revert later notes. | Show the actual analysis rate and capture constraints before analysis. Test variable frame rate and separate note undo from pose history. |

**Already addressed here.** Arm localization, local search following a distant post-loss detection, refusal to adopt a distant person solely because time elapsed, and opt-in timing with undo and stale suggestion cleanup. The benchmark records the cost in speed and lost samples. A local spatial rule can still be fooled when athletes overlap. A missed dissolve may need a manual transition. The existing editor's confirmed-event model and original image-plane corrections are worth keeping.

## Implementation update

The follow-up build adds compact project saves with a 192 MiB ceiling, annotated
MP4 export with primary audio, two-recording comparison, local athlete history
and experimental paddle and waterline observations. The audit above records
the original gaps. See the [review workflow](STROKE-REVIEW.md) and
[coverage measurements](benchmarks/arms-v3/README.md#paddle-and-waterline-follow-up).
Independent contact labels and pilot adoption evidence remain outstanding.

## Original priorities

1. **First two weeks — make the result trustworthy and portable.** Fix the save ceiling. Add filming guidance for a stable, side-on 10–20 second clip with both blades visible and clear water. Add a trim-to-share export with overlays and a coach-written cue. Success means a recipient can watch the marked stroke on a phone without Stroke, a login or the original project.
2. **Weeks 3–6 — compare two real attempts.** Link two projects, select a confirmed catch in each, synchronize playback and provide normal-time and normalized-cycle views. Always label time stretching. Show each side's contact distribution and count at comparable pace. Add CSV export with shot, time, side, event, source and review state.
3. **Weeks 7–12 — earn automatic contact detection.** Build a consented, session-separated test set. Have two coaches label first blade contact and final release independently, with obscured frames unscorable. Keep immersion and extraction distinct from entry and release as in the [sprint kayak video methodology](https://pmc.ncbi.nlm.nih.gov/articles/PMC6341952/). Test a blade-specific model plus a clip-level waterline, evaluate each side, and abstain on edits or splash. The [canoe sprint waterline study](https://openaccess.thecvf.com/content_CVPRW_2020/papers/w53/von_Braun_Utilizing_Mask_R-CNN_for_Waterline_Detection_in_Canoe_Sprint_Video_CVPRW_2020_paper.pdf) is a useful starting point.
4. **Only after pilots** add athlete folders, batch analysis and import of real timestamped sensor files. Defer rosters, billing, chat, leaderboards, synthetic “perfect” technique, power estimates and native mobile editing. K2/K4 synchronization should wait for verified multi-person identities.

### Pilot scorecard

Use identical clips with the current workflow and each alternative. Randomize the order. Include a clean side view, a crossing, glare and a partially hidden blade. Ask the coach to deliver a correction and the paddler to compare a second session without help. Count failed attempts as well as time on successful ones.

- Proposed thresholds for a paid pilot are a 30% reduction in median coach review time, 9 of 12 paddlers completing the first review unaided and at least 6 returning with a second clip. Record how many accept the actual price. These are decision thresholds, not observed conversion rates.
- Before enabling automatic events by default, measure one-to-one same-side event precision and recall at ±2 source frames at 30 fps, signed timing bias, unscorable rate, wrong-athlete seconds, corrections per minute and CPU time per video minute. Publish counts by camera view. Require at least 90% precision and 80% recall on independent supported-view footage, and compare disagreement with the coaches' own disagreement before tightening thresholds.
- If people like the overlay but still send a separate screen recording or cannot explain what changed next week, the product has missed its goal. Fix that before funding more model work.
