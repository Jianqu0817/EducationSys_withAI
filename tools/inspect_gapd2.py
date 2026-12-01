import json, pathlib, collections, sys
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
DL = pathlib.Path("D:/Hackson/_downloads")

print("==== MRBENCH v3 devset ====")
m = json.loads((DL/"mrbench"/"mrbench_v3_devset.json").read_text(encoding="utf-8"))
t = m[0]["tutor_responses"]
print("tutor_responses keys:", list(t.keys()))
tk = list(t.keys())[0]
print("one response full:", json.dumps(t[tk], ensure_ascii=False)[:800])
# annotation distribution across dataset
ann_dims = None
sums = collections.Counter(); cnt = 0
for conv in m:
    for k, resp in conv["tutor_responses"].items():
        a = resp["annotation"]
        if ann_dims is None:
            ann_dims = list(a.keys())
            print("ANNOTATION DIMS:", ann_dims)
        for d, v in a.items():
            sums[(d, v)] += 1
        cnt += 1
print("total responses:", cnt)
print("value dist per dim:", {d: {v: sums[(d,v)] for v in (0,1,2)} for d in ann_dims})

print("\n==== MRBENCH V2 ====")
m2 = json.loads((DL/"mrbench"/"MRBench_V2.json").read_text(encoding="utf-8"))
print("outer type:", type(m2))
if isinstance(m2, dict):
    print("outer keys:", list(m2.keys())[:6])
    k0 = list(m2.keys())[0]
    v0 = m2[k0]
    print("value type:", type(v0), "len:", len(v0) if isinstance(v0, list) else "")
    it = v0[0]
else:
    it = m2[0]
print("item keys:", list(it.keys()))
print(json.dumps(it, ensure_ascii=False)[:600])

print("\n==== MATHDIAL ====")
md = json.loads((DL/"mathdial"/"sample.json").read_text(encoding="utf-8"))
r0 = md["rows"][0]["row"]
print("row keys:", list(r0.keys()))
print(json.dumps(r0, ensure_ascii=False)[:1600])

print("\n==== TUTORBENCH ====")
tb = json.loads((DL/"tutorbench"/"sample.json").read_text(encoding="utf-8"))
r0 = tb["rows"][0]["row"]
print("row keys:", list(r0.keys()))
for k in r0.keys():
    print("  ", k, "=>", json.dumps(r0[k], ensure_ascii=False)[:350])
