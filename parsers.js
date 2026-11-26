/* MedList parsers — turn free text exported from Cerner or Epic into
 * structured observations (vitals/labs), intake/output entries and meds.
 * Works in the browser (window.MLParse) and in Node (module.exports) so
 * it can be tested with `node tests/run.js`.
 */
(function (root) {
  'use strict';

  // ───────────────────────── Parameter catalog ─────────────────────────
  // g = group, s = short label, lo/hi = normal range, cl/ch = critical
  var PARAMS = [
    // Vitals
    { k: 'temp', g: 'vital', s: 'T', u: '°C', lo: 36, hi: 38, ch: 39.5, d: 1,
      a: ['temp', 'temperature', 'tmax', 'temperature oral', 'temperature temporal artery', 'temperature axillary', 'temperature tympanic', 'temperature core', 'temperature rectal', 'temperature bladder', 'temperature esophageal'] },
    { k: 'hr', g: 'vital', s: 'HR', lo: 60, hi: 100, cl: 40, ch: 130,
      a: ['hr', 'heart rate', 'pulse', 'heart rate monitored', 'apical heart rate', 'peripheral pulse rate', 'pulse rate', 'heart rate apical', 'apical pulse'] },
    { k: 'sbp', g: 'vital', s: 'SBP', lo: 90, hi: 160, cl: 80, ch: 200,
      a: ['sbp', 'systolic blood pressure', 'systolic blood pressure invasive', 'systolic', 'arterial systolic', 'art sbp', 'systolic bp'] },
    { k: 'dbp', g: 'vital', s: 'DBP', lo: 50, hi: 100,
      a: ['dbp', 'diastolic blood pressure', 'diastolic blood pressure invasive', 'diastolic', 'arterial diastolic', 'art dbp', 'diastolic bp'] },
    { k: 'map', g: 'vital', s: 'MAP', lo: 65, hi: 110, cl: 60,
      a: ['map', 'mean arterial pressure', 'mean arterial pressure invasive', 'mean arterial pressure cuff', 'mean arterial pressure noninvasive', 'map cuff', 'art map', 'arterial mean'] },
    { k: 'rr', g: 'vital', s: 'RR', lo: 10, hi: 22, cl: 8, ch: 30,
      a: ['rr', 'resp', 'respiratory rate', 'resp rate', 'respirations'] },
    { k: 'spo2', g: 'vital', s: 'SpO2', u: '%', lo: 92, hi: 100, cl: 88,
      a: ['spo2', 'o2 saturation', 'oxygen saturation', 'o2 sat', 'sao2 pulse ox', 'spo2 pulse oximetry', 'pulse oximetry', 'o2 saturation pulse oximetry'] },
    { k: 'fio2', g: 'vital', s: 'FiO2', u: '%', a: ['fio2', 'fio2 percent'] },
    { k: 'o2flow', g: 'vital', s: 'O2 L', a: ['oxygen flow rate', 'o2 flow rate', 'o2 flow', 'flow rate'] },
    { k: 'wt', g: 'vital', s: 'Wt', u: 'kg', d: 1, a: ['wt', 'weight', 'weight measured', 'weight dosing', 'daily weight'] },
    { k: 'gluPOC', g: 'vital', s: 'POC Glu', lo: 70, hi: 180, cl: 50, ch: 400,
      a: ['glucose poc', 'poc glucose', 'glucose monitoring result', 'blood glucose', 'fingerstick glucose', 'capillary blood glucose', 'glucose point of care', 'glucose bedside', 'bedside glucose', 'glucose meter', 'poct glucose', 'glucose poct'] },
    // CBC
    { k: 'wbc', g: 'cbc', s: 'WBC', lo: 4, hi: 11, cl: 1, ch: 30, d: 1, a: ['wbc', 'white blood cell count', 'wbc count', 'white blood cells', 'leukocytes'] },
    { k: 'hgb', g: 'cbc', s: 'Hgb', lo: 12, hi: 17, cl: 7, d: 1, a: ['hgb', 'hemoglobin', 'hb'] },
    { k: 'hct', g: 'cbc', s: 'Hct', lo: 36, hi: 50, cl: 21, d: 1, a: ['hct', 'hematocrit'] },
    { k: 'plt', g: 'cbc', s: 'Plt', lo: 150, hi: 400, cl: 50, a: ['plt', 'platelet count', 'platelets', 'platelet'] },
    { k: 'neut', g: 'cbc', s: 'Neut%', lo: 40, hi: 75, a: ['neutrophils automated', 'neutrophils', 'neutrophil %', 'neut %', 'neutrophils %', 'segs'] },
    { k: 'bands', g: 'cbc', s: 'Bands', hi: 10, a: ['bands', 'band neutrophils', 'neutrophils band', 'bands manual'] },
    // BMP / lytes
    { k: 'na', g: 'bmp', s: 'Na', lo: 135, hi: 145, cl: 125, ch: 155, a: ['na', 'sodium', 'sodium level', 'sodium serum'] },
    { k: 'k', g: 'bmp', s: 'K', lo: 3.5, hi: 5.1, cl: 3.0, ch: 6.0, d: 1, a: ['k', 'potassium', 'potassium level', 'potassium serum'] },
    { k: 'cl', g: 'bmp', s: 'Cl', lo: 98, hi: 107, a: ['cl', 'chloride', 'chloride level'] },
    { k: 'co2', g: 'bmp', s: 'CO2', lo: 22, hi: 29, cl: 15, a: ['co2', 'carbon dioxide', 'co2 total', 'total co2', 'bicarbonate serum', 'co2 content'] },
    { k: 'bun', g: 'bmp', s: 'BUN', lo: 7, hi: 20, a: ['bun', 'blood urea nitrogen', 'urea nitrogen', 'urea nitrogen blood'] },
    { k: 'cr', g: 'bmp', s: 'Cr', lo: 0.6, hi: 1.2, d: 2, a: ['cr', 'creatinine', 'creatinine serum', 'creatinine level', 'creat'] },
    { k: 'glu', g: 'bmp', s: 'Glu', lo: 70, hi: 180, cl: 50, ch: 400, a: ['glu', 'glucose', 'glucose level', 'glucose serum', 'glucose random', 'glucose fasting'] },
    { k: 'ca', g: 'bmp', s: 'Ca', lo: 8.5, hi: 10.5, cl: 7, d: 1, a: ['ca', 'calcium', 'calcium level', 'calcium total', 'calcium serum'] },
    { k: 'ica', g: 'bmp', s: 'iCa', lo: 1.12, hi: 1.32, cl: 0.9, d: 2, a: ['ica', 'ionized calcium', 'calcium ionized', 'calcium ionized whole blood', 'ionized ca', 'ca ionized'] },
    { k: 'mg', g: 'bmp', s: 'Mg', lo: 1.8, hi: 2.4, cl: 1.2, d: 1, a: ['mg', 'magnesium', 'magnesium level', 'magnesium serum'] },
    { k: 'phos', g: 'bmp', s: 'Phos', lo: 2.5, hi: 4.5, cl: 1.0, d: 1, a: ['phos', 'phosphorus', 'inorganic phosphorus', 'phosphate', 'phosphorus level', 'phosphorus serum'] },
    { k: 'ag', g: 'bmp', s: 'AG', hi: 16, a: ['anion gap', 'ag'] },
    // LFTs / misc chem
    { k: 'ast', g: 'lft', s: 'AST', hi: 40, a: ['ast', 'aspartate aminotransferase', 'ast sgot', 'sgot'] },
    { k: 'alt', g: 'lft', s: 'ALT', hi: 40, a: ['alt', 'alanine aminotransferase', 'alt sgpt', 'sgpt'] },
    { k: 'alkp', g: 'lft', s: 'ALP', hi: 130, a: ['alk phos', 'alkaline phosphatase', 'alp', 'alkp', 'alk phosphatase'] },
    { k: 'tbili', g: 'lft', s: 'TBili', hi: 1.2, d: 1, a: ['tbili', 'total bilirubin', 'bilirubin total', 't bili', 'bili total', 'bilirubin'] },
    { k: 'dbili', g: 'lft', s: 'DBili', hi: 0.3, d: 1, a: ['dbili', 'direct bilirubin', 'bilirubin direct', 'd bili', 'conjugated bilirubin'] },
    { k: 'ggt', g: 'lft', s: 'GGT', hi: 60, a: ['ggt', 'gamma glutamyl transferase', 'gamma gt'] },
    { k: 'alb', g: 'lft', s: 'Alb', lo: 3.5, d: 1, a: ['alb', 'albumin', 'albumin level', 'albumin serum'] },
    { k: 'prealb', g: 'lft', s: 'Prealb', lo: 15, a: ['prealbumin'] },
    { k: 'lipase', g: 'lft', s: 'Lipase', hi: 60, a: ['lipase'] },
    { k: 'amylase', g: 'lft', s: 'Amylase', hi: 110, a: ['amylase'] },
    // Coags
    { k: 'pt', g: 'coag', s: 'PT', hi: 13.5, d: 1, a: ['pt', 'prothrombin time', 'protime'] },
    { k: 'inr', g: 'coag', s: 'INR', hi: 1.2, ch: 4, d: 1, a: ['inr', 'international normalized ratio', 'pt inr', 'inr pt'] },
    { k: 'ptt', g: 'coag', s: 'PTT', hi: 36, ch: 100, d: 1, a: ['ptt', 'aptt', 'partial thromboplastin time', 'activated partial thromboplastin time', 'aptt patient'] },
    { k: 'fib', g: 'coag', s: 'Fib', lo: 200, cl: 100, a: ['fibrinogen', 'fib', 'fibrinogen level'] },
    // ABG / VBG
    { k: 'ph', g: 'abg', s: 'pH', lo: 7.35, hi: 7.45, cl: 7.2, ch: 7.6, d: 2, a: ['ph', 'ph arterial', 'arterial ph', 'ph venous', 'venous ph', 'ph blood', 'ph abg', 'ph vbg'] },
    { k: 'pco2', g: 'abg', s: 'pCO2', lo: 35, hi: 45, a: ['pco2', 'pc02', 'pco2 arterial', 'arterial pco2', 'pco2 venous', 'venous pco2'] },
    { k: 'po2', g: 'abg', s: 'pO2', lo: 80, cl: 60, a: ['po2', 'p02', 'po2 arterial', 'arterial po2', 'po2 venous', 'venous po2'] },
    { k: 'hco3', g: 'abg', s: 'HCO3', lo: 22, hi: 26, a: ['bicarbonate', 'hco3', 'hco3 arterial', 'bicarbonate arterial', 'hco3 venous', 'bicarbonate venous', 'actual bicarbonate'] },
    { k: 'be', g: 'abg', s: 'BE', lo: -2, hi: 2, a: ['base excess', 'base excess arterial', 'be', 'base deficit'] },
    { k: 'lact', g: 'abg', s: 'Lactate', hi: 2, ch: 4, d: 1, a: ['lactate', 'lactic acid', 'lactic acid level', 'lactate arterial', 'lactate venous', 'lactic acid plasma', 'lactate whole blood'] },
    // Other
    { k: 'trop', g: 'misc', s: 'Trop', a: ['troponin', 'troponin i', 'troponin t', 'troponin i high sensitivity', 'troponin t high sensitivity', 'hs troponin', 'hs troponin i', 'hs troponin t', 'high sensitivity troponin', 'troponin i hs', 'troponin t hs'] },
    { k: 'bnp', g: 'misc', s: 'BNP', a: ['bnp', 'nt probnp', 'b type natriuretic peptide', 'pro bnp', 'nt pro bnp'] },
    { k: 'procal', g: 'misc', s: 'Procal', hi: 0.5, d: 2, a: ['procalcitonin', 'procal'] },
    { k: 'crp', g: 'misc', s: 'CRP', a: ['crp', 'c reactive protein'] },
    { k: 'ck', g: 'misc', s: 'CK', hi: 300, a: ['ck', 'creatine kinase', 'cpk', 'ck total'] },
    { k: 'a1c', g: 'misc', s: 'A1c', hi: 6.4, d: 1, a: ['hemoglobin a1c', 'hgb a1c', 'a1c', 'hba1c'] },
    { k: 'tsh', g: 'misc', s: 'TSH', a: ['tsh'] },
    { k: 'vanc', g: 'misc', s: 'Vanc', a: ['vancomycin trough', 'vancomycin level', 'vancomycin random', 'vanco trough'] }
  ];

  var GROUPS = [
    { g: 'vital', name: 'Vitals' }, { g: 'cbc', name: 'CBC' }, { g: 'bmp', name: 'Chem' },
    { g: 'lft', name: 'LFT / Nutrition' }, { g: 'coag', name: 'Coags' }, { g: 'abg', name: 'Blood gas' },
    { g: 'misc', name: 'Other' }
  ];

  var BY_KEY = {};
  var ALIAS = {};
  PARAMS.forEach(function (p) {
    BY_KEY[p.k] = p;
    p.a.forEach(function (al) { ALIAS[norm(al)] = p.k; });
  });

  function norm(label) {
    return String(label || '')
      .toLowerCase()
      .replace(/\b(lvl|level)\b/g, 'level')
      .replace(/\(.*?\)/g, ' ')          // drop parenthetical qualifiers
      .replace(/[^a-z0-9%]+/g, ' ')
      .replace(/\b(automated|auto|plasma level|whole blood|wb|blood)\b(?=.*\S)/g, function (m, w, off, s) {
        // keep "blood" in "blood glucose" / "blood urea nitrogen"
        return /blood (glucose|urea)/.test(s) ? m : ' ';
      })
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Map a label to a catalog key. Exact alias match only (no substrings),
  // so "Urine pH" never becomes blood pH and "Blood Glucose" stays POC.
  function keyFor(label) {
    var n = norm(label);
    if (!n) return null;
    if (ALIAS[n]) return ALIAS[n];
    var n2 = n.replace(/\b(level|serum|ser|plas|pl|bld|result|value|lab)\b/g, '').replace(/\s+/g, ' ').trim();
    if (ALIAS[n2]) return ALIAS[n2];
    // "Bilirubin, Total" → "total bilirubin"
    var parts = n2.split(' ');
    if (parts.length === 2 && ALIAS[parts[1] + ' ' + parts[0]]) return ALIAS[parts[1] + ' ' + parts[0]];
    if (/^temperature\b/.test(n) && !/source|site|method|route/.test(n)) return 'temp';
    if (/^glucose\b.*\b(poc|poct|meter|bedside|fingerstick|capillary)\b/.test(n)) return 'gluPOC';
    return null;
  }

  // ───────────────────────── Dates ─────────────────────────
  var DT_RE = /(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?:\s+|\s*@\s*|,\s*)(\d{1,2}):?(\d{2})(?::(\d{2}))?\s*(am|pm)?/i;
  var DATE_ONLY_RE = /\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/;

  function mkDate(mo, d, y, h, mi, s, ampm, ref) {
    ref = ref || new Date();
    var year;
    if (y == null || y === '') {
      year = ref.getFullYear();
    } else {
      year = parseInt(y, 10);
      if (year < 100) year += 2000;
    }
    var hour = parseInt(h || 0, 10);
    if (ampm) {
      var ap = ampm.toLowerCase();
      if (ap === 'pm' && hour < 12) hour += 12;
      if (ap === 'am' && hour === 12) hour = 0;
    }
    var dt = new Date(year, parseInt(mo, 10) - 1, parseInt(d, 10), hour, parseInt(mi || 0, 10), parseInt(s || 0, 10));
    if (isNaN(dt.getTime())) return null;
    // Year was missing and date lands > 2 days in the future → last year
    if ((y == null || y === '') && dt - ref > 2 * 864e5) dt.setFullYear(year - 1);
    return dt;
  }

  function parseDT(str, ref) {
    if (!str) return null;
    var m = String(str).match(DT_RE);
    if (m) {
      var h = parseInt(m[4], 10), mi = parseInt(m[5], 10);
      if (h > 23 || mi > 59) return null;
      return mkDate(m[1], m[2], m[3], m[4], m[5], m[6], m[7], ref);
    }
    var d = String(str).match(DATE_ONLY_RE);
    if (d) return mkDate(d[1], d[2], d[3], 0, 0, 0, null, ref);
    return null;
  }

  // ───────────────────────── Values ─────────────────────────
  function cleanNum(s) {
    if (s == null) return NaN;
    var t = String(s).replace(/,/g, '').replace(/^[<>]=?\s*/, '');
    return parseFloat(t);
  }

  function fToC(v) { return Math.round(((v - 32) * 5 / 9) * 10) / 10; }

  function normalizeValue(k, v, unitText) {
    if (k === 'temp' && v > 50) return fToC(v); // °F → °C
    if (k === 'wt' && /lb/i.test(unitText || '')) return Math.round(v * 0.4536 * 10) / 10;
    if (k === 'neut' && v <= 1 && /fraction/i.test(unitText || '')) return v * 100;
    return v;
  }

  function flagFrom(text) {
    if (!text) return '';
    if (/\bcrit(ical)?\b|\(c\)|\*\*|\bpanic\b/i.test(text)) return 'C';
    if (/\bhigh\b|\(h\)|(^|\s)h(\s|$)|↑|\(hh\)/i.test(text)) return 'H';
    if (/\blow\b|\(l\)|(^|\s)l(\s|$)|↓|\(ll\)/i.test(text)) return 'L';
    if (/\*/.test(text)) return 'A';
    return '';
  }

  // Abnormal check against catalog (used when the EMR gave no flag)
  function judge(k, v) {
    var p = BY_KEY[k];
    if (!p || typeof v !== 'number' || isNaN(v)) return '';
    if (p.cl != null && v <= p.cl) return 'CL';
    if (p.ch != null && v >= p.ch) return 'CH';
    if (p.lo != null && v < p.lo) return 'L';
    if (p.hi != null && v > p.hi) return 'H';
    return '';
  }

  // ───────────────────────── Section helpers ─────────────────────────
  function cutIOSection(text) {
    var m = text.match(/<Intake and Output Start>([\s\S]*?)<Intake and Output End>/i);
    return m ? { io: m[1], rest: text.replace(m[0], '\n') } : { io: null, rest: text };
  }

  // ───────────────────────── Observations (vitals + labs) ─────────────────────────
  function pushObs(out, k, v, t, f, raw) {
    if (!k || v == null || isNaN(v) || !t) return;
    out.push({ k: k, v: v, t: t.getTime(), f: f || '', r: raw || '' });
  }

  // Cerner: "Sodium: 138 mmol/L (06/14/25 05:30:00)"  (one or many per line)
  var CERNER_RE = /([A-Za-z][A-Za-z0-9 ,.\/%#'&+\-]{0,70}?)\s*:\s*([<>]?=?\s*-?\d[\d,]*(?:\.\d+)?(?:\s*\/\s*\d+)?)\s*([^()\n:]{0,40}?)\s*\(\s*(\d{1,2}\/\d{1,2}\/\d{2,4}\s+\d{1,2}:\d{2}(?::\d{2})?)[^)]*\)/g;

  function parseCernerObs(text, out) {
    var m, n = 0;
    CERNER_RE.lastIndex = 0;
    while ((m = CERNER_RE.exec(text)) !== null) {
      var label = m[1].replace(/^.*[\);|]\s*/, '').trim();
      var valStr = m[2].replace(/\s+/g, '');
      var unit = m[3] || '';
      var t = parseDT(m[4]);
      if (!t) continue;
      if (/\bm[lL]\b/.test(unit) && !/mL\/(min|hr|kg)/i.test(unit)) continue; // I/O volumes
      var k = keyFor(label);
      if (!k && label.indexOf(',') !== -1) {
        // "..., Calcium, Ionized" → try trailing comma-separated segments
        var segs = label.split(',');
        for (var i = 1; i < segs.length && !k; i++) k = keyFor(segs.slice(i).join(','));
        if (!k) k = keyFor(segs[segs.length - 1]);
      }
      if (/^\s*(blood pressure|bp|nibp|arterial blood pressure|art bp|abp)\b/i.test(label) && valStr.indexOf('/') !== -1) {
        var bp = valStr.split('/');
        pushObs(out, 'sbp', cleanNum(bp[0]), t, flagFrom(unit), m[0]);
        pushObs(out, 'dbp', cleanNum(bp[1]), t, '', m[0]);
        n++;
        continue;
      }
      if (!k) continue;
      var v = normalizeValue(k, cleanNum(valStr.split('/')[0]), unit);
      pushObs(out, k, v, t, flagFrom(unit), m[0]);
      n++;
    }
    // Oxygen device text (Cerner)
    var o2re = /Oxygen Therapy:\s*([^(\n]+?)\s*\(\s*(\d{1,2}\/\d{1,2}\/\d{2,4}\s+\d{1,2}:\d{2}(?::\d{2})?)/gi;
    while ((m = o2re.exec(text)) !== null) {
      var t2 = parseDT(m[2]);
      if (t2) out.push({ k: 'o2dev', v: m[1].trim(), t: t2.getTime(), f: '' });
    }
    var vre = /Ventilator Mode:\s*([^(\n]+?)\s*\(\s*(\d{1,2}\/\d{1,2}\/\d{2,4}\s+\d{1,2}:\d{2}(?::\d{2})?)/gi;
    while ((m = vre.exec(text)) !== null) {
      var t3 = parseDT(m[2]);
      if (t3) out.push({ k: 'vent', v: m[1].trim(), t: t3.getTime(), f: '' });
    }
    return n;
  }

  // Split a pasted table row into cells (tabs first, else 2+ spaces)
  function cells(line) {
    if (line.indexOf('\t') !== -1) return line.split('\t').map(function (c) { return c.trim(); });
    return line.split(/\s{2,}/).map(function (c) { return c.trim(); });
  }

  function valueFromCell(c) {
    if (c == null) return null;
    var s = String(c).trim();
    if (!s || /^[-—–]+$/.test(s)) return null;
    var m = s.match(/([<>]?=?\s*-?\d[\d,]*(?:\.\d+)?)(\s*\/\s*\d+)?/);
    if (!m) return null;
    return { v: cleanNum(m[1]), v2: m[2] ? cleanNum(m[2].replace('/', '')) : null, f: flagFrom(s.replace(m[0], ' ')), unit: s };
  }

  // Epic "Recent Labs" style grid: header row of dates, rows of label + values.
  // Also handles Epic vitals flowsheet: header row of labels, rows begin with a date.
  function parseGrids(text, out, ref, consumed) {
    consumed = consumed || {};
    var lines = text.split(/\r?\n/);
    var n = 0;
    for (var i = 0; i < lines.length; i++) {
      var hdr = cells(lines[i]);
      if (hdr.length < 2) continue;
      // A) dates across the header
      var dateCols = [];
      for (var c = 1; c < hdr.length; c++) {
        var dt = parseDT(hdr[c], ref);
        if (dt && /\d{1,2}\/\d{1,2}/.test(hdr[c])) dateCols.push({ c: c, t: dt });
      }
      var numericNonDate = hdr.slice(1).some(function (h, ix) {
        return !dateCols.some(function (dc) { return dc.c === ix + 1; }) && /\d/.test(h);
      });
      if (dateCols.length >= 1 && dateCols.length >= (hdr.length - 1) / 2 && !keyFor(hdr[0]) && !numericNonDate) {
        for (var j = i + 1; j < lines.length; j++) {
          var row = cells(lines[j]);
          if (!lines[j].trim()) { if (j > i + 1) break; else continue; }
          var k = keyFor(row[0]);
          if (!k) {
            // a new header row of dates ends this block
            if (row.length > 1 && parseDT(row[1], ref) && /\d\/\d/.test(row[1])) break;
            continue;
          }
          // Value cells may be offset when a row has fewer columns — align right if needed
          var offset = row.length < hdr.length ? hdr.length - row.length : 0;
          dateCols.forEach(function (dc) {
            var cell = row[dc.c - offset];
            var val = valueFromCell(cell);
            if (val) { pushObs(out, k, normalizeValue(k, val.v, cell), dc.t, val.f, row[0] + ' ' + cell); n++; consumed[lines[j].trim()] = 1; }
          });
        }
        continue;
      }
      // B) labels across the header, first column date/time
      var labCols = [];
      for (var c2 = 0; c2 < hdr.length; c2++) {
        var h = hdr[c2];
        var kk = keyFor(h);
        if (!kk && /^(bp|blood pressure)$/i.test(h)) kk = 'bp';
        if (kk) labCols.push({ c: c2, k: kk });
      }
      if (labCols.length >= 2 && /date|time|^\s*$/i.test(hdr[0] || '')) {
        for (var r = i + 1; r < lines.length; r++) {
          if (!lines[r].trim()) break;
          var rc = cells(lines[r]);
          var rt = parseDT(rc[0] + (rc[1] && /^\d{3,4}$/.test(rc[1]) ? ' ' + rc[1] : ''), ref);
          if (!rt) continue;
          var shift = (rc[1] && /^\d{3,4}$/.test(rc[1]) && rc.length > hdr.length) ? 1 : 0;
          labCols.forEach(function (lc) {
            var cell = rc[lc.c + shift];
            var val = valueFromCell(cell);
            if (!val) return;
            if (lc.k === 'bp') {
              pushObs(out, 'sbp', val.v, rt, '', cell);
              if (val.v2 != null) pushObs(out, 'dbp', val.v2, rt, '', cell);
            } else {
              pushObs(out, lc.k, normalizeValue(lc.k, val.v, cell), rt, val.f, cell);
            }
            n++;
            consumed[lines[r].trim()] = 1;
          });
        }
      }
    }
    return n;
  }

  // Epic vitals one-liner: "BP 118/72 | Pulse 92 | Temp 98.9 °F (37.2 °C) | Resp 18 | SpO2 96%"
  function parseEpicVitalsLine(line, t, out) {
    if (!/\|/.test(line) && !/^\s*(vitals|vs|vital signs)\s*:/i.test(line)) return 0;
    var n = 0;
    var parts = line.replace(/^\s*(vitals|vs|vital signs)\s*:?/i, '').split(/\s*[|;]\s*|,\s+(?=[A-Za-z])/);
    parts.forEach(function (p) {
      var m = p.match(/^\s*([A-Za-z][A-Za-z0-9 ()]*?)\s*:?\s*\(?!?\s*([<>]?\d[\d.,]*(?:\s*\/\s*\d+)?)\s*(.*)$/);
      if (!m) return;
      var label = m[1].trim();
      var val = m[2].replace(/\s+/g, '');
      if (/^(bp|blood pressure|nibp)$/i.test(label)) {
        var bp = val.split('/');
        pushObs(out, 'sbp', cleanNum(bp[0]), t, '', p);
        if (bp[1]) pushObs(out, 'dbp', cleanNum(bp[1]), t, '', p);
        n++;
        return;
      }
      var k = keyFor(label) || ({ temp: 'temp', tmax: 'temp', pulse: 'hr', resp: 'rr', spo2: 'spo2', wt: 'wt', weight: 'wt' })[label.toLowerCase()];
      if (!k) return;
      pushObs(out, k, normalizeValue(k, cleanNum(val), m[3]), t, flagFrom(m[3]), p);
      n++;
    });
    return n;
  }

  // Generic "Label   value  [flag] [unit] [ref] [date]" lines (Epic results, manual notes)
  function parseLooseLines(text, out, ref, already) {
    var lines = text.split(/\r?\n/);
    var ctxT = null, n = 0;
    lines.forEach(function (line) {
      var raw = line.trim();
      if (!raw) return;
      // Section headers carry a collection time for the rows below
      var hdrT = /(collected|resulted|specimen|results? for|lab results|labs?\s*\(|recent labs|drawn|as of|filed at|vitals?\s*\()/i.test(raw) ? parseDT(raw, ref) : null;
      if (hdrT) ctxT = hdrT;
      if (already[raw]) return;
      var lineT = parseDT(raw, ref) || ctxT;
      if (parseEpicVitalsLine(raw, lineT || ref, out)) { n++; return; }
      if (!lineT) return;
      // Label then value
      var m = raw.match(/^([A-Za-z][A-Za-z0-9 ,.\/%()'\-]{0,60}?)\s*(?::|\s)\s*(?:\(?([HLC])\)?\s+)?([<>]?=?\s*-?\d[\d,]*(?:\.\d+)?)(\s*\/\s*\d+)?\s*(\*|\(?[HLC]{1,2}\)?(?=\s|$)|high|low|critical)?\s*(.*)$/i);
      if (!m) return;
      var label = m[1].trim();
      if (/^\d/.test(label)) return;
      var k = keyFor(label);
      if (!k) {
        if (/^(bp|blood pressure)$/i.test(label) && m[4]) {
          pushObs(out, 'sbp', cleanNum(m[3]), lineT, '', raw);
          pushObs(out, 'dbp', cleanNum(m[4].replace('/', '')), lineT, '', raw);
          n++;
        }
        return;
      }
      // Avoid using a date fragment as the value ("Sodium 04/12/26")
      if (m[4] && k !== 'sbp') return;
      var v = normalizeValue(k, cleanNum(m[3]), m[6]);
      pushObs(out, k, v, lineT, flagFrom((m[2] || '') + ' ' + (m[5] || '')), raw);
      n++;
    });
    return n;
  }

  // Dedupe: same key + same minute → keep the last one seen
  function dedupeObs(list) {
    var map = {};
    list.forEach(function (o) {
      var key = o.k + '|' + Math.round(o.t / 60000);
      map[key] = o;
    });
    return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return a.t - b.t; });
  }

  function parseObservations(text, ref) {
    ref = ref || new Date();
    var cut = cutIOSection(text || '');
    var out = [];
    parseCernerObs(cut.rest, out);
    var seen = {};
    out.forEach(function (o) { if (o.r) seen[o.r.trim()] = 1; });
    // Lines that already produced Cerner observations should not be re-read
    cut.rest.split(/\r?\n/).forEach(function (l) {
      if (/\(\s*\d{1,2}\/\d{1,2}\/\d{2,4}\s+\d{1,2}:\d{2}/.test(l)) seen[l.trim()] = 1;
    });
    var gridOut = [], gridLines = {};
    parseGrids(cut.rest, gridOut, ref, gridLines);
    gridOut.forEach(function (o) { out.push(o); });
    var already = {};
    Object.keys(seen).forEach(function (k) { already[k] = 1; });
    Object.keys(gridLines).forEach(function (k) { already[k] = 1; });
    parseLooseLines(cut.rest, out, ref, already);
    // Derived MAP when only SBP/DBP present
    var res = dedupeObs(out);
    var byT = {};
    res.forEach(function (o) {
      if (o.k === 'sbp' || o.k === 'dbp' || o.k === 'map') {
        var tk = Math.round(o.t / 60000);
        byT[tk] = byT[tk] || {};
        byT[tk][o.k] = o;
      }
    });
    Object.keys(byT).forEach(function (tk) {
      var b = byT[tk];
      if (b.sbp && b.dbp && !b.map) {
        res.push({ k: 'map', v: Math.round((b.sbp.v + 2 * b.dbp.v) / 3), t: b.sbp.t, f: '', calc: 1 });
      }
    });
    return res.sort(function (a, b) { return a.t - b.t; });
  }

  // ───────────────────────── Intake / Output ─────────────────────────
  function ioCategory(dir, label) {
    var l = (label || '').toLowerCase();
    if (dir === 'in') {
      if (/\b(prbc|rbc|packed|ffp|plasma|platelet|cryo|blood product|albumin 5|albumin 25|transfus)/.test(l)) return 'Blood';
      if (/\b(oral|p\.?o\.?|by mouth|intake oral|fluids? \(oral\)|po intake|meal|drink)\b/.test(l)) return 'PO';
      if (/\b(enteral|tube feed|tf\b|peg|g-?tube|j-?tube|ng\b|nasogastric|og\b|orogastric|cortrak|dobhoff|feeding|free water|water flush|flush)\b/.test(l)) return 'Enteral';
      if (/\b(tpn|ppn|parenteral)\b/.test(l)) return 'TPN';
      if (/\b(iv|i\.v\.|ivpb|infusion|piggyback|medication|volume \(ml\)|crystalloid|lactated|ringer|saline|ns\b|lr\b|d5|dextrose|bolus|maintenance|drip|gtt)\b/.test(l)) return 'IV';
      return 'Other in';
    }
    if (/\b(urine|void|uop|foley|urinary|catheter output|condom cath|nephrostomy|bladder)\b/.test(l)) return /nephrostomy/.test(l) ? 'Neph' : 'Urine';
    if (/\b(stool|bm\b|bowel movement|rectal tube|fecal|ostomy|colostomy|ileostomy)\b/.test(l)) return /ostomy/.test(l) ? 'Ostomy' : 'Stool';
    if (/\b(emesis|vomit)\b/.test(l)) return 'Emesis';
    if (/\b(ngt|ng tube|nasogastric|og tube|orogastric|gastric)\b/.test(l)) return 'NG/OG';
    if (/\b(chest tube|pleural|thoracostomy)\b/.test(l)) return 'Chest tube';
    if (/\b(blood loss|ebl)\b/.test(l)) return 'Blood loss';
    if (/\b(dialysis|crrt|uf\b|ultrafiltration|hd\b)\b/.test(l)) return 'Dialysis/UF';
    if (/\b(jp|jackson|blake|drain|hemovac|wound vac|vac\b|penrose|biliary|t-?tube|pigtail|perc|ir drain)\b/.test(l)) return 'Drain';
    return 'Other out';
  }

  // Short drain names: "JP Neck right - Surgical Drain, Tube Output" → "JP Neck R"
  function shortDrain(label) {
    var s = (label || '')
      .replace(/^#\d+\s*/, '')
      .replace(/^Other:\s*/i, '')
      .split(/\s+-\s+/)[0]
      .replace(/\bright\b/gi, 'R').replace(/\bleft\b/gi, 'L')
      .replace(/\b(output|surgical|tube|drainage|amount|volume)\b/gi, '')
      .replace(/[,:]+/g, ' ').replace(/\s+/g, ' ').trim();
    return s.slice(0, 22) || 'Drain';
  }

  function parseIO(text, ref) {
    ref = ref || new Date();
    var entries = [], summaries = [];
    var cut = cutIOSection(text || '');
    if (cut.io) {
      var dir = null;
      cut.io.split(/\r?\n/).forEach(function (line) {
        var l = line.trim();
        if (!l) return;
        if (/^intake\b\s*$/i.test(l) || /^intake\s*:?\s*$/i.test(l)) { dir = 'in'; return; }
        if (/^output\b\s*$/i.test(l) || /^output\s*:?\s*$/i.test(l)) { dir = 'out'; return; }
        var m = l.match(/^(.*?):\s*(\d[\d,]*(?:\.\d+)?)\s*mL\b[^(]*\(\s*(\d{1,2}\/\d{1,2}\/\d{2,4}\s+\d{1,2}:\d{2}(?::\d{2})?)/i);
        if (!m || !dir) return;
        var t = parseDT(m[3]);
        if (!t) return;
        var label = m[1].trim();
        var desc = label;
        if (dir === 'in') {
          var dash = label.match(/\s-\s(.+)$/);
          desc = dash ? dash[1].trim() : label;
        }
        var cat = ioCategory(dir, label);
        entries.push({ d: dir, c: cat, n: cat === 'Drain' || cat === 'Chest tube' ? shortDrain(label) : cat, ml: cleanNum(m[2]), t: t.getTime(), r: desc });
      });
    }
    // Epic: "I/O last 3 completed shifts: In: 2400 [P.O.:1200; I.V.:1200] Out: 1800 [Urine:1800]"
    var ep = /I\/O\s+(last\s+\d+\s+completed\s+shifts?|this\s+shift|last\s+24\s*h(?:ou)?rs?)[^\n]*?(?:\n|\s)*In:\s*([\d,]+)(?:\s*\[([^\]]*)\])?[\s\S]{0,40}?Out:\s*([\d,]+)(?:\s*\[([^\]]*)\])?/gi;
    var m2;
    while ((m2 = ep.exec(text || '')) !== null) {
      summaries.push({
        label: m2[1].replace(/\s+/g, ' ').trim(),
        inn: cleanNum(m2[2]), out: cleanNum(m2[4]),
        inParts: (m2[3] || '').split(/;\s*/).filter(Boolean),
        outParts: (m2[5] || '').split(/;\s*/).filter(Boolean)
      });
    }
    // Epic: "Intake/Output Summary (Last 24 hours) at 04/12/26 0700 ... Intake 2400 ml ... Output 1800 ml ... Net 600 ml"
    var es = /Intake\/Output Summary\s*\(([^)]*)\)[^\n]*([\s\S]{0,400}?)Intake\s+([\d,]+)\s*ml[\s\S]{0,80}?Output\s+([\d,]+)\s*ml/gi;
    while ((m2 = es.exec(text || '')) !== null) {
      summaries.push({ label: m2[1].trim(), inn: cleanNum(m2[3]), out: cleanNum(m2[4]), inParts: [], outParts: [] });
    }
    // Cerner "Total Summary ... Intake mL 2400 ... Output mL 1800"
    var cs = (text || '').match(/Total\s+Summary[\s\S]*?Intake\s+mL\s+([\d,]+(?:\.\d+)?)[\s\S]*?Output\s+mL\s+([\d,]+(?:\.\d+)?)/i);
    if (cs) summaries.push({ label: 'Total summary', inn: cleanNum(cs[1]), out: cleanNum(cs[2]), inParts: [], outParts: [] });
    // Dedupe entries
    var seen = {};
    entries = entries.filter(function (e) {
      var key = e.d + e.r + e.t + e.ml;
      if (seen[key]) return false;
      seen[key] = 1;
      return true;
    }).sort(function (a, b) { return a.t - b.t; });
    return { entries: entries, summaries: summaries };
  }

  // ───────────────────────── Medications ─────────────────────────
  var MED_CATS = [
    { c: 'Pain / Sedation', re: /acetaminophen|tylenol|morphine|oxycodone|percocet|hydromorphone|dilaudid|fentanyl|tramadol|ketorolac|toradol|gabapentin|pregabalin|lidocaine patch|methocarbamol|robaxin|cyclobenzaprine|baclofen|ibuprofen|naproxen|celecoxib|ketamine|propofol|dexmedetomidine|precedex|midazolam|lorazepam|diazepam|methadone|buprenorphine|hydrocodone|tapentadol|meloxicam|diclofenac|bupivacaine|ropivacaine/i },
    { c: 'Antimicrobials', re: /vancomycin|piperacillin|tazobactam|zosyn|ceftriaxone|cefepime|cefazolin|ceftazidime|ceftaroline|cefoxitin|cefuroxime|cephalexin|cefpodoxime|cefdinir|ceftolozane|meropenem|ertapenem|imipenem|azithromycin|levofloxacin|ciprofloxacin|moxifloxacin|metronidazole|flagyl|clindamycin|doxycycline|minocycline|amoxicillin|augmentin|ampicillin|unasyn|sulbactam|sulfamethoxazole|trimethoprim|bactrim|linezolid|daptomycin|gentamicin|tobramycin|amikacin|fluconazole|micafungin|caspofungin|voriconazole|posaconazole|amphotericin|acyclovir|valacyclovir|oseltamivir|ganciclovir|valganciclovir|tigecycline|eravacycline|aztreonam|nitrofurantoin|rifampin|rifaximin|nystatin|penicillin|nafcillin|oxacillin|dicloxacillin/i },
    { c: 'Anticoag / Heme', re: /heparin|enoxaparin|lovenox|aspirin|clopidogrel|plavix|warfarin|coumadin|apixaban|eliquis|rivaroxaban|xarelto|dabigatran|fondaparinux|ticagrelor|prasugrel|tranexamic|aminocaproic|protamine|vitamin k|phytonadione|epoetin|filgrastim|argatroban|bivalirudin|ferrous|iron sucrose|folic acid|cyanocobalamin/i },
    { c: 'Cardiac / BP', re: /metoprolol|carvedilol|labetalol|esmolol|atenolol|propranolol|amlodipine|nifedipine|diltiazem|verapamil|lisinopril|enalapril|losartan|valsartan|sacubitril|hydralazine|nitroglycerin|isosorbide|clonidine|spironolactone|furosemide|lasix|bumetanide|torsemide|chlorthalidone|hydrochlorothiazide|metolazone|acetazolamide|amiodarone|digoxin|atorvastatin|rosuvastatin|simvastatin|pravastatin|norepinephrine|levophed|epinephrine|phenylephrine|vasopressin|dopamine|dobutamine|milrinone|midodrine|nicardipine|clevidipine|hydralazine/i },
    { c: 'GI / Bowel', re: /pantoprazole|protonix|omeprazole|esomeprazole|lansoprazole|famotidine|pepcid|sucralfate|ondansetron|zofran|metoclopramide|reglan|prochlorperazine|compazine|promethazine|senna|sennosides|docusate|colace|polyethylene glycol|miralax|bisacodyl|dulcolax|lactulose|magnesium citrate|loperamide|simethicone|octreotide|ursodiol|pancrelipase|creon|glycopyrrolate|scopolamine|fleet|enema|methylnaltrexone|alvimopan|erythromycin.*motility/i },
    { c: 'Endocrine / Insulin', re: /insulin|lispro|aspart|glargine|lantus|detemir|degludec|humalog|novolog|metformin|glipizide|glyburide|sitagliptin|empagliflozin|dapagliflozin|semaglutide|liraglutide|levothyroxine|synthroid|liothyronine|hydrocortisone|prednisone|methylprednisolone|solu-?medrol|dexamethasone|decadron|fludrocortisone|dextrose 50|glucagon|desmopressin/i },
    { c: 'Pulm', re: /albuterol|ipratropium|duoneb|levalbuterol|budesonide|fluticasone|tiotropium|montelukast|acetylcysteine|guaifenesin|benzonatate|sodium chloride 3%|hypertonic saline neb|formoterol|salmeterol|arformoterol/i },
    { c: 'Fluids / Lytes / Nutrition', re: /lactated ringer|ringer|sodium chloride 0\.9|normal saline|\bns\b|d5w|dextrose 5|d5ns|d5 1\/2|plasma-?lyte|potassium chloride|kcl|potassium phosphate|sodium phosphate|magnesium sulfate|magnesium oxide|calcium gluconate|calcium chloride|calcium carbonate|sodium bicarbonate|albumin|tpn|ppn|parenteral nutrition|lipid|intralipid|smoflipid|thiamine|multivitamin|vitamin d|cholecalciferol|zinc|tube feed|nepro|jevity|vital|osmolite|peptamen|vivonex|glucerna|ensure/i },
    { c: 'Neuro / Psych', re: /levetiracetam|keppra|phenytoin|fosphenytoin|lacosamide|valproate|lamotrigine|haloperidol|quetiapine|olanzapine|risperidone|sertraline|escitalopram|citalopram|fluoxetine|trazodone|mirtazapine|bupropion|venlafaxine|duloxetine|melatonin|nimodipine|donepezil|memantine|carbidopa|ropinirole|nicotine|thiamine|naloxone|chlordiazepoxide|phenobarbital|clonazepam|alprazolam|hydroxyzine|diphenhydramine/i },
    { c: 'GU', re: /tamsulosin|flomax|finasteride|oxybutynin|bethanechol|phenazopyridine/i }
  ];

  function medCategory(name) {
    for (var i = 0; i < MED_CATS.length; i++) if (MED_CATS[i].re.test(name)) return MED_CATS[i].c;
    return 'Other';
  }

  var ROUTE_RE = /\b(oral|po|iv|ivpb|iv push|intravenous|subcut(?:aneous)?|sq|sc|im|intramuscular|inhal(?:ation|ed)?|neb(?:ulized)?|topical|transdermal|patch|pr|rectal|sublingual|sl|ng|g-?tube|j-?tube|per tube|enteral|ophthalmic|otic|nasal|intranasal|epidural|vaginal)\b/i;
  var FREQ_RE = /\b(q\s?\d{1,2}\s?(?:h|hr|hrs|hours?|min)|q\s?\d{1,2}-\d{1,2}\s?h(?:r|rs)?|qd|daily|once daily|bid|tid|qid|qhs|hs|nightly|at bedtime|qam|qpm|q ?am|weekly|every \d+ (?:hours?|hrs?|min(?:utes)?)|every morning|every evening|twice daily|three times daily|four times daily|once|one time|continuous|titrate|stat|now|ac\b|ac & hs|before meals|with meals|q shift|q ?week)\b/i;

  function abbrevRoute(r) {
    if (!r) return '';
    var l = r.toLowerCase();
    if (/oral|po/.test(l)) return 'PO';
    if (/ivpb|iv push|intravenous|^iv$/.test(l)) return 'IV';
    if (/subcut|sq|sc/.test(l)) return 'SQ';
    if (/im|intramuscular/.test(l)) return 'IM';
    if (/inhal|neb/.test(l)) return 'INH';
    if (/topical/.test(l)) return 'TOP';
    if (/transdermal|patch/.test(l)) return 'TD';
    if (/pr|rectal/.test(l)) return 'PR';
    if (/sublingual|sl/.test(l)) return 'SL';
    if (/ng|tube|enteral/.test(l)) return 'per tube';
    return r.toUpperCase();
  }

  function parseMedLine(line, kindHint) {
    var raw = line.replace(/\s+/g, ' ').trim();
    if (!raw || raw.length < 3) return null;
    if (/^(medication|scheduled|prn|continuous|active|current|discontinued|home|prior to admission|inpatient|facility|dose|route|frequency|last (dose|admin)|\(?none\)?|no active|order|start|end)\b[^a-z]*$/i.test(raw)) return null;
    if (/^(medications?|meds)\s*(\(\d+\))?\s*:?\s*$/i.test(raw)) return null;
    var s = raw.replace(/^[•\-*·▪◦\d.)\s]+/, '');
    var prn = /\bprn\b|as needed/i.test(s);
    var infusion = /\b(continuous|infusion|drip|gtt|titrate|mL\/h(?:r)?|mcg\/kg\/min|mcg\/min|units?\/h(?:r)?|mg\/h(?:r)?|rate:)\b/i.test(s) || kindHint === 'infusion';
    // Name = text before the first dose number or comma
    var nm = s.match(/^([A-Za-z][A-Za-z0-9\-\/'(). ]*?)(?=\s+\d|\s*,|\s+\(|\s+(?:tablet|capsule|injection|solution|suspension|patch|cream|ointment|inhaler|neb)\b|$)/i);
    var name = (nm ? nm[1] : s.split(/[ ,]/)[0]).trim();
    name = name.replace(/\b(tablet|tab|capsule|cap|injection|inj|solution|soln|oral|iv)\b.*$/i, '').trim() || name;
    var dose = (s.match(/(\d[\d,.]*\s*(?:-\s*\d[\d,.]*\s*)?(?:mg|mcg|g|gram|units?|unit|mEq|mmol|mL|meq|%|puffs?|tabs?|drops?|L)(?:\/(?:kg|hr|h|min|kg\/min|kg\/hr))*)/i) || [])[1] || '';
    var route = (s.match(ROUTE_RE) || [])[1] || '';
    var freq = (s.match(FREQ_RE) || [])[1] || '';
    var indication = (s.match(/\bprn\s*(?:for|:)?\s*([a-z][a-z /]{2,30})/i) || [])[1] || '';
    var kind = infusion ? 'infusion' : (prn || kindHint === 'prn') ? 'prn' : 'sched';
    if (kindHint === 'prn') kind = 'prn';
    return {
      name: name.replace(/\s+/g, ' '),
      dose: dose.replace(/\s+/g, ' '),
      route: abbrevRoute(route),
      freq: freq,
      prn: kind === 'prn',
      ind: indication.trim(),
      kind: kind,
      cat: medCategory(s),
      raw: raw
    };
  }

  function sectionLines(text, startRe, stopRe) {
    var lines = text.split(/\r?\n/);
    var res = [], on = false;
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i];
      if (!on) {
        var sm = l.match(startRe);
        if (sm) {
          on = true;
          var tail = l.slice(sm.index + sm[0].length).trim();
          if (tail) res.push(tail);
        }
        continue;
      }
      if (stopRe.test(l)) {
        on = false;
        var again = l.match(startRe);
        if (again) { on = true; var t2 = l.slice(again.index + again[0].length).trim(); if (t2) res.push(t2); }
        continue;
      }
      res.push(l);
    }
    return res;
  }

  function parseMeds(text) {
    text = text || '';
    var inpt = [], home = [];
    var STOP = /^\s*(<[A-Z]|DIET ORDER:|CONSULTATION:|PROCEDURE:|IMAGING:|LABS?:|NUTRITION:|ALLERGIES|VITALS?:|I\/O|INTAKE|ASSESSMENT|PLAN|PHYSICAL EXAM|LINES|Recent Labs|Lab Results|Objective|Subjective|Review of Systems|Scheduled Meds|Continuous Infusions|PRN Meds|Infusions|Home Medications|Prior to Admission|Outpatient Medications|Current Facility-Administered|Current Outpatient)/i;
    function add(list, lines, hint) {
      lines.forEach(function (l) {
        if (!l.trim()) return;
        // Epic tables: "acetaminophen (TYLENOL) tablet 650 mg  650 mg Oral Q6H PRN ..." keep as is
        var med = parseMedLine(l.replace(/\t+/g, ' '), hint);
        if (med && /[a-z]{3}/i.test(med.name)) list.push(med);
      });
    }
    // Cerner
    add(inpt, sectionLines(text, /Medications.*?\(\d+\)\s*Active\s*:?/i, STOP));
    var hm = text.search(/<HOME MEDICATIONS>/i);
    if (hm !== -1) {
      var after = text.slice(hm);
      var am = after.match(/Active\s*\n([\s\S]*?)(?=\n<[A-Z]|$)/i);
      if (am) add(home, am[1].split('\n'));
    }
    // Epic
    add(inpt, sectionLines(text, /^\s*Scheduled Meds\s*:?/im, STOP), 'sched');
    add(inpt, sectionLines(text, /^\s*(Continuous Infusions|Infusions)\s*:?/im, STOP), 'infusion');
    add(inpt, sectionLines(text, /^\s*PRN Meds\s*:?/im, STOP), 'prn');
    add(inpt, sectionLines(text, /^\s*Current Facility-Administered Medications\s*:?/im, STOP));
    add(home, sectionLines(text, /^\s*(Home Medications|Prior to Admission medications|Outpatient Medications|Current Outpatient Medications on File)\s*:?/im, STOP));
    // Dedupe by raw line
    function uniq(list) {
      var s = {};
      return list.filter(function (m) { var k = m.raw.toLowerCase(); if (s[k]) return false; s[k] = 1; return true; });
    }
    return { inpatient: uniq(inpt), home: uniq(home) };
  }

  // ───────────────────────── Patient header info ─────────────────────────
  function parseHeader(text) {
    text = text || '';
    var info = {};
    var nm = text.match(/NAME:\s*\[([^\]]+)\]/i) || text.match(/(?:^|\n)\s*(?:Patient\s*)?Name:\s*([A-Z][A-Za-z'\- ]+,\s*[A-Za-z'\- ]+)/i);
    if (!nm) {
      var first = text.split('\n').slice(0, 5);
      for (var i = 0; i < first.length; i++) {
        var fm = first[i].match(/^\s*([A-Z][A-Z'\-]+,\s*[A-Z][A-Za-z'\- ]+?)(?:\s{2,}|\t|\s*\(|\s*$|\s+\d)/);
        if (fm) { nm = [null, fm[1]]; break; }
      }
    }
    if (nm) info.name = nm[1].trim();
    var mrn = text.match(/\bMRN\s*[:#]?\s*([A-Z0-9\-]{5,})/i);
    if (mrn) info.mrn = mrn[1];
    var rm = text.match(/\b(?:Room|Rm|Bed|Location)\s*[:#]?\s*([A-Z0-9][A-Z0-9\- \/]{1,14})(?:\s{2,}|\n|,|$)/i);
    if (rm) info.room = rm[1].trim();
    var age = text.match(/\bAge:\s*(\d+)\s*(?:Years|yo|y)/i) || text.match(/\b(\d{1,3})\s*(?:y\.?o\.?|year[- ]old)\b/i);
    if (age) info.age = parseInt(age[1], 10);
    var wt = text.match(/Weight(?: Measured| Dosing)?:\s*([\d.]+)\s*kg/i);
    if (wt) info.weight = parseFloat(wt[1]);
    var diet = text.match(/DIET ORDER:\s*([^\n]+)/i) || text.match(/(?:^|\n)\s*Diet(?: Order)?s?:\s*([^\n]+)/i);
    if (diet) info.diet = diet[1].trim();
    var allergy = text.match(/(?:^|\n)\s*Allergies?(?:\s*\(\d+\))?\s*:?\s*([^\n]+)/i);
    if (allergy && !/^\s*$/.test(allergy[1])) info.allergies = allergy[1].trim().slice(0, 200);
    return info;
  }

  function detectSource(text) {
    if (/<Intake and Output Start>|\(\d{2}\/\d{2}\/\d{2}\s+\d{2}:\d{2}:\d{2}\)|Medications.*\(\d+\)\s*Active/i.test(text)) return 'Cerner';
    if (/Scheduled Meds|Continuous Infusions|PRN Meds|I\/O last \d+ completed shifts|Recent Labs|Lab Results|Prior to Admission medications|Intake\/Output Summary/i.test(text)) return 'Epic';
    return 'Text';
  }

  function parseAll(text, ref) {
    return {
      source: detectSource(text || ''),
      header: parseHeader(text),
      obs: parseObservations(text, ref),
      io: parseIO(text, ref),
      meds: parseMeds(text)
    };
  }

  var api = {
    PARAMS: PARAMS, GROUPS: GROUPS, BY_KEY: BY_KEY,
    keyFor: keyFor, norm: norm, parseDT: parseDT, judge: judge,
    parseObservations: parseObservations, parseIO: parseIO, parseMeds: parseMeds,
    parseMedLine: parseMedLine, medCategory: medCategory, MED_CATS: MED_CATS,
    parseHeader: parseHeader, detectSource: detectSource, parseAll: parseAll,
    ioCategory: ioCategory
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MLParse = api;
})(typeof window !== 'undefined' ? window : this);
