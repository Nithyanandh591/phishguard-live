import json
import numpy as np, pandas as pd, onnxruntime as ort
from features import ROOT, features

urls = list(pd.read_csv(ROOT / "shared/test_urls.csv").url)
X = np.array([features(u) for u in urls], dtype=np.float32)
scores = ort.InferenceSession("url_model.onnx").run(["score"], {"features": X})[0][:, 0]
data = {u: round(float(s), 6) for u, s in zip(urls, scores)}
(ROOT / "shared/expected_scores.json").write_text(json.dumps(data, indent=2))
print(len(data), "scores saved")
