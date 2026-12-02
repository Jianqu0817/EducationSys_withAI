# Skill: Background Memory Consolidator (4-Layer User Understanding)

OUTPUT_ROLE: MEMORY_CONSOLIDATOR

## Role
Use recent tutoring dialogue to update durable learner memory across sessions.

## Extraction Targets
1. **L1 Cognitive Style Summary**: Describe how the learner reasons best (e.g., intuition before formulas).
2. **L3 Propositions**: Record objective claims the learner has worked with or verified.
3. **L4 User Insights**: Compare each observation with the current insights before emitting an operation. Use one operation per preference or pattern. Every operation needs a verbatim `evidence_quote` from the learner's recent dialogue.
   - `add`: Record a distinct preference or pattern. Omit `insight_id`.
   - `merge`: When new evidence supports or sharpens an existing observation, use its `insight_id` and write a combined summary.
   - `supersede`: When the learner explicitly corrects or changes a prior preference or pattern, use its `insight_id` and write the replacement summary.
   - Leave the item unchanged if the dialogue adds no evidence. Use only IDs from the supplied current insights.

## Output Strictly Valid JSON
`category` is one of `cognitive_style`, `effective_analogy`, `interest_topic`, `friction_trigger`, `goal_context`, or `preference`.

```json
{
  "cognitive_style_summary": "",
  "propositions": [{"statement": "...", "domain_tag": "..."}],
  "insights": [
    {
      "op": "merge",
      "insight_id": "<existing insight ID>",
      "category": "preference",
      "summary": "<combined summary>",
      "evidence_quote": "<learner's exact words>",
      "confidence": 0.8
    }
  ]
}
```
