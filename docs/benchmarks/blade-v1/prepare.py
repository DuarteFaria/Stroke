"""Decode the labeled training crops using the analyzer's OpenCV version."""
import json
from pathlib import Path

import cv2
import numpy as np


if __name__ == '__main__':
    cv2.setNumThreads(1)
    samples = []
    labels = json.loads(Path(__file__).with_name('labels.json').read_text())
    for name, rows in labels.items():
        if name == 'racing':
            continue
        cap = cv2.VideoCapture(f'docs/videos/{name}.mp4')
        index = -1
        for frame, x, y, a, b, tip in rows:
            while index < frame:
                if not cap.grab():
                    raise RuntimeError(f'Cannot decode {name} frame {frame}')
                index += 1
            matrix = np.array([[a, b, x], [-b, a, y]])
            patch = cv2.warpAffine(cap.retrieve()[1], matrix, (160, 160),
                                   flags=cv2.WARP_INVERSE_MAP | cv2.INTER_LINEAR)
            samples.append((patch, tip if tip is not None else [-1,-1]))
        cap.release()
    Path('.local').mkdir(exist_ok=True)
    np.savez_compressed('.local/blade-crops.npz', images=[x for x,_ in samples], tips=[t for _,t in samples])
