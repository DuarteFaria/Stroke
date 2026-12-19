from pathlib import Path
from hashlib import file_digest
from urllib.request import urlretrieve
from zipfile import ZipFile
root=Path(__file__).resolve().parent.parent
for variant in ('full','heavy'):
    model=root/'models'/f'pose_landmarker_{variant}.task'
    model.parent.mkdir(exist_ok=True)
    if not model.exists():
        temp=model.with_suffix('.download')
        urlretrieve(f'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_{variant}/float16/1/pose_landmarker_{variant}.task',temp)
        temp.replace(model)
    print('Pose model ready:',model)

model = root / 'models' / 'rtmpose-l-384.onnx'
if not model.exists():
    archive = model.with_suffix('.zip')
    urlretrieve('https://download.openmmlab.com/mmpose/v1/projects/rtmposev1/onnx_sdk/'
                'rtmpose-l_simcc-body7_pt-body7_420e-384x288-3f5a1437_20230504.zip', archive)
    with archive.open('rb') as source:
        if file_digest(source, 'sha256').hexdigest() != 'fed40dcfafdbadaebaa9681569f6594220313bd90f29d8ff039256076745f349':
            raise ValueError('RTMPose archive checksum mismatch')
    with ZipFile(archive) as bundle:
        temp = model.with_suffix('.download')
        temp.write_bytes(bundle.read(next(n for n in bundle.namelist() if n.endswith('/end2end.onnx'))))
        temp.replace(model)
    archive.unlink()
print('Pose model ready:', model)
