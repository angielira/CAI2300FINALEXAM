"""Build the offline stand-in for Google's selfie_segmenter.tflite, for tests only (never shipped).

The app downloads its model from Google's storage, which the build sandbox cannot reach. Google's
older npm package @mediapipe/selfie_segmentation ships the selfie-segmentation network as
selfie_segmentation.tflite, but without the TFLite metadata ImageSegmenter needs ("Input tensor has
type float32: it requires specifying NormalizationOptions metadata"). This script adds that metadata
with Google's MediaPipe metadata writer: input normalised to 0..1 (mean 0, std 255), one label "person".

Needs: npm i @mediapipe/selfie_segmentation@0.1.1675465747 (in any folder), and a Python 3.11 venv
with pip install mediapipe==0.10.21 (newer wheels lack the metadata extension).
Run:   /path/to/py311/bin/python tests/browser/make_model_fixture.py <npm folder>/node_modules/@mediapipe/selfie_segmentation/selfie_segmentation.tflite
Output: tests/browser/fixtures/selfie_segmentation_with_metadata.tflite (git-ignored)
"""
import os, sys
from mediapipe.tasks.python.metadata.metadata_writers import image_segmenter, metadata_writer

HERE = os.path.dirname(os.path.abspath(__file__))
src = sys.argv[1]
dst = os.path.join(HERE, "fixtures", "selfie_segmentation_with_metadata.tflite")
writer = image_segmenter.MetadataWriter.create(open(src, "rb").read(), input_norm_mean=[0.0], input_norm_std=[255.0],
                                               labels=metadata_writer.Labels().add(["person"]))
model, _ = writer.populate()
os.makedirs(os.path.dirname(dst), exist_ok=True)
open(dst, "wb").write(model)
print("wrote", dst, len(model), "bytes")
