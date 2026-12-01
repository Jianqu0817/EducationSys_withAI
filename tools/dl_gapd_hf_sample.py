"""Subagent D (gap D): sample MathDial + TutorBench rows via HF datasets-server rows API.
Read-only sampling; writes plain JSON samples into _downloads/<name>/. Never executes dataset code."""
import json, sys, time, urllib.request, pathlib

DL = pathlib.Path("D:/Hackson/_downloads")

def get_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": "kb-gapd-sampler/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))

def sample(dataset, outdir, splits, offsets=(0, 300, 700, 1200, 2000), length=100):
    outdir.mkdir(parents=True, exist_ok=True)
    all_rows = []
    meta = get_json(f"https://datasets-server.huggingface.co/size?dataset={dataset}")
    (outdir / "size.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")
    for sp in splits:
        for off in offsets:
            url = (f"https://datasets-server.huggingface.co/rows?dataset={dataset}"
                   f"&config=default&split={sp}&offset={off}&length={length}")
            try:
                data = get_json(url)
            except Exception as e:
                print(f"FAIL {dataset} {sp}@{off}: {e}")
                continue
            rows = data.get("rows", [])
            if not rows:
                print(f"EMPTY {dataset} {sp}@{off}")
                continue
            all_rows.extend(rows)
            print(f"OK {dataset} {sp}@{off} -> {len(rows)} rows (num_rows_total={data.get('num_rows_total')})")
            time.sleep(1)
    out = {"dataset": dataset, "splits": list(splits), "n": len(all_rows), "rows": all_rows}
    (outdir / "sample.json").write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    print(f"WROTE {outdir/'sample.json'} n={len(all_rows)}")

if __name__ == "__main__":
    which = sys.argv[1]
    if which == "mathdial":
        sample("eth-nlped/mathdial", DL / "mathdial", ["train"])
    elif which == "tutorbench":
        sample("tutorbench/tutorbench", DL / "tutorbench", ["train"])
