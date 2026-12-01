"""Extract full records for selected IDs (cards + eval set)."""
import json, pathlib, sys
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
DL = pathlib.Path("D:/Hackson/_downloads")

BR_IDS = ["4110653_19","2927839_43","4293213_83","4054798_68","6142712_45","2949283_58",
          "6166030_45","2927490_31","4110653_56","6137290_63","2916421_82","4145096_55",
          "6383453_36","4055603_31","6207818_58","6303295_3","4136413_98","2961262_40",
          "6136394_57","5000797"]
b = json.loads((DL/"bridge"/"train.json").read_text(encoding="utf-8"))
sel = {x["c_id"]: x for x in b if x["c_id"] in set(BR_IDS)}
out = {}
for cid in BR_IDS:
    x = sel.get(cid)
    if not x:
        print("MISSING", cid); continue
    out[cid] = x
(DL/"bridge"/"selected.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
print("bridge selected:", len(out))

# MRBench V2 selected
m2 = json.loads((DL/"mrbench"/"MRBench_V2.json").read_text(encoding="utf-8"))
V2_SEL = [("4211-015f58b6","Expert"),("299011585","Expert"),("640470641","Expert"),
          ("930-b01cb51d","Gemini"),("2895106109","Expert"),("294929823","Llama31405B"),
          ("2895106109","Mistral"),("930-b01cb51d","GPT4"),("930-b01cb51d","Phi3"),
          ("232-a53cdc95","Phi3")]
import re
def parse_hist(s):
    turns = []
    for m in re.finditer(r"(Tutor|Student):\s*", s):
        turns.append((m.group(1).lower(), m.start(), m.end()))
    out2 = []
    for i,(role,s0,e0) in enumerate(turns):
        end = turns[i+1][1] if i+1 < len(turns) else len(s)
        txt = s[e0:end].strip()
        if txt: out2.append({"role":role,"text":txt})
    return out2
v2out = []
for conv in m2:
    for model, key in V2_SEL:
        if conv["conversation_id"].startswith(key) and model == conv["anno_llm_responses"].get(model) and model in conv["anno_llm_responses"]:
            pass
for conv in m2:
    for key, model in V2_SEL:
        if conv["conversation_id"].startswith(key):
            e = conv["anno_llm_responses"].get(model)
            if not e: continue
            v2out.append({"cid": conv["conversation_id"], "model": model,
                          "hist": parse_hist(conv["conversation_history"]),
                          "response": e["response"], "ann": e["annotation"]})
# dedupe by (cid,model)
seen = set(); v2u = []
for x in v2out:
    k = (x["cid"], x["model"])
    if k in seen: continue
    seen.add(k); v2u.append(x)
(DL/"mrbench"/"selected_v2.json").write_text(json.dumps(v2u, ensure_ascii=False, indent=1), encoding="utf-8")
print("v2 selected:", len(v2u))

# v3 selected
m3 = json.loads((DL/"mrbench"/"mrbench_v3_devset.json").read_text(encoding="utf-8"))
v3out = []
for conv in m3:
    if conv["conversation_id"].startswith(("429563766","258053434")):
        for model in ("Novice","Phi3","Mistral"):
            e = conv["tutor_responses"].get(model)
            if e:
                v3out.append({"cid": conv["conversation_id"], "model": model,
                              "hist": parse_hist(conv["conversation_history"]) if isinstance(conv["conversation_history"], str) else conv["conversation_history"],
                              "response": e["response"], "ann": e.get("annotation", {})})
(DL/"mrbench"/"selected_v3.json").write_text(json.dumps(v3out, ensure_ascii=False, indent=1), encoding="utf-8")
print("v3 selected:", len(v3out))

# MathDial selected
md = json.loads((DL/"mathdial"/"sample.json").read_text(encoding="utf-8"))
mout = []
for r in md["rows"]:
    if r["row"]["qid"] in (5000797, 5000064, 5000756, 5000982):
        mout.append(r["row"])
(DL/"mathdial"/"selected.json").write_text(json.dumps(mout, ensure_ascii=False, indent=1), encoding="utf-8")
print("mathdial selected:", len(mout))

# TutorBench selected
tb = json.loads((DL/"tutorbench"/"sample.json").read_text(encoding="utf-8"))
tout = []
for r in tb["rows"]:
    if r["row"]["TASK_ID"].startswith(("684a8c40dd","685454eeb1","68376d91e8")):
        row = dict(r["row"])
        row["RUBRICS_parsed"] = json.loads(row["RUBRICS"])
        tout.append(row)
(DL/"tutorbench"/"selected.json").write_text(json.dumps(tout, ensure_ascii=False, indent=1), encoding="utf-8")
print("tutorbench selected:", len(tout))
