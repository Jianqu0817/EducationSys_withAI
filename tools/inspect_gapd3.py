import json, pathlib, collections, sys
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
DL = pathlib.Path("D:/Hackson/_downloads")

print("==== MRBENCH V2 anno structure ====")
m2 = json.loads((DL/"mrbench"/"MRBench_V2.json").read_text(encoding="utf-8"))
it = m2[0]
print("anno_llm_responses keys:", list(it["anno_llm_responses"].keys()) if isinstance(it["anno_llm_responses"], dict) else type(it["anno_llm_responses"]))
ar = it["anno_llm_responses"]
k0 = list(ar.keys())[0] if isinstance(ar, dict) else 0
print("one entry:", json.dumps(ar[k0], ensure_ascii=False)[:900])
# find human annotation?
for it2 in m2[:3]:
    ar2 = it2["anno_llm_responses"]
    k0 = list(ar2.keys())[0]
    e = ar2[k0]
    print("entry keys:", list(e.keys()))

print("\n==== MRBENCH v3: who has annotations ====")
m = json.loads((DL/"mrbench"/"mrbench_v3_devset.json").read_text(encoding="utf-8"))
cnt = collections.Counter()
for conv in m:
    for k, resp in conv["tutor_responses"].items():
        has = "annotation" in resp and resp["annotation"]
        cnt[(k, bool(has))] += 1
print(cnt)
# sample expert + a bad llm response
expert_with_no = None
for conv in m:
    a = conv["tutor_responses"].get("Expert", {}).get("annotation")
    if a and any(v == "No" for v in a.values()):
        expert_with_no = conv
        break
print("expert-with-No sample found:", bool(expert_with_no))

print("\n==== BRIDGE z-vocab ====")
b = json.loads((DL/"bridge"/"train.json").read_text(encoding="utf-8"))
print("z_what:", collections.Counter(x.get("z_what") for x in b).most_common(30))
print("z_why:", collections.Counter(x.get("z_why") for x in b).most_common(30))
# check test/validation sizes
tv = json.loads((DL/"bridge"/"validation.json").read_text(encoding="utf-8"))
tt = json.loads((DL/"bridge"/"test.json").read_text(encoding="utf-8"))
print("bridge split sizes: train", len(b), "val", len(tv), "test", len(tt))

print("\n==== MATHDIAL conversation field ====")
md = json.loads((DL/"mathdial"/"sample.json").read_text(encoding="utf-8"))
r0 = md["rows"][0]["row"]
print("conversation type:", type(r0["conversation"]))
print(json.dumps(r0["conversation"], ensure_ascii=False)[:900])
