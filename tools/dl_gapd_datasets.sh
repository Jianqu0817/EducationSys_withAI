#!/usr/bin/env bash
# Subagent D (gap D): download sampled tutoring-dialogue datasets.
# Untrusted data -> D:/Hackson/_downloads/<name>/ (one dir per dataset).
# This script lives in tools/ and never executes anything from _downloads/.
set -u
DL=D:/Hackson/_downloads

# ---------- Bridge (GitHub rosewang2008/bridge, dataset/*.json) ----------
mkdir -p "$DL/bridge"
BR_SHA=$(curl -sL --max-time 30 "https://api.github.com/repos/rosewang2008/bridge/commits/main" | python -I -c "import json,sys;print(json.load(sys.stdin).get('sha','?'))" 2>/dev/null)
for f in train validation test; do
  curl -sL --max-time 120 -o "$DL/bridge/${f}.json" "https://raw.githubusercontent.com/rosewang2008/bridge/main/dataset/${f}.json"
done
printf 'dataset: Bridge (rosewang2008/bridge)\nrepo_commit: %s\nfiles: dataset/train.json dataset/validation.json dataset/test.json\nfetched: %s\n' "$BR_SHA" "$(date -u +%FT%TZ)" > "$DL/bridge/PROVENANCE.txt"

# ---------- MRBench (GitHub kaushal0494/UnifyingAITutorEvaluation) ----------
mkdir -p "$DL/mrbench"
MR_SHA=$(curl -sL --max-time 30 "https://api.github.com/repos/kaushal0494/UnifyingAITutorEvaluation/commits/main" | python -I -c "import json,sys;print(json.load(sys.stdin).get('sha','?'))" 2>/dev/null)
curl -sL --max-time 120 -o "$DL/mrbench/mrbench_v3_devset.json" "https://raw.githubusercontent.com/kaushal0494/UnifyingAITutorEvaluation/main/BEA_Shared_Task_2025_Datasets/mrbench_v3_devset.json"
curl -sL --max-time 120 -o "$DL/mrbench/MRBench_V2.json" "https://raw.githubusercontent.com/kaushal0494/UnifyingAITutorEvaluation/main/MRBench/MRBench_V2.json"
printf 'dataset: MRBench (kaushal0494/UnifyingAITutorEvaluation)\nrepo_commit: %s\nfiles: BEA_Shared_Task_2025_Datasets/mrbench_v3_devset.json MRBench/MRBench_V2.json\nfetched: %s\n' "$MR_SHA" "$(date -u +%FT%TZ)" > "$DL/mrbench/PROVENANCE.txt"

echo "download pass 1 done"
