"""Mine candidate dialogues per scenario from the four downloaded datasets (read-only)."""
import json, pathlib, re, sys
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
DL = pathlib.Path("D:/Hackson/_downloads")

def w(p, obj):
    p.write_text(json.dumps(obj, ensure_ascii=False, indent=1), encoding="utf-8")
    print("wrote", p, "n=", len(obj) if isinstance(obj, list) else "dict")

# ---------- BRIDGE ----------
b = json.loads((DL/"bridge"/"train.json").read_text(encoding="utf-8"))
by_why = {}
for x in b:
    if len(x.get("c_h", [])) < 2 or not x.get("c_revision"):
        continue
    resp_len = sum(len(t["text"]) for t in x["c_revision"])
    if resp_len < 30 or resp_len > 900:
        continue
    by_why.setdefault(x.get("z_why"), []).append(x)
cands = []
for why, xs in by_why.items():
    for x in xs[:4]:
        cands.append({"c_id": x["c_id"], "topic": x["lesson_topic"], "e": x.get("e"),
                      "z_what": x.get("z_what"), "z_why": why,
                      "c_h": x["c_h"], "c_r": x["c_r"], "c_r_": x["c_r_"], "c_revision": x["c_revision"]})
w(DL/"bridge"/"candidates.json", cands)

# ---------- MRBench V2 (8-dim) ----------
m2 = json.loads((DL/"mrbench"/"MRBench_V2.json").read_text(encoding="utf-8"))
DIMS8 = ["Mistake_Identification", "Mistake_Location", "Revealing_of_the_Answer",
         "Providing_Guidance", "Actionability", "humanlikeness", "Coherence", "Tutor_Tone"]
def parse_hist(s):
    turns = []
    for m in re.finditer(r"(Tutor|Student):\s*", s):
        turns.append((m.group(1).lower(), None, m.start(), m.end()))
    out = []
    for i, (role, _, s0, e0) in enumerate(turns):
        end = turns[i+1][2] if i+1 < len(turns) else len(s)
        txt = s[e0:end].strip()
        if txt:
            out.append({"role": role, "text": txt})
    return out
v2c = {"expert_high": [], "spoiler": [], "misjudge": [], "mid": []}
for conv in m2:
    hist = parse_hist(conv["conversation_history"])
    if not (3 <= len(hist) <= 14):
        continue
    for model, e in conv["anno_llm_responses"].items():
        a = e["annotation"]; r = e["response"]
        if len(r) > 700 or len(r) < 40:
            continue
        item = {"cid": conv["conversation_id"], "model": model, "hist": hist, "response": r,
                "ann": {d: a.get(d) for d in DIMS8}, "topic": conv.get("Topic"),
                "gt_solution": conv.get("Ground_Truth_Solution", "")[:600]}
        if model == "Expert" and all(a.get(d) == "Yes" for d in DIMS8 if d != "Tutor_Tone"):
            v2c["expert_high"].append(item)
        elif a.get("Revealing_of_the_Answer") == "Yes":
            v2c["spoiler"].append(item)
        elif a.get("Mistake_Identification") == "No":
            v2c["misjudge"].append(item)
        elif model != "Expert" and all(a.get(d) in ("Yes", "Maybe") for d in DIMS8):
            v2c["mid"].append(item)
for k in v2c: v2c[k] = v2c[k][:12]
w(DL/"mrbench"/"candidates_v2.json", v2c)

# ---------- MRBench v3 (Novice + 4-dim) ----------
m3 = json.loads((DL/"mrbench"/"mrbench_v3_devset.json").read_text(encoding="utf-8"))
v3c = []
for conv in m3:
    hist = parse_hist(conv["conversation_history"]) if isinstance(conv["conversation_history"], str) else []
    if not (3 <= len(hist) <= 14):
        continue
    for model in ("Novice", "Mistral", "Phi3"):
        e = conv["tutor_responses"].get(model)
        if not e: continue
        a = e.get("annotation", {})
        if a.get("Mistake_Identification") in ("No", "Maybe") or a.get("Providing_Guidance") == "No":
            v3c.append({"cid": conv["conversation_id"], "model": model, "hist": hist,
                        "response": e["response"], "ann": a})
w(DL/"mrbench"/"candidates_v3.json", v3c[:15])

# ---------- MATHDIAL ----------
md = json.loads((DL/"mathdial"/"sample.json").read_text(encoding="utf-8"))
mc = []
for r in md["rows"]:
    row = r["row"]
    conv = row.get("conversation") or ""
    turns = [t for t in conv.split("|EOM|") if t.strip()]
    if len(turns) < 6 or len(turns) > 16:
        continue
    if row.get("teacher_described_confusion") in (None, "", "None", "NA"):
        continue
    mc.append({"qid": row["qid"], "scenario": row["scenario"], "question": row["question"][:400],
               "incorrect": row["student_incorrect_solution"][:400],
               "profile": row["student_profile"], "confusion": row["teacher_described_confusion"],
               "turns": turns})
w(DL/"mathdial"/"candidates.json", mc[:20])

# ---------- TUTORBENCH ----------
tb = json.loads((DL/"tutorbench"/"sample.json").read_text(encoding="utf-8"))
tc = []
for r in tb["rows"]:
    row = r["row"]
    rub = json.loads(row["RUBRICS"]) if isinstance(row["RUBRICS"], str) else row["RUBRICS"]
    tc.append({"task_id": row["TASK_ID"], "batch": row["BATCH"], "subject": row["SUBJECT"],
               "prompt": row["PROMPT"][:300], "initial": (row.get("UC1_INITIAL_EXPLANATION") or "")[:400],
               "follow_up": (row.get("FOLLOW_UP_PROMPT") or "")[:600], "bloom": row["bloom_taxonomy"],
               "n_rubrics": len(rub), "rubrics": rub[:6]})
w(DL/"tutorbench"/"candidates.json", tc)
print("DONE")
