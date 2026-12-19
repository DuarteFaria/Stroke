# Paddle endpoint tests · 16 December 2026

Use **Deteção → Detetar a minha remada** to refresh old analyses. Open
**Tempos**, check **Mostrar deteção da pagaia e água** and step through a stroke.
The yellow dot follows the visible end, which can be a shaft disappearing
into the water. A filled dot indicates possible contact. Confirm events by eye.

## What changed

The earlier detector walked along a dark line through both hands. It tended
to stop at the grip, extend through the water or follow a rail on the kayak.
A small neural network now predicts the endpoint from a rotated view of the
lower hand and surrounding water. Three heatmaps contribute equally. The
first uses grayscale, the second includes position and the third adds local
contrast and trained on additional synthetic shafts and blades. Each sees
the patch and its mirror. The runtime fits the shaft back to the upper
grip and rejects weak contrast and clipped ends. The waterline search reaches
farther below the hips for foreshortened views. Saturated blades get extra
contrast. Yellow and orange were checked on synthetic inputs only.

## Results

The reference is a provisional visual annotation made on a 160 × 160
wrist-aligned crop. A hit is within 12 crop pixels of the visible endpoint,
equivalent to 18.75% of projected torso length. The sample requires a usable
pose and two separated wrists. It excludes ambiguous labels. It does not
measure how often pose estimation succeeds or whether a stroke was timed
correctly.

| Standard mode | Visible ends | Hits | Misplaced | Missed | Detections on negatives |
| --- | ---: | ---: | ---: | ---: | ---: |
| Separate racing video, previous | 35 | 11 | 17 | 7 | 1/4 |
| Separate racing video, new | 35 | 28 | 3 | 4 | 0/4 |
| Development clips, previous | 126 | 47 | 54 | 25 | 35/102 |
| Development clips, new | 126 | 101 | 16 | 9 | 7/102 |

The development rows include training examples. The racing footage was
excluded from training but inspected during model selection. These data are
too small for a general accuracy claim. The local racing clip is CanoeSport’s
[Kopasz Bálint technique video](https://www.youtube.com/watch?v=76RXnYuuc3w),
sampled over 0–4, 33–37, 43–47 and 53–56 seconds. It is not redistributed.
In another distant recreational clip the tracker supplied too few usable
poses to evaluate blade accuracy.

### Model selection

Each fold withheld whole clips. Group 1 contained front1, tech1 and shortclose1.
Group 2 contained both back and both multiple clips. Group 3 contained side1,
diagonal1 and both sideTransition clips. The duplicate diagonalTransition1
opening was excluded from training and labeling. Results below compare
endpoint candidates before the final shaft check. Thresholds were chosen on
these folds. The final ensemble uses 0.55 to keep more short contact windows.

| Candidate | Threshold | Hits / 126 | Misplaced | Detections / 102 negatives |
| --- | ---: | ---: | ---: | ---: |
| Extra Trees, local contrast features | 0.55 | 48 | 23 | 11 |
| Grayscale CNN | 0.65 | 77 | 12 | 16 |
| Position-aware CNN | 0.55 | 73 | 15 | 12 |
| Contrast CNN | 0.65 | 79 | 16 | 17 |
| Ensemble, conservative | 0.625 | 75 | 8 | 4 |
| Ensemble, selected | 0.55 | 80 | 15 | 16 |

Across the original 12 clips the number of frames with a drawn shaft fell
from 332 to 270 of 810. Possible contact increased from 78 to 100 samples.
Five of 24 suggested stroke pairs used image-supported timing, previously
four. The others still use wrist estimates. Occlusion, spray, another
athlete, near-horizontal wrists or a tight crop can leave the overlay blank.

## Studio update · 17 December 2026

The ONNX weights stayed the same. We tested unsharp masking at strengths
0, 0.5, 1 and 1.5 on the rotated crop with a Gaussian sigma of 2. At 0.5
the racing clip had 29 hits on 35 visible endpoints and no detections on
four negatives. Development clips had 103 hits on 126, with 7 detections on
102 negatives. Strength 1 increased development false detections to 9.

For a separate stress test, we resized the entire source frame using area
sampling and JPEG quality 45, then scaled the existing wrist crop transform.
At both 640 × 360 and 320 × 180 the racing clip had 28 hits with and without
the selected sharpening. The labels were used to choose the setting. The
test holds pose fixed and does not measure degraded pose detection.

On the 12 original clips with cached standard poses, visible shafts changed
from 270 to 279 of 810 samples. Possible contacts changed from 100 to 103.
For 627 consecutive same-shot triples with a waterline in all three frames,
the middle height differed from the mean of its neighbors by more than
20 pixels in 111 cases before filtering and 65 afterwards. Median deviation
fell from 4.41 to 2.34 pixels. These numbers measure jitter. A stable line
can still follow the hull or reflection, so confirm the timing in the video.

## Reproducing the model

The app ships [the ONNX weights](../../../backend/blade.onnx) and uses
OpenCV on CPU. No PyTorch installation is needed for use.
SHA-256 `8566960d8e00ef7f85a4b9041dcbfe2e588a6db71648de811eb5158b9901e0dc`.

[Labels](labels.json) store the zero-based frame number, x and y origin,
two rotation/scale coefficients a and b, and the visible end or null when
no endpoint should be returned. To convert crop coordinates (u,v) to video
pixels use (x + a·u + b·v, y − b·u + a·v). The wrist sits at (80,32).
The 39 racing samples are excluded by the crop preparation script.

From the repository root, run `.venv/Scripts/python.exe docs/benchmarks/blade-v1/prepare.py`
with the analyzer environment (OpenCV 5.0.0). Then run
`python docs/benchmarks/blade-v1/train.py .local/candidate.onnx` in a separate
training environment with PyTorch 2.9.1 CPU, OpenCV 4.12.0, NumPy 2.4.0
and ONNX 1.23.2. The output path must be unused. Different decoders,
OpenCV versions and CPU kernels can change the weights.
