#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const named = x => typeof x === 'string' && x.length > 0;
const END = '$submit';
function valid(x, why) { if (!x) throw new Error(why); }

function validate(doc) {
  valid(record(doc) && record(doc.pages) && named(doc.start), 'Expected {start, pages}');
  const pages = new Map(Object.entries(doc.pages));
  valid(pages.has(doc.start), 'start must name a page');
  valid(!pages.has(END), END + ' is reserved');
  for (const [id, p] of pages) {
    valid(named(id) && record(p) && Array.isArray(p.routes), id + ' requires a routes array');
    valid(p.choices === undefined || (Array.isArray(p.choices) && p.choices.length > 0 &&
      p.choices.every(named) && new Set(p.choices).size === p.choices.length),
    id + ' choices must be distinct nonempty strings');
  }
  for (const [id, p] of pages) {
    let fallback = false;
    for (const r of p.routes) {
      valid(record(r) && (r.to === END || pages.has(r.to)), id + ' has an invalid route destination');
      if (r.when === undefined) {
        valid(!fallback, id + ' has multiple fallback routes');
        fallback = true;
      } else {
        valid(record(r.when) && Object.keys(r.when).length > 0, id + ' when must be a nonempty object');
        for (const [key, value] of Object.entries(r.when)) {
          valid(pages.get(key)?.choices?.includes(value), id + ' has invalid answer predicate: ' + key);
        }
      }
    }
  }
  return pages;
}

function analyze(doc, limit) {
  const pages = validate(doc);
  const todo = [{ id: doc.start, log: [], answers: new Map() }];
  const seen = new Set(), issues = new Map(), submissions = [];
  let explored = 0, pathCells = 0;
  function issue(kind, page, witness, targets = []) {
    const key = JSON.stringify([kind, page, targets]);
    const prior = issues.get(key);
    if (prior) prior.occurrences++;
    else issues.set(key, { kind, page, ...(targets.length ? { targets } : {}), occurrences: 1, witness });
  }
  while (todo.length) {
    const { id, log, answers } = todo.pop();
    if (id === END) { submissions.push(log); continue; }
    seen.add(id);
    if (log.some(step => step.page === id)) {
      issue('cycle', id, [...log, { page: id }]); continue;
    }
    const p = pages.get(id);
    const choices = p.choices ?? [null];
    if (explored + choices.length > limit) throw new Error('Exploration limit exceeded (' + limit + '); no partial report');
    explored += choices.length;
    // Bound retained path/history work as well as page-answer evaluations.
    pathCells += choices.length * (log.length + 1);
    if (pathCells > 1000000) throw new Error('Path data budget exceeded (1000000 steps); no partial report');
    for (let n = choices.length - 1; n >= 0; --n) {
      const answer = choices[n];
      const next = new Map(answers);
      if (answer !== null) next.set(id, answer);
      const step = answer === null ? { page: id } : { page: id, answer };
      const path = [...log, step];
      const conditional = p.routes.filter(r => r.when !== undefined &&
        Object.entries(r.when).every(([key, value]) => next.get(key) === value));
      const fallback = p.routes.find(r => r.when === undefined);
      if (conditional.length > 1) {
        issue('ambiguous', id, path, conditional.map(r => r.to));
      } else if (conditional.length === 1 || fallback) {
        todo.push({ id: (conditional[0] ?? fallback).to, log: path, answers: next });
      } else {
        issue('dead-end', id, path);
      }
    }
  }
  return { explored, reachablePages: [...pages.keys()].filter(id => seen.has(id)),
    unreachablePages: [...pages.keys()].filter(id => !seen.has(id)), issues: [...issues.values()],
    submissions };
}

const help = 'Usage: node form-branch-check.js <form.json|-> [--limit N]\n' +
  'Print JSON report; exit 0 clean, 1 findings, 2 invalid input or exploration limit.\n';
function main(args) {
  if (args.length === 1 && ['--help', '-h'].includes(args[0])) { process.stdout.write(help); return; }
  try {
    valid((args.length === 1 || (args.length === 3 && args[1] === '--limit' && /^\d+$/.test(args[2]))) &&
      (!args[0].startsWith('-') || args[0] === '-'), help.trim());
    const limit = args.length === 3 ? Number(args[2]) : 10000;
    valid(Number.isSafeInteger(limit) && limit > 0 && limit <= 100000, 'limit must be 1..100000');
    const doc = JSON.parse(fs.readFileSync(args[0] === '-' ? 0 : args[0], 'utf8'));
    const report = analyze(doc, limit);
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = report.issues.length || report.unreachablePages.length ? 1 : 0;
  } catch (e) {
    process.stderr.write('form-branch-check: ' + e.message + '\n');
    process.exitCode = 2;
  }
}
if (require.main === module) main(process.argv.slice(2));
