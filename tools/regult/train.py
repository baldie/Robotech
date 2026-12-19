"""Fine-tune TinyDecide's two pretrained choice projections on frozen encoder rows."""
import argparse
import hashlib
import json
import subprocess
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
REV = "aa745b73a2db9a43bce731f0e8e5c90a6899fe2c"
HASHES = {
    "tinydecide.js": "577fb33b169b370711248b94bf4d9c6f61eda5f4f158710f177a96ffe74990d1",
    "meta.json": "2fb895cfb0cdd6b11fcfb5573033e846bf4defadb3c78b9989cccfeefe06758f",
    "model.bin": "23fe9d93f2eafadbe4dc686a7dc5f309fbcba9ea1a4873d457e75d17c5bf3441",
}


def prepare(work, source=None):
    for name, digest in HASHES.items():
        if source:
            data = (source / name).read_bytes()
        else:
            url = f"https://huggingface.co/TheREZOR/TinyDecide/resolve/{REV}/{name}"
            data = subprocess.check_output(["curl", "-fsSL", "--retry", "2", url])
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError(f"Invalid digest for {name}")
        (work / name).write_bytes(data)
    # Add an observation hook to the verified local copy only.
    path = work / "tinydecide.js"
    code = path.read_text(encoding="utf8")
    marker = "const qa = mv"
    if code.count(marker) != 1:
        raise ValueError("Unexpected TinyDecide projection layout")
    hook = "this.features={q:Array.from(hAns),opts:q.opt.map(i=>Array.from(row(i)))};"
    path.write_text(code.replace(marker, hook + marker), encoding="utf8")
    (work / "extract.mjs").write_bytes((ROOT / "extract.mjs").read_bytes())


def fit(data, device, work):
    import torch
    from torch.nn.functional import linear, cross_entropy

    torch.set_num_threads(1)
    torch.manual_seed(2099)
    rows = data["rows"]

    def tensor(values):
        return torch.tensor(values, device=device)

    q = tensor([r["q"] for r in rows])
    opts = tensor([r["opts"] for r in rows])
    expected = tensor([r["label"] for r in rows])
    train = tensor([r["split"] == "train" for r in rows])
    a, o = [torch.nn.Parameter(tensor(data[k]).reshape(data["dh"], -1)) for k in ("A", "O")]

    def score():
        return (linear(q, a)[:, None, :] * linear(opts, o)).sum(-1) * data["scale"]

    original = score().detach()
    reference = tensor([r["z"] for r in rows])
    torch.testing.assert_close(original, reference, atol=1e-4, rtol=1e-5)
    optimizer = torch.optim.AdamW([a, o], lr=0.0005)
    start = time.monotonic()
    for _ in range(60):
        optimizer.zero_grad()
        loss = cross_entropy(score()[train], expected[train])
        loss.backward()
        optimizer.step()
    tuned = score().detach()
    if not torch.isfinite(tuned).all():
        raise ValueError("Nonfinite scores")
    seconds = time.monotonic() - start
    weights = {"A": a.detach().flatten().tolist(), "O": o.detach().flatten().tolist()}
    (work / "head.json").write_text(json.dumps(weights))
    subprocess.run(["node", "extract.mjs", "--verify"], cwd=work, check=True)
    restored = tensor(json.loads((work / "restored.json").read_text()))
    torch.testing.assert_close(tuned, restored, atol=1e-4, rtol=1e-5)
    report = dict(revision=REV, device=str(q.device), torch=torch.__version__,
                  seconds=seconds, actions=data["actions"], seed=2099,
                  original_error=(original-reference).abs().max().item(),
                  export_error=(tuned-restored).abs().max().item())
    for name, mask in [("train", train), ("test", ~train)]:
        report[name] = [int((z[mask].argmax(1) == expected[mask]).sum()) for z in (original, tuned)]
    report["choices"] = [dict(state=r["state"], split=r["split"], target=r["order"][r["label"]],
                              before=r["order"][b], after=r["order"][t]) for r, b, t in zip(
                                  rows, original.argmax(1).tolist(), tuned.argmax(1).tolist())]
    from distill import distill
    table = distill(rows, tuned)
    (work / "policy.json").write_text(json.dumps(table))
    report["compiled_states"] = len(table)
    return report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--device", choices=["cpu", "cuda"], default="cuda")
    parser.add_argument("--source", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    import torch
    if args.device == "cuda" and not torch.cuda.is_available():
        parser.error("CUDA unavailable. Use --device cpu for a smoke test.")
    with tempfile.TemporaryDirectory() as temp:
        work = Path(temp)
        prepare(work, args.source)
        subprocess.run(["node", "extract.mjs"], cwd=work, check=True)
        report = fit(json.loads((work / "features.json").read_text()), args.device, work)
        args.out.mkdir(parents=True, exist_ok=False)
        (args.out / "policy.json").write_bytes((work / "policy.json").read_bytes())
        (args.out / "head.json").write_bytes((work / "head.json").read_bytes())
        (args.out / "report.json").write_text(json.dumps(report, indent=2))
        print({k: v for k, v in report.items() if k != "choices"})


if __name__ == "__main__":
    main()
