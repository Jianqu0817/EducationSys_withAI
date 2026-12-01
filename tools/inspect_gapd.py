"""Inspect schemas of downloaded tutoring datasets (read-only, python -I)."""
import json, pathlib, collections, sys
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
DL = pathlib.Path("D:/Hackson/_downloads")

def brief(x, n=90):
    s = json.dumps(x, ensure_ascii=False) if not isinstance(x, str) else x
    return s[:n].replace("\n", "\\n")

print("==== BRIDGE train.json ====")
b = json.loads((DL/"bridge"/"train.json").read_text(encoding="utf-8"))
print("len:", len(b), "| keys:", list(b[0].keys()))
print("error types e:", collections.Counter(x.get("e") for x in b).most_common(20))
print("--- sample c_id:", b[0]["c_id"])
for k in ("c_h","c_r","c_r_","c_revision","e","z_what","z_why"):
    v = b[0].get(k)
    print(k, "=>", json.dumps(v, ensure_ascii=False)[:300])

print("\n==== MRBENCH v3 devset ====")
m = json.loads((DL/"mrbench"/"mrbench_v3_devset.json").read_text(encoding="utf-8"))
print("len:", len(m), "| keys:", list(m[0].keys()))
t = m[0]["tutor_responses"][0]
print("tutor_response keys:", list(t.keys()))
print("annotation keys:", list(t.get("annotation", {}).keys()))
print("first response:", json.dumps(t, ensure_ascii=False)[:600])

print("\n==== MRBENCH V2 ====")
m2 = json.loads((DL/"mrbench"/"MRBench_V2.json").read_text(encoding="utf-8"))
print("type:", type(m2), "len:", len(m2) if isinstance(m2, list) else list(m2.keys()))
it = m2[0] if isinstance(m2, list) else m2[list(m2.keys())[0]][0]
print("keys:", list(it.keys()))
print(json.dumps(it, ensure_ascii=False)[:500])

print("\n==== MATHDIAL sample ====")
md = json.loads((DL/"mathdial"/"sample.json").read_text(encoding="utf-8"))
r0 = md["rows"][0]["row"]
print("row keys:", list(r0.keys()))
print(json.dumps(r0, ensure_ascii=False)[:1500])

print("\n==== TUTORBENCH sample ====")
tb = json.loads((DL/"tutorbench"/"sample.json").read_text(encoding="utf-8"))
r0 = tb["rows"][0]["row"]
print("row keys:", list(r0.keys()))
for k in r0.keys():
    print(k, "=>", json.dumps(r0[k], ensure_ascii=False)[:400])
