import numpy as np
import onnx
from onnx import helper, TensorProto, numpy_helper

N = 20  # feature count from docs/contracts.md

W = numpy_helper.from_array(np.zeros((N, 1), dtype=np.float32), name="W")
B = numpy_helper.from_array(np.full((1,), -4.0, dtype=np.float32), name="B")

nodes = [
    helper.make_node("MatMul", ["features", "W"], ["z"]),
    helper.make_node("Add", ["z", "B"], ["z2"]),
    helper.make_node("Sigmoid", ["z2"], ["score"]),
]
graph = helper.make_graph(
    nodes,
    "dummy_url_model",
    [helper.make_tensor_value_info("features", TensorProto.FLOAT, [1, N])],
    [helper.make_tensor_value_info("score", TensorProto.FLOAT, [1, 1])],
    initializer=[W, B],
)
model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 13)])
model.ir_version = 8
onnx.checker.check_model(model)
onnx.save(model, "extension/public/models/dummy_url_model.onnx")
print("saved dummy_url_model.onnx with", N, "features")