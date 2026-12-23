"""Regult Gen 3 (#2672): learn which move pays off in a fight, from paired rollouts.

Policy iteration, once with the encounter memory and once without. Each round:
the harness branches every legal move from the same state and plays on with the
current policy (CPU); a network fits how much better each move did than the
others from that state (CUDA); the network is distilled into the compact table
the game reads; the table plays the next round. Candidates are picked on
validation layouts only. The held-out layouts and scripts are never read here.

    python tools/regult/gen3/train_gen3.py --out ../Robotech-regult-runs/gen3/run1

Weights stay in --out, outside the checkout.
"""
import argparse
import json
import platform
import subprocess
import time
from pathlib import Path

SCHEMA = "regult-gen3/obs-v1"
SIZES = (4, 3, 2, 3, 2, 2, 2)
ROWS = 4 * 3 * 2 * 3 * 2 * 2 * 2
FEATURES = 13
MOVES = 4
# Rows with fewer training states than this lean on the student network.
PRIOR = 10.0
ROOT = Path(__file__).resolve().parents[3]


def harness(*args):
    subprocess.run(["node", "--import", "tsx", str(ROOT / "tools/regult/gen3/harness.ts"), *map(str, args)],
                   cwd=ROOT, check=True)


def read(path):
    return [json.loads(line) for line in Path(path).read_text().splitlines() if line]


def tensors(torch, rows, device):
    x = torch.tensor([r["x"] for r in rows], dtype=torch.float32, device=device)
    legal = torch.tensor([[v is not None for v in r["r"]] for r in rows], device=device)
    y = torch.tensor([[v or 0.0 for v in r["r"]] for r in rows], dtype=torch.float32, device=device)
    row = torch.tensor([r["row"] for r in rows], device=device)
    return x, legal, centred(y, legal), row


def centred(y, legal):
    """Each move against the mean of the moves tried from that same state."""
    n = legal.sum(1, keepdim=True).clamp(min=1)
    return (y - (y * legal).sum(1, keepdim=True) / n) * legal


def fit(torch, net, x, legal, target, steps, lr):
    opt = torch.optim.AdamW(net.parameters(), lr=lr, weight_decay=1e-2)
    for _ in range(steps):
        opt.zero_grad()
        loss = ((centred(net(x), legal) - target) ** 2 * legal).sum() / legal.sum()
        loss.backward()
        opt.step()
    return float(loss.detach())


def one_hot(torch, device):
    """Every table row as its buckets, one-hot."""
    out = torch.zeros(ROWS, sum(SIZES), device=device)
    for k in range(ROWS):
        rest, at = k, sum(SIZES)
        for size in reversed(SIZES):
            at -= size
            out[k, at + rest % size] = 1
            rest //= size
    return out


def mlp(torch, inputs, width, device):
    nn = torch.nn
    return nn.Sequential(nn.Linear(inputs, width), nn.GELU(), nn.Linear(width, width), nn.GELU(),
                         nn.Linear(width, MOVES)).to(device)


def distil(torch, net, x, legal, row, device, seed):
    """The network's advice averaged over the states in each row; thin rows lean on a student."""
    with torch.no_grad():
        q = centred(net(x), legal)
    torch.manual_seed(seed + 1000)
    grid = one_hot(torch, device)
    student = mlp(torch, grid.shape[1], 64, device)
    fit(torch, student, grid[row], legal, q, 600, 3e-3)
    with torch.no_grad():
        prior = student(grid)
        prior = prior - prior.mean(1, keepdim=True)
        total = torch.zeros(ROWS, MOVES, device=device).index_add_(0, row, q)
        n = torch.zeros(ROWS, MOVES, device=device).index_add_(0, row, legal.float())
        return (total + PRIOR * prior) / (n + PRIOR), n.max(1).values


def best_legal(torch, q, legal):
    return q.masked_fill(~legal, -1e9).argmax(1)


def parity(torch, net, table, x, legal, y, row):
    """On states it never trained on: does the table choose as the network does, and what does it cost?"""
    with torch.no_grad():
        a = best_legal(torch, net(x), legal)
        b = best_legal(torch, table[row], legal)
    pick = lambda k: float(y.gather(1, k[:, None]).mean())
    return dict(states=len(x), agree=float((a == b).float().mean()), network_gain=pick(a), table_gain=pick(b),
                best_possible=float(y.masked_fill(~legal, -1e9).max(1).values.mean()))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--device", choices=["cuda", "cpu"], default="cuda")
    ap.add_argument("--rounds", type=int, default=4)
    ap.add_argument("--steps", type=int, default=300)
    ap.add_argument("--seeds", default="1,2,3")
    args = ap.parse_args()
    import torch
    if args.device == "cuda" and not torch.cuda.is_available():
        ap.error("CUDA unavailable. Use --device cpu for a smoke run.")
    device = torch.device(args.device)
    seeds = [int(s) for s in args.seeds.split(",")]
    args.out.mkdir(parents=True, exist_ok=False)
    out = args.out.resolve()
    smi = subprocess.run(["nvidia-smi", "--query-gpu=name,driver_version,memory.total,memory.used,utilization.gpu",
                          "--format=csv,noheader"], capture_output=True, text=True).stdout.strip()
    began, gpu_s, runs, picked = time.monotonic(), 0.0, [], {}
    for arm in ("mem", "nomem"):
        memory = "on" if arm == "mem" else "off"
        policy, held, kept = "random", None, []
        # Validation states, branched once under the random policy: only for the parity check.
        harness("collect", "--split", "val", "--policy", "random", "--memory", memory, "--round", 99,
                "--out", out / f"{arm}-val.jsonl")
        held = tensors(torch, read(out / f"{arm}-val.jsonl"), device)
        best = None
        for turn in range(args.rounds):
            pairs = out / f"{arm}-r{turn}.jsonl"
            harness("collect", "--split", "train", "--policy", policy, "--memory", memory, "--round", turn,
                    "--out", pairs)
            kept = (kept + [read(pairs)])[-2:]
            x, legal, y, row = tensors(torch, [r for part in kept for r in part], device)
            made = []
            for seed in seeds:
                torch.manual_seed(seed)
                start = time.monotonic()
                net = mlp(torch, FEATURES, 128, device)
                loss = fit(torch, net, x, legal, y, args.steps, 2e-3)
                table, support = distil(torch, net, x, legal, row, device, seed)
                same = parity(torch, net, table, *held)
                if device.type == "cuda":
                    torch.cuda.synchronize()
                took = time.monotonic() - start
                gpu_s += took
                name = f"gen3-{arm}-r{turn}-s{seed}"
                digits = "".join("".join(map(str, o)) for o in table.argsort(dim=1, descending=True, stable=True).tolist())
                path = out / f"{name}.json"
                path.write_text(json.dumps(dict(schema=SCHEMA, id=name, memory=arm == "mem", rows=digits)))
                torch.save({k: v.cpu() for k, v in net.state_dict().items()}, out / f"{name}.pt")
                made.append(dict(id=name, arm=arm, round=turn, seed=seed, states=len(x), loss=loss, fit_seconds=took,
                                 rows_seen=int((support > 0).sum()), parity=same, path=str(path)))
            scored = out / f"{arm}-r{turn}-val.jsonl"
            harness("eval", "--split", "val", *[w for m in made for w in ("--policy", f"{m['id']}={m['path']}")],
                    "--out", scored)
            got = read(scored)
            for m in made:
                mine = [r["score"] for r in got if r["controller"] == m["id"]]
                m["val"] = sum(mine) / len(mine)
                print(f"{m['id']}: val {m['val']:.3f} parity {m['parity']['agree']:.2f} "
                      f"gain {m['parity']['network_gain']:.3f}/{m['parity']['table_gain']:.3f} "
                      f"of {m['parity']['best_possible']:.3f}, {m['fit_seconds']:.1f} s", flush=True)
            runs += made
            top = max(made, key=lambda m: m["val"])
            if best is None or top["val"] > best["val"]:
                best = top
            # The next round plays on from the best table so far.
            policy = f"{best['id']}={best['path']}"
        picked[arm] = best
        (out / f"{arm}.json").write_text(Path(best["path"]).read_text())
    report = dict(schema=SCHEMA, device=str(device), torch=torch.__version__, cuda=torch.version.cuda,
                  gpu=torch.cuda.get_device_name(0) if device.type == "cuda" else None, nvidia_smi=smi,
                  peak_gpu_mb=torch.cuda.max_memory_allocated() / 2**20 if device.type == "cuda" else None,
                  python=platform.python_version(), fit_seconds=gpu_s, wall_seconds=time.monotonic() - began,
                  args={k: str(v) for k, v in vars(args).items()}, picked=picked, runs=runs)
    (out / "report.json").write_text(json.dumps(report, indent=1))
    print(json.dumps({k: report[k] for k in ("gpu", "nvidia_smi", "torch", "cuda", "peak_gpu_mb", "fit_seconds",
                                             "wall_seconds")}, indent=1))
    print("picked", {k: (v["id"], round(v["val"], 3)) for k, v in picked.items()})


if __name__ == "__main__":
    main()
