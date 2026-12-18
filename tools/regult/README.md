# Regult choice experiment

Isolated developer tools for #2098 and #2099. Nothing loads in the game. The goal is to test whether a small pretrained choice model can learn five tactical preferences. This experiment uses short authored observations with a single preferred answer. No game simulator or player data is involved.

## Reproduce

Use Node 24, curl, Python 3.12 and an isolated environment with PyTorch installed. The default requires a CUDA build and a visible GPU. For a CPU run add `--device cpu` to the training command. Output must be a new directory outside the checkout.

```sh
python tools/regult/test_lab.py
python tools/regult/train.py --out ../regult-run
python -m pip install playwright
python -m playwright install chromium
python tools/regult/benchmark.py ../regult-run
```

Both model commands fetch [TinyDecide](https://huggingface.co/TheREZOR/TinyDecide) by TheREZOR (Apache-2.0) at a fixed revision. To reuse downloads, pass `--source PATH` pointing to the original tinydecide.js, meta.json and model.bin. Both paths check all three SHA-256 digests before execution. The temporary copy adds a hook to capture normalized answer and option vectors. No third-party weights or runtime are checked in. Keep generated weights local pending distribution review.

## Inspect

- `extract.mjs` defines the datasets. Five examples per action train the two pretrained projection matrices. Ten earlier benchmark observations stay outside the gradient updates. They are known examples, with related wording in training, so treat this as a smoke test.
- `train.py` freezes the encoder, checks the original logits, takes 60 AdamW steps and checks the exported matrices against a separate JavaScript implementation. The report's training seconds exclude extraction, initialization and validation.
- `head.json` contains the two updated matrices. It requires the original encoder. `report.json` records reference errors, device, before/after correct counts and individual predictions.
- `benchmark.py` serves temporary files on loopback and runs a Chromium module worker. Use `--chrome PATH` for a local executable or `--rounds 1` to skip rotations. `browser.json` records each choice in original action order. Each pair shares the same encoder output. Timing covers the first full answer with original weights, excluding the second head evaluation. Load and first call are separate from warm latency.
- The browser benchmark varies prefix and action order. It does not measure game frame times, mobile performance, actual perception or navigation. Keep the current AI in charge until real encounters and frame budgets are validated.
