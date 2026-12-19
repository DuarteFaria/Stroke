"""Image evidence for a visible paddle and the local hull/water boundary."""
from pathlib import Path
import cv2
import numpy as np


def blade_gray(bgr):
    # Saturated yellow and orange blades can match the water's luminance.
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    return cv2.min(gray, cv2.add(bgr.min(axis=2), 55))


class BladeDetector:
    def __init__(self):
        self.net = cv2.dnn.readNetFromONNX(str(Path(__file__).with_name('blade.onnx')))
        self.input = np.empty((2, 4, 80, 64), np.float32)
        self.input[0, 2] = np.linspace(-1, 1, 80)[:, None]
        self.input[0, 3] = abs(np.linspace(-1, 1, 64))

    def endpoint(self, image, matrix):
        # The lower wrist sits at (80,32) in a 160px crop, 64px per torso.
        patch = cv2.warpAffine(image, matrix, (160,160), flags=cv2.WARP_INVERSE_MAP | cv2.INTER_LINEAR)
        # Recover local contrast lost when small blades are upsampled into the crop.
        patch = cv2.addWeighted(patch, 1.5, cv2.GaussianBlur(patch, (0,0), 2), -.5, 0)
        gray = blade_gray(patch)
        view = cv2.resize(gray[:,16:144], (64,80)).astype(np.float32)/128 - 1
        self.input[0, 0] = cv2.blur(view, (13,5)) - view
        self.input[0, 1] = view
        self.input[1] = self.input[0,:,:,::-1]
        self.net.setInput(self.input)
        direct, flipped = self.net.forward()[:,0]
        heat = (direct + flipped[:,::-1]) * .5
        y,x = np.mgrid[3:160:8,19:144:8]
        # Reject cut-off ends using image bounds, including on pure black blades.
        px, py = matrix @ np.stack((x.ravel(),y.ravel(),np.ones(x.size)))
        margin = 4*np.linalg.norm(matrix[:,0])
        inside = (px >= margin) & (px < image.shape[1]-margin) & (py >= margin) & (py < image.shape[0]-margin)
        heat[(y < 50) | (abs(x-80) > 36) | ~inside.reshape(heat.shape)] = 0
        heat[y < 56] *= .75
        peak = np.unravel_index(heat.argmax(), heat.shape)
        if heat[peak] < .55:
            return None
        weights = heat**2 * ((x-x[peak])**2 + (y-y[peak])**2 < 14**2)
        return matrix @ [np.average(x, weights=weights), np.average(y, weights=weights), 1]


def observe_paddle(image, points, width, height, hips, length, detector):
    if length < 24:
        return {}
    scale = np.array([width, height])
    center = hips / scale
    # Compare colour across the hull edge. Cap each column's vote so a
    # reflection or a single high-contrast logo cannot dominate the line.
    s = length / 80
    patch = cv2.warpAffine(image, np.array([[s, 0, hips[0]-96*s], [0, s, hips[1]+10*s]]),
                           (193, 85), flags=cv2.WARP_INVERSE_MAP | cv2.INTER_LINEAR,
                           borderMode=cv2.BORDER_REPLICATE)
    edge = cv2.absdiff(patch[5:], patch[:-5]).max(axis=2)
    support = cv2.blur(np.minimum(edge, 65).astype(np.float32), (1, 3))
    x = np.arange(-96, 97)
    slopes = np.arange(-.15, .16, .025)
    rows = np.arange(14, 66)
    y = rows[:, None, None] + np.rint(slopes[:, None]*x).astype(int)
    votes = support[y, x+96].mean(axis=2)
    i, j = np.unravel_index((votes - .16*abs(rows[:, None]-28)).argmax(), votes.shape)
    result = {}
    if votes[i, j] >= 22 and 0 <= center[0] <= 1:
        water = hips[1] + (rows[i]+12.5)*s
        if water < height and water >= 0:
            result['waterline'] = [float(center[0]), float(water/height), float(slopes[j]*width/height), float(length/width)]

    if min(points[k]['v'] for k in (15, 16)) < .4:
        return result
    hands = np.array([[points[k]['x'], points[k]['y']] for k in (15, 16)]) * scale
    low = int(hands[1, 1] > hands[0, 1])
    delta = hands[low] - hands[1-low]
    distance = np.linalg.norm(delta)
    if not .48*length < distance < 2.5*length or delta[1] < .12*length:
        return result

    u = delta/distance
    normal = np.array([u[1], -u[0]])
    axes = np.column_stack((normal,u)) * (length/64)
    matrix = np.column_stack((axes, hands[low] - axes @ [80,32]))
    tip = detector.endpoint(image, matrix)
    if tip is None:
        return result

    # Wrist centres are offset from the grip. Fit the upper grip along
    # rays ending at the observed blade instead of projecting past it.
    offsets = np.arange(-.33,.34,.015)
    grips = hands[1-low] + offsets[:,None]*length*normal
    rays = grips[:,None] + np.linspace(.08,.94,64)[:,None]*(tip-grips[:,None])
    strip = rays[:,:,None] + normal*(length*np.array([-.16,-.08,0,.08,.16])[:,None])
    samples = cv2.remap(image,strip.reshape(len(offsets),-1,2).astype(np.float32),None,
                        cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
    gray = blade_gray(samples).reshape(len(offsets),-1,5).astype(np.float32)
    contrast = np.maximum(np.minimum(gray[:,:,1], gray[:,:,3]),
                          np.minimum(gray[:,:,0], gray[:,:,4])) - gray[:,:,2]
    strength = np.clip(contrast,0,80).mean(1)
    k = (strength - abs(offsets)*24).argmax()
    start = grips[k]
    if strength[k] < 12 or np.any(start < 0) or np.any(start >= scale):
        return result
    result['shaft'] = [*(start/scale).tolist(), *(tip/scale).tolist()]
    update_contact(result, points, width, height)
    return result


def update_contact(frame, points, width, height):
    frame.pop('contact', None)
    if 'waterline' in frame and 'shaft' in frame:
        x0,y0,slope,span = frame['waterline']
        x,y = frame['shaft'][2:]
        clearance = (y0 + slope*np.clip(x-x0,-span,span) - y)*height/(span*width)
        if -.25 <= clearance <= .14:
            frame['contact'] = 'Right' if points[16]['y'] > points[15]['y'] else 'Left'


def stabilize_paddle(frames, width, height):
    # Read unfiltered neighbours so a correction cannot propagate along the clip.
    lines = [f.get('waterline') for f in frames]
    shafts = [f.get('shaft') for f in frames]
    for i in range(1, len(frames)-1):
        a,b,c = frames[i-1:i+2]
        if b.get('breakBefore') or c.get('breakBefore') or c['t']-a['t'] > .2:
            continue
        if not all(lines[i-1:i+2]):
            continue
        x,y,slope,span = lines[i]
        before,after = lines[i-1],lines[i+1]
        if max(abs(x-before[0]), abs(x-after[0])) > .6*span:
            continue
        levels = [v + m*(x-u) for u,v,m,_ in lines[i-1:i+2]]
        b['waterline'] = [x, sorted(levels)[1], sorted([before[2], slope, after[2]])[1], span]
        if all(shafts[i-1:i+2]):
            tips = np.array([s[2:] for s in shafts[i-1:i+2]]) * [width,height] / (span*width)
            if np.linalg.norm(tips[0]-tips[2]) < .4 and min(np.linalg.norm(tips[[0,2]]-tips[1],axis=1)) > .8:
                del b['shaft']
        update_contact(b, b['points'], width, height)
