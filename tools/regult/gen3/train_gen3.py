"""Regult Gen 3 (#2672, #2762): learn which move pays off in a fight, from paired rollouts.

Policy iteration, once for each price of dying. Each round: the harness branches every legal move from the same state and plays on with the
current policy (CPU); a network fits how much better each move did than the
others from that state (CUDA); the network is distilled into the compact table
the game reads; the table plays the next round. Candidates are picked on
validation layouts only. The held-out layouts and scripts are never read here.

The price is what training charges for a death. The score every table is
compared by keeps its own, so a dearer death cannot flatter a table.

    python tools/regult/gen3/train_gen3.py --out ../Robotech-regult-runs/gen3/run3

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
# What score() charges for a death, and how many windows a fight is scored over (harness.ts).
SCORED = 2.0
WINDOWS = 3
# A table may die this much oftener than Gen 1 on validation and still be picked. The bar is 0.05.
SAFE = 0.03
CONTROLS = ("hold", "advance", "backpedal", "reposition")
ROOT = Path(__file__).resolve().parents[3]


def harness(*args):
    subprocess.run(["node", "--import", "tsx", str(ROOT / "tools/regult/gen3/harness.ts"), *map(str, args)],
                   cwd=ROOT, check=True)


def read(path):
    return [json.loads(line) for line in Path(path).read_text().splitlines() if line]


def mean(values):
    return sum(values) / len(values)


def priced(row, price):
    """Each move's score from this state, with a death at `price`; an illegal one counts nothing."""
    return [0.0 if v is None else v - (price - SCORED) * dead for v, dead in zip(row["r"], row["dead"])]


def tensors(torch, rows, device, price):
    x = torch.tensor([r["x"] for r in rows], dtype=torch.float32, device=device)
    legal = torch.tensor([[v is not None for v in r["r"]] for r in rows], device=device)
    y = torch.tensor([priced(r, price) for r in rows], dtype=torch.float32, device=device)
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


def died(rows):
    return sum(r["out"]["dead"] for r in rows) / len(rows)


def pick(runs):
    """The final choice, on validation only: the best score among the tables that die about as
    seldom as Gen 1 does; if none does, the one that comes nearest."""
    safe = [m for m in runs if m["died_more"] <= SAFE]
    return max(safe, key=lambda m: m["val"]) if safe else min(runs, key=lambda m: m["died_more"])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--device", choices=["cuda", "cpu"], default="cuda")
    ap.add_argument("--dying", default="2,4,8,16", help="prices of dying to try; score() itself charges 2")
    ap.add_argument("--memory", choices=["on", "off"], default="off")
    ap.add_argument("--rounds", type=int, default=4)
    ap.add_argument("--steps", type=int, default=300)
    ap.add_argument("--seeds", default="1,2,3")
    ap.add_argument("--draws", type=int, default=3, help="variations of each validation fight")
    ap.add_argument("--minutes", type=float, default=50, help="start no new round after this long")
    args = ap.parse_args()
    import torch
    if args.device == "cuda" and not torch.cuda.is_available():
        ap.error("CUDA unavailable. Use --device cpu for a smoke run.")
    device = torch.device(args.device)
    seeds = [int(s) for s in args.seeds.split(",")]
    prices = [float(p) for p in args.dying.split(",")]
    args.out.mkdir(parents=True, exist_ok=False)
    out = args.out.resolve()
    smi = subprocess.run(["nvidia-smi", "--query-gpu=name,driver_version,memory.total,memory.used,utilization.gpu",
                          "--format=csv,noheader"], capture_output=True, text=True).stdout.strip()
    began, gpu_s, runs = time.monotonic(), 0.0, []
    memory = ("--memory", args.memory)

    # What the shipped policies and each single move come to on the validation fights.
    harness("eval", "--split", "val", "--draws", args.draws,
            *[w for c in ("rules", "gen1", *CONTROLS) for w in ("--policy", c)], "--out", out / "controls-val.jsonl")
    controls = {}
    for r in read(out / "controls-val.jsonl"):
        controls.setdefault(r["controller"], []).append(r)
    controls = {k: dict(val=mean([r["score"] for r in v]), died=died(v)) for k, v in controls.items()}
    print("controls", json.dumps(controls), flush=True)

    # Validation states, branched once under the random policy: only for the parity check.
    # Neither these nor round 0 depend on the price, so every price shares them.
    harness("collect", "--split", "val", "--policy", "random", *memory, "--round", 99, "--out", out / "states-val.jsonl")
    harness("collect", "--split", "train", "--policy", "random", *memory, "--round", 0, "--out", out / "r0.jsonl")
    states, first = read(out / "states-val.jsonl"), read(out / "r0.jsonl")
    arms = {p: dict(best=None, kept=[]) for p in prices}
    late = False
    for turn in range(args.rounds):
        # Every price gets a round or none does, so they stay comparable.
        if time.monotonic() - began > args.minutes * 60:
            late = True
            print(f"out of time before round {turn}", flush=True)
            break
        for price, arm in arms.items():
            rows = first
            if turn:
                pairs = out / f"d{price:g}-r{turn}.jsonl"
                harness("collect", "--split", "train", "--policy", f"{arm['best']['id']}={arm['best']['path']}", *memory,
                        "--round", turn, "--out", pairs)
                rows = read(pairs)
            arm["kept"] = (arm["kept"] + [rows])[-2:]
            x, legal, y, row = tensors(torch, [r for part in arm["kept"] for r in part], device, price)
            held = tensors(torch, states, device, price)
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
                name = f"gen3-d{price:g}-r{turn}-s{seed}"
                digits = "".join("".join(map(str, o)) for o in table.argsort(dim=1, descending=True, stable=True).tolist())
                path = out / f"{name}.json"
                path.write_text(json.dumps(dict(schema=SCHEMA, id=name, memory=args.memory == "on", rows=digits)))
                torch.save({k: v.cpu() for k, v in net.state_dict().items()}, out / f"{name}.pt")
                made.append(dict(id=name, dying=price, round=turn, seed=seed, states=len(x), loss=loss,
                                 fit_seconds=took, rows_seen=int((support > 0).sum()), parity=same, path=str(path)))
            scored = out / f"d{price:g}-r{turn}-val.jsonl"
            harness("eval", "--split", "val", "--draws", args.draws,
                    *[w for m in made for w in ("--policy", f"{m['id']}={m['path']}")], "--out", scored)
            got = read(scored)
            for m in made:
                mine = [r for r in got if r["controller"] == m["id"]]
                m["val"], m["died"] = mean([r["score"] for r in mine]), died(mine)
                m["died_more"] = m["died"] - controls["gen1"]["died"]
                # What this arm is learning to raise: the score with its own price of dying.
                m["priced"] = m["val"] - (price - SCORED) * m["died"] / WINDOWS
                print(f"{m['id']}: val {m['val']:.3f} died {m['died']:.3f} ({m['died_more']:+.3f} on Gen 1) "
                      f"priced {m['priced']:.3f} parity {m['parity']['agree']:.2f}, {m['fit_seconds']:.1f} s", flush=True)
            runs += made
            top = max(made, key=lambda m: m["priced"])
            # The next round plays on from this price's best table so far.
            if arm["best"] is None or top["priced"] > arm["best"]["priced"]:
                arm["best"] = top
        chosen = pick(runs)
        (out / "picked.json").write_text(Path(chosen["path"]).read_text())
        report = dict(schema=SCHEMA, device=str(device), torch=torch.__version__, cuda=torch.version.cuda,
                      gpu=torch.cuda.get_device_name(0) if device.type == "cuda" else None, nvidia_smi=smi,
                      peak_gpu_mb=torch.cuda.max_memory_allocated() / 2**20 if device.type == "cuda" else None,
                      python=platform.python_version(), fit_seconds=gpu_s, wall_seconds=time.monotonic() - began,
                      stopped_early=late, args={k: str(v) for k, v in vars(args).items()}, controls=controls,
                      picked=chosen, runs=runs)
        (out / "report.json").write_text(json.dumps(report, indent=1))
    print(json.dumps({k: report[k] for k in ("gpu", "nvidia_smi", "torch", "cuda", "peak_gpu_mb", "fit_seconds",
                                             "wall_seconds")}, indent=1))
    print("best single move", max((k for k in controls if k.startswith("always")), key=lambda k: controls[k]["val"]))
    print("picked", chosen["id"], {k: round(chosen[k], 3) for k in ("val", "died", "died_more")})


if __name__ == "__main__":
    main()
