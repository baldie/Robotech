"""Offline checks without a model, network connection or GPU."""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from train import ROOT, prepare


class LabTest(unittest.TestCase):
    def test_invalid_download(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "tinydecide.js").write_bytes(b"corrupt")
            with self.assertRaisesRegex(ValueError, "Invalid digest"):
                prepare(root, root)

    def test_projection_roundtrip(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            # No model imports needed on the cached path.
            (root / "tinydecide.js").write_text("export class TinyDecide {}")
            (root / "extract.mjs").write_bytes((ROOT / "extract.mjs").read_bytes())
            data = dict(dh=2, scale=0.5, rows=[dict(q=[1, 2], opts=[[1, 0], [0, 1]])])
            (root / "features.json").write_text(json.dumps(data))
            weights = dict(A=[1, 0, 0, 2], O=[1, 0, 0, 1])
            path = root / "head.json"
            path.write_text(json.dumps(weights))
            cmd = ["node", "extract.mjs", "--verify"]
            subprocess.run(cmd, check=True, cwd=root)
            self.assertEqual(json.loads((root / "restored.json").read_text()), [[0.5, 2]])
            weights["A"].pop()
            path.write_text(json.dumps(weights))
            bad = subprocess.run(cmd, cwd=root, capture_output=True)
            self.assertNotEqual(bad.returncode, 0)
            self.assertIn(b"invalid projection", bad.stderr)


if __name__ == "__main__":
    unittest.main()
