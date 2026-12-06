'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const path = require('node:path');
function run(args, input) {
  return spawnSync(process.execPath, [path.join(__dirname,'form-branch-check.js'), ...args],
    { cwd: __dirname, encoding:'utf8', input });
}
const stdin = (obj, ...args) => run(['-',...args], JSON.stringify(obj));

test('converging healthy paths retain distinct prior answers', () => {
  const r=run(['examples/appointment.json']);
  assert.equal(r.status,0,r.stderr);
  const j=JSON.parse(r.stdout);
  assert.equal(j.submissions.length,5);
  assert.ok(j.submissions.some(p=>p.some(s=>s.page==='lookup')));
  assert.equal(j.submissions.filter(p=>p.some(s=>s.page==='accessibility')).length,2);
  assert.deepEqual(j.issues,[]);
});
test('finds cycle, missing route, overlap, and unreachable target with witnesses', () => {
  const r=run(['examples/broken.json']);
  assert.equal(r.status,1,r.stderr);
  const j=JSON.parse(r.stdout);
  assert.deepEqual(j.unreachablePages,['refund-details']);
  const issues=Object.fromEntries(j.issues.map(x=>[x.kind,x]));
  assert.deepEqual(issues.cycle.witness.map(s=>s.page),['topic','verify','topic']);
  assert.equal(issues['dead-end'].witness[0].answer,'feedback');
  assert.deepEqual(issues.ambiguous.targets,['$submit','refund-details']);
  assert.equal(j.submissions.length,1);
});
test('a predicate on an unanswered page is false; fallback selects submit',()=>{
  const r=stdin({start:'a',pages:{a:{routes:[{when:{b:'x'},to:'b'},{to:'$submit'}]},
    b:{choices:['x'],routes:[{to:'$submit'}]}}});
  assert.equal(r.status,1);
  const j=JSON.parse(r.stdout);
  assert.deepEqual(j.submissions,[[{page:'a'}]]);
  assert.deepEqual(j.unreachablePages,['b']);
});
test('validates destination and predicates even on unreachable pages',()=>{
  const r=stdin({start:'a',pages:{a:{routes:[{to:'$submit'}]},b:{routes:[{to:'missing'}]}}});
  assert.equal(r.status,2);assert.match(r.stderr,/destination/);assert.equal(r.stdout,'');
  const p=stdin({start:'a',pages:{a:{routes:[{when:{a:'bogus'},to:'$submit'}]}}});
  assert.equal(p.status,2);assert.match(p.stderr,/predicate/);
});
test('rejects duplicate defaults and duplicate answer values',()=>{
  let r=stdin({start:'a',pages:{a:{routes:[{to:'$submit'},{to:'$submit'}]}}});
  assert.equal(r.status,2);assert.match(r.stderr,/multiple fallback/);
  r=stdin({start:'a',pages:{a:{choices:['yes','yes'],routes:[]}}});
  assert.equal(r.status,2);assert.match(r.stderr,/distinct/);
});
test('bounded exploration emits no misleading partial report',()=>{
  const r=run(['examples/appointment.json','--limit','4']);
  assert.equal(r.status,2);assert.match(r.stderr,/limit exceeded/);assert.equal(r.stdout,'');
});
test('clean boundary for one page with two answers',()=>{
  const r=stdin({start:'a',pages:{a:{choices:['yes','no'],routes:[{to:'$submit'}]}}},'--limit','2');
  assert.equal(r.status,0,r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).submissions.map(p=>p[0].answer),['yes','no']);
});
