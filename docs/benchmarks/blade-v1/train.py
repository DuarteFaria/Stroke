"""Offline training only. Run from the repository root with a new output file."""
import argparse
from pathlib import Path

import cv2
import numpy as np
import torch
from torch import nn


class Ensemble(nn.Module):
    def forward(self, x):
        gray = self.m12(x[:, 1:2]).sigmoid()
        spatial = self.m16(x[:, 1:]).sigmoid()
        contrast = self.m20(torch.cat([x[:, 1:2], x[:, :1], x[:, 2:]], 1)).sigmoid()
        return (gray + spatial + contrast) / 3


def train(samples, width, steps, angle, shift, spread, weight):
    np.random.seed(1234)
    torch.manual_seed(1234)
    layers = []
    channels = {12: 1, 16: 3, 20: 4}[width]
    for i in range(6):
        n = width if i < 2 else 2 * width
        layers.extend([nn.Conv2d(channels, n, 3, stride=2 if i in (0, 2) else 1, padding=1, bias=False),
                       nn.BatchNorm2d(n), nn.ReLU()])
        channels = n
    net = nn.Sequential(*layers, nn.Conv2d(channels, 1, 1)).to(memory_format=torch.channels_last)
    opt = torch.optim.AdamW(net.parameters(), lr=.004)
    schedule = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=.006, total_steps=steps, pct_start=.1)
    coords = np.mgrid[:20, :16][::-1].transpose(1, 2, 0) * 8 + [19, 3]
    for _ in range(steps):
        inputs, targets = [], []
        for j in np.random.choice(len(samples), 20):
            gray, tip = samples[j]
            m = cv2.getRotationMatrix2D((80, 32), np.random.uniform(-angle, angle), np.random.uniform(.8, 1.08))
            m[:, 2] += np.random.uniform(-shift, shift, 2)
            if np.random.rand() < .5:
                m[0] *= -1
                m[0, 2] += 160
            v = None if tip is None else m @ [*tip, 1]
            m[:, 2] -= [16.5, .5]
            patch = cv2.warpAffine(gray, m * .5, (64, 80)).astype(np.float32) / 128 - 1
            patch = np.clip(patch * np.random.uniform(.7, 1.3) + np.random.uniform(-.35, .35), -1, 1)
            if np.random.rand() < .25:
                patch = cv2.GaussianBlur(patch, (3, 3), .8)
            if width == 20 and np.random.rand() < .12:
                v = np.random.uniform([56, 52], [105, 150])
                pt = (int((v[0]-16)/2), int(v[1]/2))
                top = (int(np.random.uniform(25, 40)), 0)
                ink = np.random.uniform(-1, -.55)
                cv2.line(patch, top, pt, ink, np.random.randint(1, 3))
                if pt[1] > 40:
                    half = np.random.randint(4, 17)
                    center = (int(pt[0]+(top[0]-pt[0])*half/pt[1]), pt[1]-half)
                    tilt = np.degrees(np.arctan2(top[0]-pt[0], pt[1]))
                    cv2.ellipse(patch, center, (np.random.randint(2, 7), half), tilt, 0, 360, ink, -1)
                patch = cv2.GaussianBlur(patch, (3, 3), .65)
            fields = [patch]
            if width == 20:
                fields.append(cv2.blur(patch, (13, 5)) - patch)
            if width != 12:
                fields.extend([np.broadcast_to(np.linspace(-1, 1, 80, dtype=np.float32)[:, None], patch.shape),
                               np.broadcast_to(abs(np.linspace(-1, 1, 64, dtype=np.float32)), patch.shape)])
            inputs.append(fields)
            targets.append(np.zeros((20, 16)) if v is None else np.exp(-np.sum((coords-v)**2, axis=2)/spread))
        x = torch.from_numpy(np.array(inputs))
        y = torch.from_numpy(np.array(targets, dtype=np.float32)[:, None])
        opt.zero_grad()
        loss = nn.functional.binary_cross_entropy_with_logits(net(x), y, weight=1 + weight*y)
        loss.backward()
        opt.step()
        schedule.step()
    return net.eval()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    if args.output.exists():
        parser.error('Choose an unused output path.')
    cv2.setNumThreads(1)
    torch.set_num_threads(5)
    crops = np.load('.local/blade-crops.npz')
    samples = [(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), None if tip[0] < 0 else tip)
               for im, tip in zip(crops['images'], crops['tips'])]
    model = Ensemble()
    model.m12 = train(samples, 12, 600, 12, 8, 85, 25)
    model.m16 = train(samples, 16, 800, 6, 4, 64, 14)
    model.m20 = train(samples, 20, 900, 8, 4, 80, 20)
    torch.onnx.export(model.eval(), torch.rand((2, 4, 80, 64)), str(args.output), dynamo=False, opset_version=13)
