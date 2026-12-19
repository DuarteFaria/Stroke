# Stroke timing review

The new flow is available in the source desktop build. Run `Start-Desktop.ps1`
from this checkout after building the UI; an older installed application does
not receive these changes automatically.

## Trying it

1. Select an athlete or use **Todos os atletas** for an unassigned recording. Click **Importar vídeo** and choose **Detetar a minha remada**.
2. Open **Tempos → Sugerir entradas e saídas** for optional double-blade
   suggestions, or use **1–4** to mark entries and exits manually. The automatic
   action reruns on the selected segment, replacing only unreviewed automatic
   suggestions. It uses the original analysis, independent of manual joint offsets.
3. Choose a pair in **Por rever**. Check the blade in the loop. Select **Entrada** or **Saída** to pause and use **−1** or **+1** to adjust the frame. Play resumes the loop. **Trocar lado** switches both marks. **Confirmar par** or **Ignorar** advances to the next pair. With keyboard focus on the video, Enter accepts and X skips.
4. For a single mark use **Ajustar**, **Marcar aqui** and **Concluir**. Undo with Ctrl+Z.
5. The header tabs open **Deteção** (trecho, detail and athlete area, then the
   main detection button), **Tempos** (review and timing) and
   **Sessão** (athlete, date, notes and **Experimental → Vista 3D**). **Editar ideal** and **Desenhar** sit next to **Apresentar**.
6. Save the `.stroke.json` project and keep its original video.

For feedback, send the saved project and identify the source clip. Tell us which
suggestions were early/late, on the wrong side, missing, or unnecessary, and where
the workflow felt confusing. These projects can supply reviewed examples, but
are not independent ground truth until checked by a knowledgeable reviewer.

## What the numbers mean

### Comparing strokes

In **Tempos**, confirm the source clock under **Tempo da gravação**. A clip slowed fourfold needs a factor of 4. Leave the clock unknown if speed varies or editing is unclear. The bars still replay the footage. The table shows calibrated mean contact, recovery and cycle time. A directional comparison requires three pairs on each side and a difference greater than four source frames after calibration. This is a conservative allowance for marking both ends on each side. It does not account for every source of error.

A contact time needs a confirmed catch/exit pair. Recovery and cycle duration
also need the next same-side catch and one confirmed opposite catch in between.
Ambiguous or unreviewed markers and camera cuts interrupt cycles. The final
contact pair can therefore have a contact time without a complete cycle.

For a desktop comparison smoke test on Windows, build the UI with
`pnpm exec vite build --config vite.desktop.config.ts` from `app`, then run
`.venv/Scripts/python.exe scripts/smoke_comparisons.py` from the repository root.
It uses synthetic annotations and `docs/videos/front1.mp4` for playback only;
an alternate local video of at least three seconds can be passed as an argument.
Screenshots are saved under `build/comparison-screenshots`.

### Timing summary

- One blade entry counts as one stroke. Cadence is 60 divided by the mean time
  between consecutive confirmed alternating catches in the selected segment. Three intervals are required for display.
- Time in water is the exit minus the preceding same-side catch. The displayed
  left/right values are means over complete confirmed pairs.
- Unreviewed markers interrupt pairing. Removed markers are ignored in all timing calculations. Missing exits, duplicate times,
  marked camera transitions, and tracking restarts do not form complete pairs.
- Legacy manual markers count as reviewed. New automatic markers never count
  until confirmed. Changing an existing marker requires confirmation again.
- There is no technique score, efficiency claim, or automatic coaching verdict.

## Reviewing a second session

Check the athlete and date under **Sessão**, then save the project. Open
**Tempos → Comparar sessões**. The list starts with the same athlete. Switch
to all athletes to include other recordings. Differences subtract the reference
session from the current session.
The desktop app remembers the associated video path. In the browser, choose the
second project and link its original video. A moved or renamed recording may need
to be restored to its original name before it can be linked.

Confirm a catch and exit on the same side in each recording. Select the strokes
to align at their catches. Original playback repeats until the shorter interval ends.
Normalized playback slows the shorter interval to align both endings. If both
strokes have a confirmed next same-side catch and a single intervening
opposite catch, the comparison includes recovery. Otherwise it covers the
water phase. CSV includes the athlete, source file, factor and marker provenance. Video timestamps remain unscaled. Physical duration fields are empty until the factor is known.

**Exportar → Exportar trecho MP4** renders the selected interval with the visible pose,
drawing layers and optional cue. It keeps the original primary audio
when present, even though the editor plays muted. Codec support varies. Audio
can have a short final packet extending beyond the selected end.

## Limits of automatic timing

The signed height difference between wrists approximates the tilt of a
double-bladed paddle. A three-sample median filters isolated reversals. The
detector looks for a bounded dip with enough vertical separation, then proposes
the first and last samples above 45% of peak separation. Low confidence, missing
poses, restarts, transitions and long gaps split the observation window.

Consecutive same-side blade observations near the estimated waterline, overlapping the wrist dip, can extend its bounds and support review of slower movements. **Pá provável** indicates this evidence. **Pulsos** indicates a wrist-only candidate. Rerun detection on older recordings and request suggestions again to use the current model.

This cannot establish blade contact. Check the original video, especially near
splash, occlusion and camera changes. Skip single-blade canoe footage. Some clips
produce no suggestions. A suggestion must be confirmed before it contributes
to a measurement. See the [video checks](benchmarks/arms-v3/README.md).
