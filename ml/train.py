import numpy as np, pandas as pd, onnx, onnxruntime as ort
from onnx import helper, TensorProto
from onnxmltools import convert_xgboost
from onnxmltools.convert.common.data_types import FloatTensorType
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier
from features import features
import re
def load(name):
    df = pd.read_csv(f"data/processed/{name}.csv")
    urls = [re.sub(r"^\s*(https?://)?", "https://", u, flags=re.I) for u in df.url]
    rows = [features(u) for u in urls]
    keep = [r is not None for r in rows]
    X = np.array([r for r in rows if r is not None], dtype=np.float32)
    return X, df.label[keep].to_numpy()

X, y = load("train")
Xv, yv = load("val")
print("train rows:", len(y), "val rows:", len(yv))

def report(name, model):
    model.fit(X, y)
    s = model.predict_proba(Xv)[:, 1]
    t = np.quantile(s[yv == 0], 0.99)
    print(name, "threshold", round(float(t), 3),
          "recall", round(float((s[yv == 1] >= t).mean()), 3),
          "false positives", round(float((s[yv == 0] >= t).mean()), 3))
    return s

report("logistic", make_pipeline(StandardScaler(), LogisticRegression(max_iter=1000)))
model = XGBClassifier(n_estimators=200, max_depth=5, learning_rate=0.1)
scores = report("xgboost", model)

onx = convert_xgboost(model, initial_types=[("features", FloatTensorType([None, 20]))], target_opset=12)
g = onx.graph
probs = g.output[1].name
for name, value in [("starts", 1), ("ends", 2), ("axes", 1)]:
    g.initializer.append(helper.make_tensor(name, TensorProto.INT64, [1], [value]))
g.node.append(helper.make_node("Slice", [probs, "starts", "ends", "axes"], ["score"]))
del g.output[:]
g.output.append(helper.make_tensor_value_info("score", TensorProto.FLOAT, [None, 1]))
onnx.save(onx, "url_model.onnx")

out = ort.InferenceSession("url_model.onnx").run(None, {"features": Xv})[0][:, 0]
print("max ONNX difference:", float(np.abs(out - scores).max()))