import test from "node:test";
import assert from "node:assert/strict";
import { teachDraft } from "../packages/teach/draft.ts";
const step=(at,kind="fill",target="control-1")=>({at,kind,target,value:"private",url:"private"});
test("edits collapse without carrying typed values or raw metadata",()=>{
  const draft=teachDraft([step(0),step(2),step(10,"click"),step(12)]);
  assert.equal(draft.actions.length,3);
  assert.equal(draft.parameters.length,2);
  assert.equal(JSON.stringify(draft).includes("private"),false);
});
test("separate fields, file inputs and bounded waits",()=>{
  const d=teachDraft([step(0),step(5000,"fill","control-2"),step(60000,"upload"),step(61000,"select")]);
  assert.deepEqual(d.actions.map(a=>a.timeoutMs),[4000,7500,30000,4000]);
  assert.deepEqual(d.parameters.map(a=>a.kind),["input","input","file","input"]);
});
test("review stops at first declared submission",()=>{
  const d=teachDraft([step(0),step(1,"submit"),step(2)]);
  assert.equal(d.state,"review-only");
  assert.equal(d.actions.length,2);
});
test("reject missing, excessive and malformed steps",()=>{
  for (const list of [[],Array(201).fill(step(0)),[step(0,"exec")],[step(0,"fill","رقم البطاقة")],
    [step(4),step(3)],[step(NaN)]]) assert.throws(()=>teachDraft(list));
});
