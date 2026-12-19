# Arm detection benchmark

16 December 2026 · Windows x64, i7-13700KF, Python 3.12.14, OpenCV 5.0.0, MediaPipe 1.0.1. Fresh baseline at a10c30e versus the local changes. Whole clips, full frame, automatic cuts, CPU. Times include loading models and decoding. Single runs at different desktop loads, so treat them as approximate.

**Choose Standard first.** Detailed samples twice as often on these videos, costs more and did worse on the multi-athlete and fade examples. Select a region when the athlete matters. Mark dissolves explicitly.

| Measurement | Old Standard | New Standard | Old Detailed | New Detailed |
| --- | ---: | ---: | ---: | ---: |
| Within 15 px, misses included | 72/113 | **101/113** | 93/113 | 96/113 |
| Wrists within 15 px | 40/59 | 57/59 | 52/59 | 54/59 |
| Elbows within 15 px | 32/54 | 44/54 | 41/54 | 42/54 |
| Median error on available points | 11.10 px | 4.60 px | 7.02 px | 4.55 px |
| Over 30 px / unavailable | 20 / 0 | 1 / 4 | 11 / 0 | 1 / 7 |
| Within 15 px excluding both group clips and sideTransition1 | 55/83 | 78/83 | 74/83 | 76/83 |
| Frames with any pose | 799/810 | 791/810 | 1,607/1,614 | 1,563/1,614 |
| Elapsed time across 12 clips | 19.91 s | 59.36 s | 74.65 s | 192.08 s |

These are spot checks. [points.json](points.json) contains 113 approximate assistant-read positions on 35 frames from the original footage. Each row gives the zero-based frame number, left elbow, right elbow, left wrist and right wrist at 640×360. Null means unscored. The sources are 1920×1080 at 30 fps. A hit is at most 15 pixels Euclidean distance, regardless of confidence. This tolerance is generous for small athletes. Missed poses count against hits and are excluded from the median.

Frames are near 20%, 50% and 80% of each clip, except the three consecutive known diagonal1 problem frames, samples outside the sideTransition1 blend and the omitted duplicated diagonalTransition1 opening. The target in multiple2 was the initially acquired right-hand paddler. In multiple1 it was the blue-shouldered paddler. The six originally reserved clips went from 34 to 49 hits out of 51 in Standard. Both groups were examined during model selection. Some clips share imagery, and the set mixes kayak and single-blade canoe. This is not a blind holdout. Side labels and positions need independent review. No claims about correction minutes, unseen users, legs or 3D follow from these data.

| Clip | Labels | Standard hits before → after | Detailed hits before → after |
| --- | ---: | ---: | ---: |
| diagonal1 | 12 | 4 → 10 | 12 → 9 |
| back2 | 8 | 7 → 8 | 8 → 8 |
| side1 | 12 | 12 → 12 | 12 → 12 |
| shortclose1 | 9 | 5 → 7 | 7 → 7 |
| multiple2 | 9 | 2 → 8 | 0 → 4 |
| sideTransition1 | 12 | 8 → 7 | 11 → 7 |
| back1 | 8 | 6 → 8 | 7 → 8 |
| diagonalTransition1 | 5 | 4 → 5 | 4 → 5 |
| front1 | 10 | 5 → 9 | 7 → 8 |
| multiple1 | 9 | 7 → 8 | 8 → 9 |
| sideTransition2 | 11 | 4 → 11 | 9 → 11 |
| tech1 | 8 | 8 → 8 | 8 → 8 |

## Model choice

Compared both shipped MediaPipe pipelines and two [OpenMMLab RTMPose Body7 ONNX variants](https://github.com/Tau-J/rtmlib#pose-estimators) on the same baseline torso crops. In the initial unguarded comparison Medium 256×192 scored 101/113 Standard and 95/113 Detailed. Large 384×288 scored 100 and 97. The small differences do not establish a universal winner. I picked Large for both settings for its lower median in the initial Standard comparison and consistent reserve results. Its ONNX file adds 111,117,190 bytes before compression. Setup checks the archive SHA-256. Extracted model SHA-256 is 62425affc6b9edba8f8a65f55f5e278fec5d905d0c90578e0f8503bdf3954587.

MediaPipe supplies the torso, other joints, tracking and unmodified world coordinates. RTMPose uses original pixels in the chosen region. It can replace individual 2D elbows and wrists when the shoulder center agrees, score is at least 0.4 and the result is in bounds. Scores are not calibrated probabilities. Frame model names record whether RTMPose contributed. The raw overlay represents the combined 2D output. The original MediaPipe arm positions are not saved separately.

## Tracking and timing

- On multiple2, Standard put the left shoulder in the right half on 47/119 samples before and 115/119 after. The other four samples are now blank. Detailed went from 28/238 to 210/238 with 28 blanks. This proxy only works for these widely separated paddlers. Selecting the original left-hand region (x .02, y .15, width .50, height .70) kept that shoulder in the left half on 119/119 Standard samples both with and without following.
- A jump without a detection gap can still be missed. Nearby athletes can still be confused. Rejecting distant reacquisitions can delay recovery when a camera dissolves. Marking 1.55–2.45 s on sideTransition1 recovered a pose at 2.4667 s, the first available Standard sample.
- The wrist-height heuristic proposed **24 pairs in Standard and 19 in Detailed** before review across all 12 videos. No pairs on back1, back2 or shortclose1. These are candidate counts only. Use **Tempos → Sugerir entradas e saídas** for double-bladed kayak clips.
- Visual checks at 30 source fps in Standard put the side1 right suggestion at frames 10/34, near visible contact around 11–12 and release around 32–34. On front1 a suggested right entry at 34 is clearly late, with the blade already in the water around frame 8. The next left proposal at 52/82 is closer to visible contact around 52 and release around 86–88. This is why estimates remain opt-in, editable and excluded from confirmed timing until reviewed. These wrist-only measurements predate the image-based refinement below.

## Paddle and waterline follow-up

Reanalysing the same 12 videos in Standard took 77.7 s in one desktop run.
All 810 sampled poses, including missing observations, matched the saved
arm benchmark. OpenCV found a local waterline candidate on 673 samples, a
visible shaft candidate on 332 and possible contact on 78. Four of 24
suggested stroke pairs used image-supported timing. The rest retained the
wrist approximation. These are coverage counts. No independent blade or
waterline labels were available to estimate precision or recall.

On side1 the right suggestion moved to frames 12/32. On front1 the first
right suggestion moved to 8/42 and the following left to 58/88. The latter
entry is about six frames late by visual inspection. On diagonal1 the hull
hides the lower blade and the first left suggestion stays at 14/38 from
wrist motion. These examples informed tuning. Test on independent athletes,
views and water conditions before treating contact as a measurement.

## Reproduction

After setup, run the snippet from the repository root in PowerShell. Use the same reference file in both checkouts. It leaves projects untouched.

```powershell
@'
import json, math, statistics, time
from pathlib import Path
from backend.main import analyze, inspect_video

refs = json.loads(Path("docs/benchmarks/arms-v3/points.json").read_text())
for quality in ("standard", "detailed"):
    errors, total, seconds, poses, samples = [], 0, 0, 0, 0
    for clip, rows in refs.items():
        path = Path("docs/videos") / (clip + ".mp4")
        start = time.perf_counter()
        result = analyze(path, 0, inspect_video(path)["duration"], quality=quality)
        seconds += time.perf_counter() - start
        frames = {round(f["t"] * 30): f["points"] for f in result["frames"]}
        poses += result["detected"]
        samples += result["total"]
        for index, *labels in rows:
            for j, label in enumerate(labels, 13):
                if label is None:
                    continue
                total += 1
                if frames[index]:
                    p = frames[index][j]
                    errors.append(math.dist((p["x"] * 640, p["y"] * 360), label))
    print(quality, sum(e <= 15 for e in errors), total, statistics.median(errors),
          "missing", total - len(errors), "poses", poses, samples, "seconds", seconds)
'@ | .venv/Scripts/python.exe -
```
