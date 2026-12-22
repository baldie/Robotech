"""Regult Gen 2 (#2133): fit keep-searching vs give-up from paired city encounters.

Reads the harness's paired rows (tools/regult/gen2/harness.ts collect), splits
them by whole city layout, and trains three ways on the observation schema
`regult-gen2/obs-v1` only (lost kind, age bucket):

- imitation: cross-entropy to the rules' choice (they keep searching);
- outcome-label: cross-entropy to each pair's better branch;
- outcome-fit: regression of both branches' outcomes (paired outcome fitting).

Each runs at 30/60/120 steps over three seeds, one process, one GPU. The pick
is made on validation layouts; the picked candidate is scored once on the
untouched test layouts. Weights stay in --out (outside the checkout).

    python tools/regult/gen2/train_gen2.py --pairs pairs.jsonl --out ../regult-gen2
"""
import argparse
import json
import platform
import subprocess
import time
from collections import Counter, defaultdict
from pathlib import Path

SCHEMA = "regult-gen2/obs-v1"
AGE_BUCKETS = 4
ROWS = 2 * AGE_BUCKETS
HORIZON_S = 25.0
COSTS = (0.25, 0.5, 1.0)
MIN_SUPPORT = 20
TEMPERATURE = 0.05


def layouts(spec):
    out = set()
    for part in spec.split(","):
        a, _, b = part.partition("-")
        out.update(range(int(a), int(b or a) + 1))
    return out


def row_of(r):
    return (r["lost"] - 1) * AGE_BUCKETS + r["age"]


def reward(o, cost):
    """Legitimate reacquisition and mission progress against time lost and damage."""
    return float(o["reacq"]) - float(o["ambushed"]) + cost * (o["freeMs"] / 1000.0) / HORIZON_S


def load(path):
    rows = [json.loads(line) for line in Path(path).read_text().splitlines() if line.strip()]
    # Same visible history: every variant of a script must share the pod's state at a decision.
    keys = defaultdict(Counter)
    for r in rows:
        keys[(r["script"], r["decisionMs"])][r["podKey"]] += 1
    kept, dropped = [], []
    for r in rows:
        major = keys[(r["script"], r["decisionMs"])].most_common(1)[0][0]
        (kept if r["podKey"] == major else dropped).append(r)
    return kept, dropped, keys


def tensors(torch, rows, device):
    x = torch.zeros(len(rows), 2 + AGE_BUCKETS, device=device)
    for i, r in enumerate(rows):
        x[i, r["lost"] - 1] = 1
        x[i, 2 + r["age"]] = 1
    mean_cost = sum(COSTS) / len(COSTS)
    q = torch.tensor([[reward(r["search"], mean_cost), reward(r["leave"], mean_cost)] for r in rows],
                     device=device)
    return x, q


def grid(torch, device):
    x = torch.zeros(ROWS, 2 + AGE_BUCKETS, device=device)
    for k in range(ROWS):
        x[k, k // AGE_BUCKETS] = 1
        x[k, 2 + k % AGE_BUCKETS] = 1
    return x


def train(torch, method, steps, seed, x, q, device):
    torch.manual_seed(seed)
    net = torch.nn.Sequential(torch.nn.Linear(x.shape[1], 16), torch.nn.Tanh(),
                              torch.nn.Linear(16, 2)).to(device)
    opt = torch.optim.AdamW(net.parameters(), lr=0.03, weight_decay=1e-3)
    if method == "imitation":
        target = torch.zeros(len(x), dtype=torch.long, device=device)  # the rules keep searching
    elif method == "outcome-label":
        target = (q[:, 1] > q[:, 0]).long()
    for _ in range(steps):
        opt.zero_grad()
        out = net(x)
        if method == "outcome-fit":
            loss = torch.nn.functional.mse_loss(out, q)
        else:
            loss = torch.nn.functional.cross_entropy(out, target)
        loss.backward()
        opt.step()
    return net, float(loss.detach())


def table(torch, method, net, support, device):
    with torch.no_grad():
        out = net(grid(torch, device))
        if method == "outcome-fit":
            p = torch.sigmoid((out[:, 1] - out[:, 0]) / TEMPERATURE)
        else:
            p = out.softmax(1)[:, 1]
    rows, raw = [], []
    for k in range(ROWS):
        if support[k] < MIN_SUPPORT:
            rows.append([10000, 0])  # no evidence here: keep the rules' search
        else:
            leave = int(round(float(p[k]) * 10000))
            rows.append([10000 - leave, leave])
        raw.append([float(v) for v in out[k]])
    return rows, raw


def gives_up(rows, r):
    row = rows[row_of(r)]
    return row[1] > row[0]


def score(rows, data, cost=None):
    costs = COSTS if cost is None else (cost,)
    total = 0.0
    for r in data:
        o = r["leave"] if gives_up(rows, r) else r["search"]
        total += sum(reward(o, c) for c in costs) / len(costs)
    return total / max(1, len(data))


def constant(choice):
    return [[10000, 0] if choice == "search" else [0, 10000] for _ in range(ROWS)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pairs", required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--device", choices=["cpu", "cuda"], default="cuda")
    ap.add_argument("--train", default="1-24")
    ap.add_argument("--val", default="25-32")
    ap.add_argument("--test", default="33-40")
    ap.add_argument("--steps", default="30,60,120")
    ap.add_argument("--seeds", default="1,2,3")
    args = ap.parse_args()
    import torch
    if args.device == "cuda" and not torch.cuda.is_available():
        ap.error("CUDA unavailable. Use --device cpu for a smoke run.")
    device = torch.device(args.device)
    torch.set_num_threads(1)
    rows, dropped, keys = load(args.pairs)
    split = {name: layouts(getattr(args, name)) for name in ("train", "val", "test")}
    assert not (split["train"] & split["val"]) and not (split["train"] & split["test"]) and not (split["val"] & split["test"])
    data = {name: [r for r in rows if r["seed"] in s] for name, s in split.items()}
    support = Counter(row_of(r) for r in data["train"])
    x, q = tensors(torch, data["train"], device)

    start = time.monotonic()
    runs = []
    for method in ("imitation", "outcome-label", "outcome-fit"):
        for steps in [int(s) for s in args.steps.split(",")]:
            for seed in [int(s) for s in args.seeds.split(",")]:
                t0 = time.monotonic()
                net, loss = train(torch, method, steps, seed, x, q, device)
                if device.type == "cuda":
                    torch.cuda.synchronize()
                fit_s = time.monotonic() - t0
                tab, raw = table(torch, method, net, support, device)
                runs.append(dict(id=f"gen2-{method}-{steps}-s{seed}", method=method, steps=steps, seed=seed,
                                 loss=loss, fit_seconds=fit_s, train=score(tab, data["train"]),
                                 val=score(tab, data["val"]), rows=tab, raw=raw,
                                 _net=net))
    gpu_s = time.monotonic() - start
    # Pick on validation only; ties go to fewer steps, then the lower seed.
    best = max(runs, key=lambda r: (round(r["val"], 6), -r["steps"], -r["seed"]))
    best_test = score(best["rows"], data["test"])
    controls = {
        "always-search (rules, Gen 1, imitation)": constant("search"),
        "always-leave": constant("patrol"),
    }
    # Export parity: the exported integer table makes the same choice the network does.
    with torch.no_grad():
        out = best["_net"](grid(torch, device))
    parity = []
    for k in range(ROWS):
        if support[k] < MIN_SUPPORT:
            continue
        net_leave = bool(out[k, 1] > out[k, 0])
        parity.append(dict(row=k, net=net_leave, table=best["rows"][k][1] > best["rows"][k][0]))
    mismatches = sum(1 for p in parity if p["net"] != p["table"])

    # Held-out traces where the pick disagrees with the teacher (the rules keep searching).
    disagree = []
    for r in data["test"]:
        if gives_up(best["rows"], r):
            s, l = (reward(r[a], 0.5) for a in ("search", "leave"))
            disagree.append(dict(script=r["script"], variant=r["variant"], decisionMs=r["decisionMs"],
                                 lost=r["lost"], age=r["age"], search=r["search"], leave=r["leave"],
                                 r_search=s, r_leave=l, outcome="better" if l > s else ("same" if l == s else "worse")))

    args.out.mkdir(parents=True, exist_ok=False)
    candidate = dict(schema=SCHEMA, id=best["id"], rows=best["rows"])
    (args.out / "candidate.json").write_text(json.dumps(candidate))
    torch.save({k: v.detach().cpu() for k, v in best["_net"].state_dict().items()}, args.out / "weights.pt")
    for r in runs:
        (args.out / "tables").mkdir(exist_ok=True)
        (args.out / "tables" / f"{r['id']}.json").write_text(json.dumps(dict(schema=SCHEMA, id=r["id"], rows=r["rows"])))
    try:
        smi = subprocess.check_output(["nvidia-smi", "--query-gpu=name,driver_version,memory.total",
                                       "--format=csv,noheader"], text=True).strip()
    except Exception as e:  # noqa: BLE001
        smi = f"unavailable: {e}"
    report = dict(
        schema=SCHEMA, device=str(device), torch=torch.__version__, cuda=torch.version.cuda,
        gpu=torch.cuda.get_device_name(0) if device.type == "cuda" else None, nvidia_smi=smi,
        python=platform.python_version(), gpu_seconds_total=gpu_s,
        rows=dict(kept=len(rows), dropped_history_mismatch=len(dropped),
                  train=len(data["train"]), val=len(data["val"]), test=len(data["test"])),
        unique_scripts={k: len({r["script"] for r in v}) for k, v in data.items()},
        hidden_variants=sorted({r["variant"] for r in rows}),
        support=dict(sorted(support.items())),
        runs=[{k: v for k, v in r.items() if not k.startswith("_") and k != "raw"} for r in runs],
        picked=dict(id=best["id"], val=best["val"], test=best_test, rows=best["rows"], raw=best["raw"]),
        controls={name: dict(val=score(t, data["val"]), test=score(t, data["test"]),
                             test_by_cost={str(c): score(t, data["test"], c) for c in COSTS})
                  for name, t in controls.items()},
        picked_test_by_cost={str(c): score(best["rows"], data["test"], c) for c in COSTS},
        export_parity=dict(rows=len(parity), mismatches=mismatches, detail=parity),
        teacher_disagreements=dict(count=len(disagree), of=len(data["test"]),
                                   outcomes=dict(Counter(d["outcome"] for d in disagree)), traces=disagree),
    )
    (args.out / "report.json").write_text(json.dumps(report, indent=2))
    print(json.dumps({k: report[k] for k in ("device", "gpu", "gpu_seconds_total", "rows", "unique_scripts",
                                             "picked", "controls", "picked_test_by_cost")}, indent=1))
    print("export parity mismatches:", mismatches, "of", len(parity))
    print("teacher disagreements:", report["teacher_disagreements"]["count"], report["teacher_disagreements"]["outcomes"])
    if mismatches:
        raise SystemExit("Export parity failed")


if __name__ == "__main__":
    main()
