import assert from "node:assert/strict";
import { test } from "node:test";
import { applyBoardPatch, conceptGraphKey, createBoardState, graphEdges, graphNodes } from "../src/whiteboard/boardState.ts";
import { addConceptLink, emptyConceptEdits, keepConceptNodes, removeConceptLink, serializeConceptMap } from "../src/whiteboard/conceptBuilder.ts";

test("concept links add and remove learner changes without writing over teacher edges, and submit readable snapshots", () => {
  const graph = {
    action: "upsert_block", element_id: "concepts", kind: "concept_graph", title: "形成性反馈",
    data: {
      nodes: [
        { id: "a", label: "复述" }, { id: "b", label: "证据" }, { id: "c", label: "校准" },
      ],
      edges: [{ id: "teacher", from: "a", to: "b", label: "提供" }],
    },
  };
  const initial = applyBoardPatch(createBoardState(), graph);
  const [block] = initial.pages[0].blocks;
  const nodes = graphNodes(block.data.nodes);
  const teacherEdges = graphEdges(block.data.edges);
  const added = addConceptLink(emptyConceptEdits, nodes[0], nodes[1], "  导致  ");
  const removed = removeConceptLink(added, added.edges[0].id);
  const final = addConceptLink(removed, nodes[2], nodes[1], "依赖");
  assert.equal(added.edges[0].label, "导致");
  assert.deepEqual(removed.edges, []);
  assert.deepEqual(final.edges.map(({ from, to, label }) => [from, to, label]), [["c", "b", "依赖"]]);
  assert.deepEqual(graph.data.edges, teacherEdges);

  const patched = applyBoardPatch(initial, { action: "append_graph", element_id: "concepts", nodes: [{ id: "b", label: "表现证据" }] });
  const updated = patched.pages[0].blocks[0];
  assert.equal(conceptGraphKey(updated), conceptGraphKey(block));
  const reset = applyBoardPatch(createBoardState(), graph);
  assert.notEqual(conceptGraphKey(reset.pages[0].blocks[0]), conceptGraphKey(updated));
  const secondPage = applyBoardPatch(
    applyBoardPatch(patched, { action: "new_page", page_id: "page_2" }),
    graph,
  );
  assert.notEqual(conceptGraphKey(secondPage.pages[1].blocks[0]), conceptGraphKey(updated));

  const { summaryText, graphSnapshot } = serializeConceptMap(patched.pages[0].id, updated, graphNodes(updated.data.nodes), teacherEdges, final);
  assert.match(summaryText, /添加 复述 → 证据（导致）；删除 复述 → 证据（导致）/);
  assert.match(summaryText, /老师的连线：复述 → 表现证据（提供）/);
  assert.match(summaryText, /我保留的连线：校准 → 表现证据（依赖）/);
  assert.equal(graphSnapshot.pageId, "page_1");
  assert.equal(graphSnapshot.elementId, "concepts");
  assert.equal(graphSnapshot.teacherEdges[0].toLabel, "表现证据");
  assert.equal(graphSnapshot.learnerEdges[0].fromLabel, "校准");
  assert.deepEqual(graphSnapshot.changes.map(change => change.action), ["add", "remove", "add"]);
  assert.deepEqual(keepConceptNodes(final, nodes.slice(0, 2)).edges, []);
});


test("a replayed concept graph shares its draft identity across both boards", () => {
  const patch = {
    action: "upsert_block", element_id: "concepts", kind: "concept_graph",
    data: { nodes: [{ id: "a", label: "复述" }] },
  };
  const event = { seq: 1, payload: patch };
  const studio = applyBoardPatch(createBoardState(), patch, event);
  const stage = applyBoardPatch(createBoardState(), patch, event);
  const key = initial => conceptGraphKey(initial.pages[0].blocks[0]);
  assert.equal(key(stage), key(studio));
  const changed = applyBoardPatch(studio, { action: "append_graph", element_id: "concepts", nodes: [{ id: "b", label: "证据" }] });
  assert.equal(key(changed), key(stage));
  const cleared = applyBoardPatch(studio, { action: "clear_page" });
  assert.notEqual(key(applyBoardPatch(cleared, patch, { seq: 2, payload: patch })), key(studio));
});
