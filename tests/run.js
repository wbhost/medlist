// Run: node tests/run.js  — parser checks against synthetic samples
const P = require('../parsers.js');
const fs = require('fs');
const path = require('path');
let fail = 0;
function ok(c, msg) { if (!c) { fail++; console.log('FAIL', msg); } else console.log('ok  ', msg); }
const ref = new Date(2026, 10, 26, 9, 0);
function latest(obs, k) { const l = obs.filter(o => o.k === k); return l.length ? l[l.length - 1] : null; }

const c = P.parseAll(fs.readFileSync(path.join(__dirname, 'sample_cerner.txt'), 'utf8'), ref);
ok(c.source === 'Cerner', 'cerner detected');
ok(c.header.name === 'TESTPATIENT, ALPHA', 'cerner name ' + c.header.name);
ok(latest(c.obs, 'temp').v === 37.1, 'temp');
ok(latest(c.obs, 'hr').v === 96, 'hr');
ok(latest(c.obs, 'map').v === 76, 'map');
ok(latest(c.obs, 'wbc').v === 12.1 && c.obs.filter(o => o.k === 'wbc').length === 2, 'wbc history');
ok(latest(c.obs, 'k').v === 3.3, 'k');
ok(latest(c.obs, 'glu').v === 142, 'glu not POC');
ok(latest(c.obs, 'gluPOC').v === 188, 'poc glucose');
ok(latest(c.obs, 'ica').v === 1.08, 'ionized ca');
ok(latest(c.obs, 'ca').v === 8.1, 'total ca');
ok(latest(c.obs, 'mg').v === 1.6, 'mg');
ok(latest(c.obs, 'phos').v === 2.0, 'phos');
ok(!c.obs.some(o => o.k === 'ph'), 'urine pH ignored');
ok(latest(c.obs, 'o2dev').v === 'Nasal cannula', 'o2 device');
ok(latest(c.obs, 'lact').v === 2.4, 'lactate');
ok(!c.obs.some(o => o.k === 'wt' && o.v > 100), 'weight sane');
ok(c.io.entries.length === 6, 'cerner io entries ' + c.io.entries.length);
ok(c.io.entries.some(e => e.c === 'Drain' && e.n.startsWith('JP')), 'drain named ' + JSON.stringify(c.io.entries.map(e => e.n)));
ok(c.io.entries.filter(e => e.c === 'Urine').length === 2, 'urine');
ok(c.io.entries.some(e => e.c === 'Enteral'), 'enteral');
ok(c.meds.inpatient.length === 5, 'cerner meds ' + c.meds.inpatient.length);
ok(c.meds.inpatient.find(m => /norepi/.test(m.name)).kind === 'infusion', 'pressor infusion');
ok(c.meds.inpatient.find(m => /acetamin/.test(m.name)).prn, 'apap prn');
ok(c.meds.inpatient.find(m => /pip/.test(m.name)).cat === 'Antimicrobials', 'abx cat');
ok(c.meds.home.length === 2, 'home meds ' + c.meds.home.length);

const e = P.parseAll(fs.readFileSync(path.join(__dirname, 'sample_epic.txt'), 'utf8'), ref);
ok(e.source === 'Epic', 'epic detected');
ok(e.header.name === 'TESTPATIENT, BRAVO', 'epic name ' + e.header.name);
ok(e.obs.filter(o => o.k === 'wbc').length === 3, 'epic wbc grid ' + e.obs.filter(o => o.k === 'wbc').map(o=>o.v));
ok(latest(e.obs, 'cr').v === 1.1, 'epic cr');
ok(latest(e.obs, 'na').v === 136, 'epic na');
ok(e.obs.find(o => o.k === 'wbc' && o.v === 15.2).f === 'A', 'epic * flag');
ok(e.obs.filter(o => o.k === 'hr').length >= 2, 'epic vitals table hr ' + e.obs.filter(o => o.k === 'hr').map(o=>o.v));
ok(e.obs.some(o => o.k === 'sbp' && o.v === 120), 'epic vitals table bp');
ok(e.obs.some(o => o.k === 'temp' && o.v === 37), 'epic temp F→C');
ok(latest(e.obs, 'lipase') && latest(e.obs, 'lipase').v === 240, 'epic lipase loose');
ok(latest(e.obs, 'procal') && latest(e.obs, 'procal').v === 0.8, 'epic procal');
ok(e.io.summaries.length === 1 && e.io.summaries[0].inn === 2400 && e.io.summaries[0].out === 1800, 'epic io summary');
ok(e.meds.inpatient.length === 6, 'epic meds ' + e.meds.inpatient.map(m => m.name + '/' + m.kind).join(', '));
ok(e.meds.inpatient.find(m => /lactated/i.test(m.name)).kind === 'infusion', 'LR infusion');
ok(e.meds.inpatient.find(m => /oxycodone/i.test(m.name)).kind === 'prn', 'oxy prn');
ok(e.meds.home.length === 1, 'epic home meds ' + e.meds.home.length);
console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
