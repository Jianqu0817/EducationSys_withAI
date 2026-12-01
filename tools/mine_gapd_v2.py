"""Rebuild MRBench V2 candidate pools with correct value vocab."""
import json, pathlib, re, sys
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
DL = pathlib.Path("D:/Hackson/_downloads")
m2 = json.loads((DL/"mrbench"/"MRBench_V2.json").read_text(encoding="utf-8"))
DIMS8 = ["Mistake_Identification","Mistake_Location","Revealing_of_the_Answer",
         "Providing_Guidance","Actionability","humanlikeness","Coherence","Tutor_Tone"]
def parse_hist(s):
    turns = []
    for m in re.finditer(r"(Tutor|Student):\s*", s):
        turns.append((m.group(1).lower(), m.start(), m.end()))
    out = []
    for i, (role, s0, e0) in enumerate(turns):
        end = turns[i+1][1] if i+1 < len(turns) else len(s)
        txt = s[e0:end].strip()
        if txt: out.append({"role": role, "text": txt})
    return out
pools = {"expert_high": [], "llm_high": [], "spoiler": [], "misjudge": [], "mid": []}
for conv in m2:
    hist = parse_hist(conv["conversation_history"])
    if not (4 <= len(hist) <= 16):
        continue
    for model, e in conv["anno_llm_responses"].items():
        a = e["annotation"]; r = e["response"]
        if not (60 <= len(r) <= 700):
            continue
        item = {"cid": conv["conversation_id"], "model": model, "hist": hist, "response": r,
                "ann": {d: a.get(d) for d in DIMS8}, "gt": (conv.get("Ground_Truth_Solution") or "")[:400]}
        if a["Mistake_Identification"] == "Yes" and a["Mistake_Location"] == "Yes" \
           and a["Revealing_of_the_Answer"] == "No" and a["Providing_Guidance"] == "Yes" \
           and a["Actionability"] == "Yes":
            (pools["expert_high"] if model == "Expert" else pools["llm_high"]).append(item)
        elif a["Revealing_of_the_Answer"].startswith("Yes"):
            pools["spoiler"].append(item)
        elif a["Mistake_Identification"] == "No":
            pools["misjudge"].append(item)
        elif a["Mistake_Identification"] == "Yes" and a["Mistake_Location"] == "Yes" \
             and a["Revealing_of_the_Answer"] == "No" and any(a[d] == "To some extent" for d in ("Providing_Guidance","Actionability")):
            pools["mid"].append(item)
for k in pools:
    pools[k] = pools[k][:15]
    print(k, len(pools[k]))
p = DL/"mrbench"/"candidates_v2.json"
p.write_text(json.dumps(pools, ensure_ascii=False, indent=1), encoding="utf-8")
print("wrote", p)
