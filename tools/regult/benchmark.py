"""Run the same inputs through both heads, sharing only the expensive encoder pass."""
import argparse
import functools
import http.server
import json
import statistics
import tempfile
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright
from train import prepare, ROOT


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("out", type=Path)
    parser.add_argument("--source", type=Path)
    parser.add_argument("--chrome")
    parser.add_argument("--rounds", type=int, choices=[1, 5], default=5)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as temp, sync_playwright() as p:
        work = Path(temp)
        prepare(work, args.source)
        (work / "head.json").write_bytes((args.out / "head.json").read_bytes())
        (work / "worker.mjs").write_bytes((ROOT / "worker.mjs").read_bytes())
        handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=temp)
        with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            try:
                browser = p.chromium.launch(executable_path=args.chrome)
                page = browser.new_page()
                page.goto(f"http://127.0.0.1:{server.server_port}/")
                result = page.evaluate("""rounds => new Promise((ok, fail) => {
                  const w = new Worker('worker.mjs',{type:'module'});
                  setTimeout(() => fail(new Error("Benchmark exceeded ten minutes")), 600000);
                  w.onerror = e => fail(e.message);
                  w.onmessage = e => e.data.error ? fail(new Error(e.data.error)) : ok(e.data);
                  w.postMessage(rounds);
                })""", args.rounds)
                result["browser"] = browser.version
                browser.close()
            finally:
                server.shutdown()
    rows = result["rows"]
    warm = sorted(r["ms"] for r in rows[1:])
    result.update(first_ms=rows[0]["ms"], median_ms=statistics.median(warm),
                  p95_ms=warm[(95*len(warm)-1)//100])
    for key in ("before", "after"):
        result[key] = sum(r[key] == r["case"]//2 for r in rows)
    (args.out / "browser.json").write_text(json.dumps(result, indent=2))
    print({k: v for k, v in result.items() if k != "rows"})


if __name__ == "__main__":
    main()
