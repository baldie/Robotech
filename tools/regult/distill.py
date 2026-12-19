"""Compress the five-way teacher into a complete 32-row table offline."""
import torch

# Hand-annotated observations in extract.mjs training order. These encode facts,
# never the unseen player's location. Each bit is also defined in regultLab.ts.
VISIBLE, TRACK, WEAK, SOUND, FAMILIAR = 1, 2, 4, 8, 16
OBSERVATIONS = (
    [VISIBLE] * 5
    + [TRACK] * 5
    + [VISIBLE | WEAK] * 5
    + [SOUND] * 5
    + [0, SOUND | FAMILIAR, 0, 0, SOUND | FAMILIAR]
)


def distill(rows, logits):
    device = logits.device
    train = [i for i, row in enumerate(rows) if row["split"] == "train"]
    if len(train) != len(OBSERVATIONS) * 8:
        raise ValueError("Update observation annotations when changing the prompts")
    # Undo every option permutation before combining teacher probabilities.
    order = torch.tensor([rows[i]["order"] for i in train], device=device)
    scores = logits[train].gather(1, order.argsort(dim=1))
    target = (scores / 1.5).softmax(1)
    cases = torch.tensor(OBSERVATIONS, device=device).repeat_interleave(8)
    # A contact supersedes a stale track. Familiarity only affects an alarm.
    # Duplicate compatible examples for irrelevant inputs at compile time.
    inputs = torch.tensor([[float(bool(i & b)) for b in (1, 2, 4, 8, 16)]
                           for i in range(32)], device=device)
    torch.manual_seed(2099)
    net = torch.nn.Sequential(torch.nn.Linear(5, 12), torch.nn.Tanh(),
                              torch.nn.Linear(12, 5)).to(device)
    optimizer = torch.optim.Adam(net.parameters(), lr=0.04)
    for _ in range(160):
        loss = -(target * net(inputs[cases]).log_softmax(1)).sum(1).mean()
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()
    indices = []
    for i in range(32):
        if i & VISIBLE:
            indices.append(i & (VISIBLE | WEAK))
        elif i & TRACK:
            indices.append(TRACK)
        elif i & SOUND:
            indices.append(i & (SOUND | FAMILIAR))
        else:
            indices.append(0)
    with torch.no_grad():
        return (net(inputs).softmax(1)[indices] * 10000).round().int().tolist()
