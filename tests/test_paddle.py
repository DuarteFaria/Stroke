import cv2
import numpy as np
from backend.paddle import BladeDetector, observe_paddle, stabilize_paddle


def test_visible_shaft_must_reach_the_image_boundary_for_contact():
    image = np.full((300, 400, 3), 210, np.uint8)
    hands = {15: dict(x=.4, y=.2, v=1), 16: dict(x=.6, y=.5, v=1)}
    args = (hands, 400, 300, np.array([200, 190]), 100, BladeDetector())
    assert observe_paddle(image, *args) == {}
    image[235:] = 110
    edge = observe_paddle(image, *args)
    assert abs(edge['waterline'][1]*300 - 235) < 4
    assert 'shaft' not in edge
    cv2.line(image, (160,60), (275,190), (15,15,15), 6)
    raised = observe_paddle(image, *args)
    assert abs(raised['shaft'][3]*300 - 190) < 8
    assert 'contact' not in raised
    cv2.line(image, (275,190), (316,235), (15,15,15), 13)
    assert observe_paddle(image, *args)['contact'] == 'Right'
    cv2.line(image, (260,173), (316,235), (0,215,255), 16)
    assert observe_paddle(image, *args)['contact'] == 'Right'
    hands[16]['v'] = .1
    assert 'shaft' not in observe_paddle(image, *args)


def test_offset_grip_and_black_blade_above_sloping_waterline():
    image = np.full((300, 400, 3), 210, np.uint8)
    cv2.fillPoly(image, [np.array([[0,256],[400,296],[400,299],[0,299]])], (100,100,100))
    cv2.line(image, (160,60), (260,173), (0,0,0), 6)
    cv2.line(image, (260,173), (316,235), (0,0,0), 16)
    hips, detector = np.array([200,190]), BladeDetector()
    for width in (400, 300):
        hands = {15: dict(x=172/width, y=.2, v=1), 16: dict(x=240/width, y=.5, v=1)}
        result = observe_paddle(image[:,:width], hands, width, 300, hips, 100, detector)
        _, height, slope, _ = result['waterline']
        assert abs(height*300 - 276) < 3 and abs(slope*300/width - .1) < .02
        assert 'contact' not in result
        if width == 400:
            assert np.linalg.norm(np.array(result['shaft'][2:])*[400,300] - [316,235]) < 10
        else:
            assert 'shaft' not in result


def test_isolated_glare_and_tip_spikes_do_not_change_contact_across_cuts():
    frames = [dict(t=i/15, points={15: dict(y=.2), 16: dict(y=.4)},
                   shaft=[.4,.2,.6,.7], waterline=[.5,y,0,.2]) for i,y in enumerate([.7,.5,.7])]
    frames[2]['breakBefore'] = True
    stabilize_paddle(frames, 400, 300)
    assert frames[1]['waterline'][1] == .5
    del frames[2]['breakBefore']
    stabilize_paddle(frames, 400, 300)
    assert frames[1]['waterline'][1] == .7 and frames[1]['contact'] == 'Right'
    frames[1]['shaft'][2] = .25
    stabilize_paddle(frames, 400, 300)
    assert 'shaft' not in frames[1] and 'contact' not in frames[1]
