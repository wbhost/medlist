/* MedList — rapid rounding app (mobile-first)
 * Data lives in localStorage under the same keys as the classic app
 * (medlistsMeta / medlistData_<id>), so both views share one patient list.
 */
(function () {
  'use strict';
  var P = window.MLParse;

  // ───────────────────────── Constants ─────────────────────────
  var LISTS_META_KEY = 'medlistsMeta';
  var LIST_DATA_PREFIX = 'medlistData_';
  var PREFS_KEY = 'medlistPrefs';
  var TODO_SUG_MARKER = '=== AUTO-GENERATED SUGGESTIONS ===';

  var PRIORITIES = [
    { k: 'critical', name: 'Critical', color: '#ff3b3b', hint: 'See first — unstable' },
    { k: 'high', name: 'High', color: '#c0262d', hint: 'Urgent patient / urgent scans' },
    { k: 'medium', name: 'Medium', color: '#ff8a00', hint: 'Non-urgent consult / therapy' },
    { k: 'medium-low', name: 'Med-low', color: '#f5c400', hint: 'Following up non-urgent scans' },
    { k: 'low', name: 'Low', color: '#9b5cf6', hint: 'Notes and small tasks' },
    { k: 'very-low', name: 'Very low', color: '#3b82f6', hint: 'Late follow-ups' },
    { k: '', name: 'None', color: '#5b6476', hint: 'No priority set' }
  ];

  var STATUSES = [
    { k: 'active', name: 'Active' }, { k: 'watch', name: 'Watch' }, { k: 'pending', name: 'Pending' },
    { k: 'stable', name: 'Stable' }, { k: 'resolved', name: 'Resolved' }
  ];
  var SYSTEMS = ['', 'Neuro', 'Pulm', 'CV', 'GI', 'Renal/FEN', 'Heme', 'ID', 'Endo', 'MSK/Skin', 'Wound', 'Psych', 'Onc', 'Dispo', 'Other'];

  // Problem item types. `p` = prefix written to the stored text (compatible with classic app).
  var ITEM_TYPES = [
    { k: 'pending', name: 'Plan', p: '○', e: '☑️' },
    { k: 'plain', name: 'Info', p: '', e: '📝' },
    { k: 'imaging', name: 'Imaging', p: '◉', e: '🩻' },
    { k: 'study', name: 'Labs', p: '⬡', e: '🧪' },
    { k: 'intervention', name: 'Procedure', p: '⚙', e: '🔪' },
    { k: 'consult', name: 'Consult', p: '◈', e: '🩺' },
    { k: 'followup', name: 'Pending', p: '⧗', e: '⏳' },
    { k: 'done', name: 'Done', p: '✓', e: '✅' }
  ];
  var TYPE_BY_K = {};
  ITEM_TYPES.forEach(function (t) { TYPE_BY_K[t.k] = t; });
  // Order inside a problem: info lines, then labeled findings, then the Plan (tasks)
  var INFO_ORDER = ['plain', 'imaging', 'study', 'intervention', 'consult', 'followup'];
  var EMR_LABEL = { imaging: 'Imaging', study: 'Labs', intervention: 'Procedures', consult: 'Consults', followup: 'Pending' };
  var LABEL_TO_TYPE = [
    [/^imaging$/i, 'imaging'], [/^(labs?|studies|micro|cultures?)$/i, 'study'], [/^(procedures?|interventions?|surgeries|surgery|ops?)$/i, 'intervention'],
    [/^(consults?|consultants?)$/i, 'consult'], [/^(pending|follow[- ]?ups?|f\/u)$/i, 'followup']
  ];

  var COMMON_PROBLEMS = [
    'Sepsis', 'Septic shock', 'Acute hypoxic respiratory failure', 'Pneumonia', 'Aspiration pneumonia', 'COPD exacerbation', 'Pleural effusion', 'Pneumothorax',
    'AKI', 'CKD', 'Hyperkalemia', 'Hypokalemia', 'Hyponatremia', 'Hypomagnesemia', 'Hypophosphatemia', 'Metabolic acidosis',
    'Acute blood loss anemia', 'Anemia', 'Thrombocytopenia', 'Coagulopathy', 'DVT', 'PE', 'DVT prophylaxis',
    'Atrial fibrillation', 'Hypertension', 'Hypotension', 'Shock', 'CHF exacerbation', 'NSTEMI', 'Demand ischemia',
    'SBO', 'Ileus', 'Bowel perforation', 'Diverticulitis', 'Appendicitis', 'Cholecystitis', 'Choledocholithiasis', 'Pancreatitis', 'GI bleed', 'C. diff colitis', 'Anastomotic leak',
    'Intra-abdominal abscess', 'Wound infection', 'Cellulitis', 'Necrotizing soft tissue infection', 'UTI', 'Bacteremia',
    'Diabetes mellitus type 2', 'Hyperglycemia', 'DKA', 'Adrenal insufficiency', 'Hypothyroidism',
    'Delirium', 'Alcohol withdrawal', 'TBI', 'Seizure', 'Stroke', 'Pain control',
    'Rib fractures', 'Pelvic fracture', 'Splenic laceration', 'Liver laceration', 'Femur fracture', 'Spine fracture',
    'Malnutrition', 'Dysphagia', 'Pressure injury', 'Urinary retention', 'Constipation',
    'Post-op day', 'Goals of care', 'Disposition'
  ];

  var CHECK_CORE = {
    consult: [
      { s: 'Staff / note', t: 'Add to list' },
      { s: 'Staff / note', t: 'Review Hx / vitals / I&Os / labs / imaging' },
      { s: 'Staff / note', t: 'Staff with attending' },
      { s: 'Staff / note', t: 'Complete NOTE (include HCP)' },
      { s: 'Recommendations', t: 'Addendum with evidence-based recommendations' },
      { s: 'Recommendations', t: 'Sign out to primary team / ED' }
    ],
    patient: [
      { s: 'Staff / note', t: 'Staff with attending' },
      { s: 'Staff / note', t: 'Order scans' },
      { s: 'Staff / note', t: 'Complete NOTE (include HCP)' },
      { s: 'Staff / note', t: 'Procedure note' },
      { s: 'Imaging & labs', t: 'Primary review of imaging' },
      { s: 'Imaging & labs', t: 'Follow up attending reads' },
      { s: 'Imaging & labs', t: 'Review labs' },
      { s: 'Dispo', t: 'Sign-out (ICU / floor / ED)' },
      { s: 'Dispo', t: 'Update family' },
      { s: 'Dispo', t: 'Addendum with evidence-based recommendations' }
    ]
  };
  var CHECK_OPTIONAL = [
    { s: 'Orders', t: 'Extra scans / consults' }, { s: 'Orders', t: 'PSO (if admitting) + call bed board' },
    { s: 'Patient care', t: 'Glucose checks' }, { s: 'Patient care', t: 'Telemetry' }, { s: 'Patient care', t: 'Strict I&O' },
    { s: 'Patient care', t: 'SCDs' }, { s: 'Patient care', t: 'Neuro / neurovascular checks' }, { s: 'Patient care', t: 'Lines / drains care' },
    { s: 'Patient care', t: 'Daily weight' }, { s: 'Activity', t: 'Activity level (OOB / assist / bedrest)' }, { s: 'Activity', t: 'Weight-bearing status' },
    { s: 'Diet', t: 'Diet vs NPO / IVF' }, { s: 'Diet', t: 'TPN / nutrition consult' },
    { s: 'Meds', t: 'Pain meds + bowel regimen' }, { s: 'Meds', t: 'DVT prophylaxis' }, { s: 'Meds', t: 'Home medications' },
    { s: 'Labs', t: 'AM labs ordered' }, { s: 'Labs', t: 'Daily imaging' },
    { s: 'Resp', t: 'Incentive spirometry' }, { s: 'Resp', t: 'Vent settings' }, { s: 'Resp', t: 'Nebs / chest PT' },
    { s: 'OR', t: 'NPO at midnight ± IVF' }, { s: 'OR', t: 'Book OR + call OR' }, { s: 'OR', t: 'Consent' },
    { s: 'OR', t: 'Type & screen' }, { s: 'OR', t: 'Preop labs / EKG / CXR' }, { s: 'OR', t: 'Coags' }
  ];
  // Classic-app checklist order (for migrating old checkbox state by index)
  var LEGACY_CONSULT_ITEMS = ['Add to list', 'Review Hx / vitals / I&Os / labs / imaging', 'Staff with attending', 'Complete NOTE (include HCP)', 'Addendum with evidence-based recommendations', 'Sign out to primary team / ED'];
  var LEGACY_TRAUMA_ITEMS = ['Staff with attending', 'Order scans', 'Complete NOTE (include HCP)', 'Procedure note', 'Primary review of imaging', 'Follow up attending reads', 'Review labs', 'Sign-out (ICU / floor / ED)', 'Update family', 'Addendum with evidence-based recommendations'];

  // ───────────────────────── State ─────────────────────────
  var S = {
    lists: [], listId: null, patients: [], checklistStates: {},
    prefs: { theme: 'dark', countChecklist: true, sort: 'priority', dataFilter: 'all', expandTasks: false },
    filter: 'open', q: '', route: { name: 'list' },
    ui: { composerType: {}, editing: null, rawProblems: false, openProb: null }
  };

  // ───────────────────────── Utils ─────────────────────────
  function $(sel, el) { return (el || document).querySelector(sel); }
  function $all(sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function uid() { return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function fmtDT(t) { var d = new Date(t); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function fmtD(t) { var d = new Date(t); return (d.getMonth() + 1) + '/' + d.getDate(); }
  function fmtT(t) { var d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function ago(t) {
    var h = (Date.now() - t) / 36e5;
    if (h < 1) return Math.max(1, Math.round(h * 60)) + 'm ago';
    if (h < 36) return Math.round(h) + 'h ago';
    return Math.round(h / 24) + 'd ago';
  }
  function fmtNum(k, v) {
    if (typeof v !== 'number') return esc(v);
    var p = P.BY_KEY[k];
    var d = p && p.d != null ? p.d : (Math.abs(v) < 10 && v % 1 ? 1 : 0);
    var s = v.toFixed(d);
    if (d > 0 && !(p && p.d != null)) s = s.replace(/\.?0+$/, '');
    return s;
  }
  function fmtML(v) { return v >= 1000 ? (v / 1000).toFixed(v % 1000 ? 1 : 0) + 'L' : Math.round(v) + ''; }
  function signed(v) { return (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(Math.round(v)); }
  function ICON(name) {
    var paths = {
      back: '<path d="M15 18l-6-6 6-6"/>', fwd: '<path d="M9 18l6-6-6-6"/>', more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
      plus: '<path d="M12 5v14M5 12h14"/>', search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
      paste: '<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4.5V3h6v1.5M9 10h6M9 14h6M9 18h3"/>',
      home: '<path d="M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z"/>',
      chart: '<path d="M4 4v16h16"/><path d="M7 15l4-4 3 3 5-6"/>', list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2"/><circle cx="4.5" cy="12" r="1.2"/><circle cx="4.5" cy="18" r="1.2"/>',
      pill: '<rect x="3" y="8.5" width="18" height="7" rx="3.5" transform="rotate(-35 12 12)"/><path d="M9.5 8.3l5 7.4" />',
      copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
      edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', text: '<path d="M5 6h14M5 12h14M5 18h9"/>',
      x: '<path d="M6 6l12 12M18 6L6 18"/>', up: '<path d="M6 15l6-6 6 6"/>', down: '<path d="M6 9l6 6 6-6"/>'
    };
    return '<svg viewBox="0 0 24 24">' + (paths[name] || '') + '</svg>';
  }
  var CHECK_SVG = '<span class="box"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>';

  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('show'); }, 1600);
  }
  function copyText(text, label) {
    function done() { toast(label || 'Copied'); }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else fallback();
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
      try { document.execCommand('copy'); done(); } catch (e) { toast('Copy failed'); }
      document.body.removeChild(ta);
    }
  }

  // ───────────────────────── Storage ─────────────────────────
  function loadPrefs() {
    try { Object.assign(S.prefs, JSON.parse(localStorage.getItem(PREFS_KEY) || '{}')); } catch (e) {}
  }
  function savePrefs() { try { localStorage.setItem(PREFS_KEY, JSON.stringify(S.prefs)); } catch (e) {} }

  function genListId() { return 'list_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7); }

  function loadAll() {
    var meta = null;
    try { meta = JSON.parse(localStorage.getItem(LISTS_META_KEY) || 'null'); } catch (e) {}
    if (meta && meta.lists && meta.lists.length) {
      S.lists = meta.lists;
      var id = meta.activeId && S.lists.some(function (l) { return l.id === meta.activeId; }) ? meta.activeId : S.lists[0].id;
      loadList(id);
      return;
    }
    // Migrate the oldest single-list format if present
    var legacy = null;
    try { legacy = JSON.parse(localStorage.getItem('ultimatePatientList') || 'null'); } catch (e) {}
    var id2 = genListId();
    S.lists = [{ id: id2, name: 'My List' }];
    S.listId = id2;
    S.patients = legacy && Array.isArray(legacy.patients) ? legacy.patients : [];
    S.checklistStates = (legacy && legacy.checklistStates) || {};
    migrateAll();
    save();
  }

  function loadList(id) {
    S.listId = id;
    var data = null;
    try { data = JSON.parse(localStorage.getItem(LIST_DATA_PREFIX + id) || 'null'); } catch (e) {}
    S.patients = data && Array.isArray(data.patients) ? data.patients : [];
    S.checklistStates = (data && data.checklistStates) || {};
    migrateAll();
  }

  var saveTimer = null, dirty = false;
  function save(now) {
    clearTimeout(saveTimer);
    dirty = true;
    var write = function () {
      dirty = false;
      try {
        localStorage.setItem(LIST_DATA_PREFIX + S.listId, JSON.stringify({
          version: '2.0', timestamp: new Date().toISOString(), patients: S.patients, checklistStates: S.checklistStates
        }));
        localStorage.setItem(LISTS_META_KEY, JSON.stringify({ activeId: S.listId, lists: S.lists }));
      } catch (e) {
        toast('Storage full — export a backup and trim old lists');
        console.error(e);
      }
    };
    if (now) write(); else saveTimer = setTimeout(write, 150);
  }
  // Flush a pending save when the page is hidden/closed (only if something changed)
  function flush() { if (dirty) save(true); }
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', function () { if (document.hidden) flush(); });
  // Another tab (e.g. the classic app) changed the list → reload it here
  window.addEventListener('storage', function (e) {
    if (dirty || !e.key || (e.key !== LISTS_META_KEY && e.key !== LIST_DATA_PREFIX + S.listId)) return;
    loadAll(); render();
  });

  // Per-patient migration from classic-app fields
  function migrateAll() {
    S.patients.forEach(function (p, idx) {
      if (!p || typeof p !== 'object') return;
      if (!p.mlId) { p.mlId = uid(); S._migrated = true; }
      if (!p.Type) p.Type = 'Patient';
      // Completion is now derived from the checklist; restore any priority the classic app replaced with "C"
      if (String(p.Priority || '').toLowerCase() === 'c' || String(p.Priority || '').toLowerCase() === 'complete') {
        p.Priority = p._prevPriority || '';
        delete p._prevPriority;
      }
      if (!p.mlCheck) {
        p.mlCheck = {};
        var st = S.checklistStates[idx + '_' + (p.Name || 'unnamed')];
        if (st) {
          var names = p.Type === 'Consult' ? LEGACY_CONSULT_ITEMS : LEGACY_TRAUMA_ITEMS;
          names.forEach(function (n, i) { if (st['item_' + i]) p.mlCheck[n] = true; });
        }
      }
    });
  }

  // ───────────────────────── Domain helpers ─────────────────────────
  function prio(p) {
    var raw = String(p.Priority || '').trim().toLowerCase();
    var found = PRIORITIES.filter(function (x) { return x.k === raw; })[0];
    if (found) return found;
    var n = parseInt(raw, 10);
    if (!isNaN(n)) return PRIORITIES[n <= 1 ? 0 : n === 2 ? 1 : n <= 4 ? 2 : n === 5 ? 3 : n <= 7 ? 4 : 5];
    return PRIORITIES[PRIORITIES.length - 1];
  }
  function prioRank(p) { var k = prio(p).k; var i = PRIORITIES.map(function (x) { return x.k; }).indexOf(k); return i < 0 ? 99 : i; }
  function isConsult(p) { return p.Type === 'Consult'; }

  function oneLiner(p) {
    var src = p.Problems || p.HPI || p.CC || '';
    var line = String(src).split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean)[0] || '';
    return line.replace(/^(hpi|one[- ]?liner|summary|clinical summary)\s*[:\-]\s*/i, '');
  }

  // To do field (shared with classic app): "[ ] task" / "[x] task" / plain lines
  function parseTodo(text) {
    text = text || '';
    var i = text.indexOf(TODO_SUG_MARKER);
    var user = i >= 0 ? text.slice(0, i).replace(/\s+$/, '') : text;
    var sug = i >= 0 ? text.slice(i + TODO_SUG_MARKER.length).trim() : '';
    var items = [];
    user.split('\n').forEach(function (line) {
      if (/^\[x\]\s/i.test(line)) items.push({ type: 'task', text: line.slice(4), done: true });
      else if (/^\[ \]\s/.test(line)) items.push({ type: 'task', text: line.slice(4), done: false });
      else if (line.trim()) items.push({ type: 'plain', text: line });
    });
    return { items: items, sug: sug };
  }
  function serializeTodo(td) {
    var lines = td.items.map(function (it) { return it.type === 'task' ? (it.done ? '[x] ' : '[ ] ') + it.text : it.text; });
    var out = lines.join('\n');
    if (td.sug) out += '\n\n' + TODO_SUG_MARKER + '\n' + td.sug;
    return out;
  }

  // Problems (stored in the ICS field, same "## n. [status] [sys:X] name" format as the classic app).
  // Also reads the EMR text format ("## 1. Name / Imaging: … / Plan: / -task").
  function parseProblems(text) {
    text = text || '';
    if (!text.trim()) return { list: [], legacy: '' };
    var list = [], cur = null, inPlan = false;
    text.split('\n').forEach(function (line) {
      var m = line.match(/^##\s*\d+[.)]?\s+(?:\[(\w+)\]\s+)?(?:\[sys:([^\]]+)\]\s+)?(.+)/);
      if (m) {
        cur = { name: m[3].trim(), status: (m[1] || 'active').toLowerCase(), system: (m[2] || '').trim(), items: [] };
        list.push(cur);
        inPlan = false;
        return;
      }
      if (!cur) return;
      var t = line.trim().replace(/\uFE0F/g, '');
      if (!t) return;
      var first = t.charAt(0);
      for (var i = 0; i < ITEM_TYPES.length; i++) {
        var it = ITEM_TYPES[i];
        if (it.p && first === it.p) { cur.items.push({ type: it.k, text: t.slice(1).trim() }); return; }
      }
      var lab = t.match(/^([A-Za-z\/ -]{2,20}):\s*(.*)$/);
      if (lab) {
        if (/^plan$/i.test(lab[1].trim())) {
          inPlan = true;
          if (lab[2].trim()) cur.items.push({ type: 'pending', text: lab[2].trim() });
          return;
        }
        for (var j = 0; j < LABEL_TO_TYPE.length; j++) {
          if (LABEL_TO_TYPE[j][0].test(lab[1].trim())) {
            inPlan = false;
            if (lab[2].trim()) cur.items.push({ type: LABEL_TO_TYPE[j][1], text: lab[2].trim() });
            return;
          }
        }
      }
      var dash = t.match(/^[-•*–]\s*(.*)$/);
      if (dash && dash[1]) {
        var d = dash[1].trim();
        if (/^[✓✅]/.test(d)) cur.items.push({ type: 'done', text: d.replace(/^[✓✅]\s*/, '') });
        else cur.items.push({ type: inPlan ? 'pending' : 'pending', text: d });
        return;
      }
      cur.items.push({ type: inPlan ? 'pending' : 'plain', text: t });
    });
    if (!list.length) return { list: [], legacy: text };
    return { list: list, legacy: '' };
  }
  function serializeProblems(list) {
    return list.map(function (p, i) {
      var head = '## ' + (i + 1) + '. [' + (p.status || 'active') + '] ' + (p.system ? '[sys:' + p.system + '] ' : '') + (p.name || '(untitled)');
      var items = p.items.map(function (it) { var pf = (TYPE_BY_K[it.type] || {}).p; return pf ? pf + ' ' + it.text : it.text; });
      return [head].concat(items).join('\n');
    }).join('\n\n');
  }
  function freeTextToProblems(text) {
    var list = [], cur = null;
    String(text || '').split('\n').forEach(function (raw) {
      var line = raw.replace(/\s+$/, '');
      if (!line.trim()) return;
      var isItem = /^\s+\S/.test(line) || /^\s*[-•*–·○✓]\s+/.test(line);
      if (!isItem || !cur) {
        var name = line.replace(/^\s*(#\s*\d*\.?|\d+[.)]|problem\s*\d*:?)\s*/i, '').trim();
        // "Name: plan; plan" → split inline plans
        var parts = name.split(/\s+[-–:]\s+|:\s+/);
        cur = { name: parts[0] || name, status: 'active', system: '', items: [] };
        if (parts.length > 1) parts.slice(1).join(': ').split(/;\s*/).forEach(function (x) { if (x.trim()) cur.items.push({ type: 'plain', text: x.trim() }); });
        list.push(cur);
      } else {
        cur.items.push({ type: /^\s*✓/.test(line) ? 'done' : /^\s*○/.test(line) ? 'pending' : 'plain', text: line.replace(/^\s*[-•*–·○✓]?\s*/, '') });
      }
    });
    return list;
  }
  function getProblems(p) { return parseProblems(p.ICS).list; }
  function setProblems(p, list) { p.ICS = serializeProblems(list); save(); }

  // Plain text for the EMR — the user's format:
  // ## 1. Name / info lines / Imaging: … / Procedures: … / Consults: … / Plan: / -task
  function problemsToEMR(list, startAt) {
    return list.map(function (pr, i) {
      var out = ['## ' + ((startAt || 0) + i + 1) + '. ' + pr.name];
      pr.items.forEach(function (it) { if (it.type === 'plain') out.push(it.text); });
      INFO_ORDER.slice(1).forEach(function (type) {
        var xs = pr.items.filter(function (it) { return it.type === type; }).map(function (it) { return it.text; });
        if (xs.length) out.push(EMR_LABEL[type] + ': ' + xs.join(', '));
      });
      var plan = pr.items.filter(function (it) { return it.type === 'pending'; });
      if (plan.length) {
        out.push('Plan:');
        plan.forEach(function (it) { out.push('    -' + it.text); });
      }
      return out.join('\n');
    }).join('\n\n');
  }

  // Editable text: EMR format plus done tasks (-✓) so nothing is lost
  function problemsToRaw(list) {
    return list.map(function (pr, i) {
      var out = ['## ' + (i + 1) + '. ' + pr.name];
      pr.items.forEach(function (it) { if (it.type === 'plain') out.push(it.text); });
      INFO_ORDER.slice(1).forEach(function (type) {
        pr.items.forEach(function (it) { if (it.type === type) out.push(EMR_LABEL[type] + ': ' + it.text); });
      });
      var plan = pr.items.filter(function (it) { return it.type === 'pending' || it.type === 'done'; });
      if (plan.length) {
        out.push('Plan:');
        plan.forEach(function (it) { out.push('    -' + (it.type === 'done' ? '✓ ' : '') + it.text); });
      }
      return out.join('\n');
    }).join('\n\n');
  }

  function sameText(a, b) { return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase(); }

  // Everything that counts toward "complete"
  function checklistModel(p) {
    var td = parseTodo(p['To do']);
    var probs = getProblems(p);
    var probTasks = [];
    probs.forEach(function (pr, pi) {
      pr.items.forEach(function (it, ii) {
        if (it.type === 'pending' || it.type === 'done') probTasks.push({ pi: pi, ii: ii, prob: pr.name, text: it.text, done: it.type === 'done' });
      });
    });
    // To-do tasks that mirror a problem task are shown once (under the problem)
    var todoTasks = [];
    td.items.forEach(function (it, i) {
      if (it.type !== 'task') return;
      var dup = probTasks.some(function (pt) { return sameText(pt.text, it.text); });
      if (!dup) todoTasks.push({ i: i, text: it.text, done: it.done });
    });
    var core = (isConsult(p) ? CHECK_CORE.consult : CHECK_CORE.patient).map(function (c) {
      return { s: c.s, t: c.t, done: !!(p.mlCheck && p.mlCheck[c.t]) };
    });
    var counted = todoTasks.concat(probTasks);
    if (S.prefs.countChecklist) counted = counted.concat(core);
    var total = counted.length;
    var done = counted.filter(function (x) { return x.done; }).length;
    return {
      todo: td, notes: td.items.filter(function (x) { return x.type === 'plain'; }), todoTasks: todoTasks, probTasks: probTasks,
      core: core, total: total, done: done, complete: total > 0 && done === total
    };
  }

  // ───────────────────────── Observations ─────────────────────────
  function obsOf(p) { return Array.isArray(p.mlObs) ? p.mlObs : []; }
  function latestOf(obs, k, maxT, windowMs) {
    for (var i = obs.length - 1; i >= 0; i--) {
      var o = obs[i];
      if (o.k !== k) continue;
      if (maxT != null && o.t > maxT) continue;
      if (windowMs != null && maxT != null && maxT - o.t > windowMs) return null;
      return o;
    }
    return null;
  }
  function flagOf(o) {
    if (!o || typeof o.v !== 'number') return '';
    var j = P.judge(o.k, o.v);
    if (j === 'CH' || j === 'CL') return j;
    if (o.f === 'C') return j === 'L' ? 'CL' : 'CH';
    if (o.f === 'H' || o.f === 'L') return o.f;
    if (j) return j;
    return o.f === 'A' ? 'A' : '';
  }
  function vSpan(label, o, extra) {
    if (!o) return '';
    var f = flagOf(o);
    var arrow = f === 'H' || f === 'CH' ? '↑' : f === 'L' || f === 'CL' ? '↓' : '';
    return '<span class="v ' + f + (extra || '') + '"><i>' + esc(label) + '</i>' + fmtNum(o.k, o.v) + arrow + '</span>';
  }

  function vitalsSummary(p) {
    var obs = obsOf(p).filter(function (o) { var g = (P.BY_KEY[o.k] || {}).g; return g === 'vital' || o.k === 'o2dev' || o.k === 'vent'; });
    if (!obs.length) return null;
    var tMax = 0;
    obs.forEach(function (o) { if (o.k !== 'wt' && o.k !== 'o2dev' && o.k !== 'gluPOC' && o.t > tMax) tMax = o.t; });
    if (!tMax) tMax = obs[obs.length - 1].t;
    var W12 = 12 * 36e5, W24 = 24 * 36e5;
    var get = function (k) { return latestOf(obs, k, tMax, W12); };
    var parts = [];
    var t = get('temp');
    var tmax = null;
    obs.forEach(function (o) { if (o.k === 'temp' && tMax - o.t <= W24 && (!tmax || o.v > tmax.v)) tmax = o; });
    if (t) parts.push(vSpan('T', t) + (tmax && tmax.v > t.v + 0.2 ? vSpan('max', tmax) : ''));
    var hr = get('hr'); if (hr) parts.push(vSpan('HR', hr));
    var sbp = get('sbp'), dbp = get('dbp'), map = get('map');
    if (sbp) {
      var f = flagOf(sbp) || flagOf(map || {});
      parts.push('<span class="v ' + f + '"><i>BP</i>' + fmtNum('sbp', sbp.v) + (dbp ? '/' + fmtNum('dbp', dbp.v) : '') + (map ? ' <i>(' + fmtNum('map', map.v) + ')</i>' : '') + '</span>');
    } else if (map) parts.push(vSpan('MAP', map));
    var rr = get('rr'); if (rr) parts.push(vSpan('RR', rr));
    var sp = get('spo2');
    var dev = latestOf(obs, 'o2dev', tMax, W24), flow = get('o2flow'), fio2 = get('fio2'), vent = latestOf(obs, 'vent', tMax, W24);
    var o2 = '';
    if (vent) o2 = 'Vent ' + esc(vent.v) + (fio2 ? ' ' + fio2.v + '%' : '');
    else if (dev) o2 = esc(shortO2(dev.v)) + (flow && !/room air|^ra$/i.test(dev.v) ? ' ' + flow.v + 'L' : '');
    else if (flow) o2 = flow.v + 'L';
    if (sp) parts.push(vSpan('SpO2', sp) + (o2 ? '<span class="v"><i>on</i>' + o2 + '</span>' : ''));
    else if (o2) parts.push('<span class="v"><i>O2</i>' + o2 + '</span>');
    var g = latestOf(obs, 'gluPOC', null); if (g && tMax - g.t < W24) parts.push(vSpan('FS', g));
    return { t: tMax, html: parts.join('') };
  }
  function shortO2(s) {
    var l = String(s).toLowerCase();
    if (/room air/.test(l)) return 'RA';
    if (/high[- ]?flow/.test(l)) return 'HFNC';
    if (/non-?invasive|bipap|cpap/.test(l)) return 'NIV';
    if (/nasal cannula/.test(l)) return 'NC';
    if (/non-?rebreather/.test(l)) return 'NRB';
    if (/mask/.test(l)) return 'Mask';
    if (/ventilat/.test(l)) return 'Vent';
    return s.slice(0, 14);
  }

  var LAB_LINE = [
    ['wbc', 'hgb', 'plt'], ['na', 'k', 'cl', 'co2', 'bun', 'cr', 'glu'], ['ica', 'ca', 'mg', 'phos'],
    ['ast', 'alt', 'alkp', 'tbili', 'lipase'], ['inr', 'ptt', 'fib'], ['ph', 'pco2', 'lact', 'trop', 'procal', 'bnp']
  ];
  function labsSummary(p) {
    var obs = obsOf(p).filter(function (o) { var g = (P.BY_KEY[o.k] || {}).g; return g && g !== 'vital'; });
    if (!obs.length) return null;
    var tMax = obs[obs.length - 1].t;
    var groups = [];
    LAB_LINE.forEach(function (keys) {
      var bits = [];
      keys.forEach(function (k) {
        if (k === 'ca' && latestOf(obs, 'ica', tMax, 36 * 36e5)) return; // prefer iCa
        var o = latestOf(obs, k, tMax, 36 * 36e5);
        if (!o) return;
        var old = tMax - o.t > 12 * 36e5 ? ' old' : '';
        bits.push(vSpan((P.BY_KEY[k] || {}).s || k, o, old));
      });
      if (bits.length) groups.push(bits.join(''));
    });
    return { t: tMax, html: groups.join('<span class="muted">· </span>') };
  }

  function ioWindow(p) {
    var io = p.mlIO || {};
    var entries = io.entries || [];
    if (!entries.length) return null;
    var end = entries[entries.length - 1].t;
    var endH = new Date(end); endH.setMinutes(59, 59, 999);
    var tEnd = endH.getTime(), tStart = tEnd - 24 * 36e5;
    var cur = entries.filter(function (e) { return e.t > tStart && e.t <= tEnd; });
    var prev = entries.filter(function (e) { return e.t > tStart - 24 * 36e5 && e.t <= tStart; });
    return { start: tStart, end: tEnd, cur: cur, prev: prev, all: entries };
  }
  function ioSummary(p) {
    var w = ioWindow(p);
    var io = p.mlIO || {};
    if (!w) {
      var s = (io.summaries || [])[0];
      if (!s) return null;
      return { t: io.at, html: '<span class="v"><i>In</i>' + fmtML(s.inn) + '</span><span class="v"><i>Out</i>' + fmtML(s.out) + '</span><span class="v"><i>Net</i>' + signed(s.inn - s.out) + '</span><span class="muted">(' + esc(s.label) + ')</span>' };
    }
    var inn = 0, out = 0, uop = 0, drains = {};
    w.cur.forEach(function (e) {
      if (e.d === 'in') inn += e.ml; else out += e.ml;
      if (e.c === 'Urine') uop += e.ml;
      if (e.d === 'out' && e.c !== 'Urine') drains[e.n] = (drains[e.n] || 0) + e.ml;
    });
    var dr = Object.keys(drains).map(function (k) { return '<span class="v"><i>' + esc(k) + '</i>' + fmtML(drains[k]) + '</span>'; }).join('');
    return {
      t: w.end, range: fmtDT(w.start + 1000) + ' → ' + fmtDT(w.end + 1000),
      html: '<span class="v"><i>In</i>' + fmtML(inn) + '</span><span class="v"><i>Out</i>' + fmtML(out) + '</span>' +
        (uop ? '<span class="v"><i>UOP</i>' + fmtML(uop) + '</span>' : '') + dr +
        '<span class="v"><i>Net</i><b>' + signed(inn - out) + '</b></span>'
    };
  }

  // ───────────────────────── Import / merge ─────────────────────────
  function mergeImport(p, text, parsed) {
    var now = Date.now();
    var obs = obsOf(p).concat(parsed.obs.map(function (o) { return { k: o.k, v: o.v, t: o.t, f: o.f || '' }; }));
    var map = {};
    obs.forEach(function (o) { map[o.k + '|' + Math.round(o.t / 60000)] = o; });
    obs = Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return a.t - b.t; });
    var newest = obs.length ? obs[obs.length - 1].t : now;
    obs = obs.filter(function (o) { return newest - o.t < 21 * 864e5; }); // keep 3 weeks
    p.mlObs = obs;

    var io = p.mlIO || { entries: [], summaries: [] };
    var ent = (io.entries || []).concat(parsed.io.entries);
    var seen = {};
    ent = ent.filter(function (e) { var k = e.d + e.r + e.t + e.ml; if (seen[k]) return false; seen[k] = 1; return true; })
      .sort(function (a, b) { return a.t - b.t; });
    var newestIO = ent.length ? ent[ent.length - 1].t : now;
    ent = ent.filter(function (e) { return newestIO - e.t < 7 * 864e5; });
    p.mlIO = { entries: ent, summaries: parsed.io.summaries.length ? parsed.io.summaries : (io.summaries || []), at: now };

    if (parsed.meds.inpatient.length || parsed.meds.home.length) {
      var prevMeds = p.mlMeds || {};
      p.mlMeds = {
        inpatient: parsed.meds.inpatient.length ? parsed.meds.inpatient : (prevMeds.inpatient || []),
        home: parsed.meds.home.length ? parsed.meds.home : (prevMeds.home || []),
        at: now
      };
    }
    var h = parsed.header;
    if (h.name && !p.Name) p.Name = h.name;
    if (h.mrn && !p.MRN) p.MRN = h.mrn;
    if (h.room && !p.RM) p.RM = h.room;
    if (h.diet) p.mlDiet = h.diet;
    if (h.allergies) p.mlAllergies = h.allergies;
    if (h.age) p.mlAge = h.age;
    p.ImportedData = text; // classic app reads this
    p.mlImportAt = now;
    p.mlSource = parsed.source;
    save();
  }

  function lastName(n) { return String(n || '').split(',')[0].toLowerCase().replace(/[^a-z]/g, ''); }
  function namesMatch(a, b) {
    var la = lastName(a), lb = lastName(b);
    if (!la || !lb) return true;
    var m = Math.min(la.length, lb.length, 5);
    return la.slice(0, m) === lb.slice(0, m) || la.indexOf(lb) >= 0 || lb.indexOf(la) >= 0;
  }
  function findPatientFor(header) {
    if (header.mrn) {
      var byMrn = S.patients.filter(function (p) { return p.MRN && String(p.MRN).replace(/\D/g, '') === String(header.mrn).replace(/\D/g, ''); })[0];
      if (byMrn) return byMrn;
    }
    if (header.name) {
      var ln = lastName(header.name);
      var first = (header.name.split(',')[1] || '').trim().toLowerCase().slice(0, 3);
      var hits = S.patients.filter(function (p) { return lastName(p.Name) === ln; });
      if (hits.length > 1 && first) hits = hits.filter(function (p) { return (String(p.Name).split(',')[1] || '').trim().toLowerCase().indexOf(first) === 0; });
      if (hits.length) return hits[0];
    }
    return null;
  }

  // ───────────────────────── Sorting / filtering ─────────────────────────
  function roomKey(r) { return String(r || '').replace(/(\d+)/g, function (n) { return ('00000' + n).slice(-5); }).toLowerCase(); }
  function sortedPatients() {
    var list = S.patients.slice();
    list.sort(function (a, b) {
      if (S.prefs.sort === 'room') return roomKey(a.RM).localeCompare(roomKey(b.RM));
      var pa = prioRank(a), pb = prioRank(b);
      if (pa !== pb) return pa - pb;
      return roomKey(a.RM).localeCompare(roomKey(b.RM));
    });
    return list;
  }
  function byId(id) { return S.patients.filter(function (p) { return p.mlId === id; })[0]; }

  // ───────────────────────── Router ─────────────────────────
  function go(hash) { if (location.hash !== hash) location.hash = hash; else render(); }
  function parseRoute() {
    var h = location.hash.replace(/^#\/?/, '');
    var parts = h.split('/');
    if (parts[0] === 'p' && parts[1] && byId(parts[1])) return { name: 'patient', id: parts[1], tab: parts[2] || 'overview' };
    return { name: 'list' };
  }
  window.addEventListener('hashchange', function () { closeSheet(true); render(); window.scrollTo(0, 0); });

  // ───────────────────────── Rendering ─────────────────────────
  function render() {
    S.route = parseRoute();
    document.documentElement.setAttribute('data-theme', S.prefs.theme || 'dark');
    if (S.route.name === 'patient') renderPatient(); else renderList();
  }

  function ring(done, total) {
    var r = 14, c = 2 * Math.PI * r, frac = total ? done / total : 0;
    return '<svg class="ring' + (total && done === total ? ' full' : '') + '" viewBox="0 0 34 34"><circle class="bg" cx="17" cy="17" r="' + r + '" fill="none" stroke-width="3.5"/>' +
      '<circle class="fg" cx="17" cy="17" r="' + r + '" fill="none" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + (c * (1 - frac)).toFixed(1) + '" transform="rotate(-90 17 17)"/>' +
      '<text x="17" y="20.5" text-anchor="middle">' + (total && done === total ? '✓' : done + '/' + total) + '</text></svg>';
  }

  // Pending tasks for the list view (to-dos + problem plan items), each addressable for one-tap check-off
  function listTasks(p, m) {
    var out = [];
    m.todoTasks.forEach(function (t) { out.push({ key: 'todo:' + t.i, text: t.text, done: t.done }); });
    m.probTasks.forEach(function (t) { out.push({ key: 'prob:' + t.pi + ':' + t.ii, text: t.text, done: t.done, prob: t.prob }); });
    return out;
  }

  function renderList() {
    var app = $('#app');
    var listName = (S.lists.filter(function (l) { return l.id === S.listId; })[0] || {}).name || 'My List';
    var all = sortedPatients();
    var models = {};
    all.forEach(function (p) { models[p.mlId] = checklistModel(p); });
    var q = S.q.trim().toLowerCase();
    var matches = all.filter(function (p) {
      if (!q) return true;
      return [p.Name, p.RM, p.MRN, oneLiner(p), p.ICS, p['To do']].join(' ').toLowerCase().indexOf(q) !== -1;
    });
    var open = matches.filter(function (p) { return !models[p.mlId].complete; });
    var done = matches.filter(function (p) { return models[p.mlId].complete; });
    var shown = S.filter === 'done' ? done : S.filter === 'all' ? open.concat(done) : open;
    var nDone = all.filter(function (p) { return models[p.mlId].complete; }).length;
    var tasksLeft = 0;
    all.forEach(function (p) { var m = models[p.mlId]; tasksLeft += m.todoTasks.concat(m.probTasks).filter(function (t) { return !t.done; }).length; });

    var html = '<header class="topbar">' +
      '<button class="icon-btn" data-act="lists" aria-label="Lists">' + ICON('list') + '</button>' +
      '<div class="title" data-act="lists"><b>' + esc(listName) + ' ▾</b><small>' + (all.length - nDone) + ' open · ' + nDone + ' done · ' + tasksLeft + ' tasks left</small></div>' +
      '<button class="icon-btn" data-act="import-any" aria-label="Paste from EMR">' + ICON('paste') + '</button>' +
      '<button class="icon-btn" data-act="menu" aria-label="Menu">' + ICON('more') + '</button>' +
      '</header>';
    html += '<main class="no-tabs list-main">';
    html += '<div class="searchrow"><label class="search">' + ICON('search') + '<input id="q" type="search" placeholder="Search name, room, MRN, problem" value="' + esc(S.q) + '" autocomplete="off"></label></div>';
    html += '<div class="chips">' +
      chip('filter', 'open', '⏳ Open', open.length) + chip('filter', 'done', '✅ Done', done.length) + chip('filter', 'all', 'All', matches.length) +
      '<span class="chip-sep"></span>' + chip('sort', 'priority', '🚦 Priority') + chip('sort', 'room', '🛏️ Room') +
      '<button class="chip' + (S.prefs.expandTasks ? ' on' : '') + '" data-chip="expand" data-val="1">☑️ All tasks</button>' +
      '</div>';
    if (!all.length) {
      html += '<div class="empty"><b>No patients yet</b>Tap <b style="display:inline">Add</b> to create one, or paste a Cerner / Epic export with the clipboard button.</div>';
    } else if (!shown.length) {
      html += '<div class="empty"><b>' + (S.filter === 'open' ? 'Everyone is done 🎉' : 'Nothing here') + '</b>' + (q ? 'No match for “' + esc(S.q) + '”' : '') + '</div>';
    }
    var lastGroup = null;
    shown.forEach(function (p) {
      var m = models[p.mlId];
      var pr = prio(p);
      var g = m.complete && S.filter === 'all' ? 'done' : S.prefs.sort === 'priority' ? 'p:' + pr.k : null;
      if (g && g !== lastGroup) {
        var count = shown.filter(function (x) { return (models[x.mlId].complete && S.filter === 'all') ? g === 'done' : g === 'p:' + prio(x).k; }).length;
        html += g === 'done' ? '<div class="group-label">✅ Completed <span class="n">' + count + '</span></div>'
          : '<div class="group-label"><span class="pdot" style="background:' + pr.color + '"></span>' + esc(pr.k ? pr.name : 'No priority') + ' <span class="n">' + count + '</span></div>';
        lastGroup = g;
      }
      html += patientCard(p, m, pr);
    });
    html += '</main>';
    html += '<button class="fab" data-act="add">' + ICON('plus') + 'Add</button>';
    app.innerHTML = html;
    var qi = $('#q');
    qi.addEventListener('input', function () {
      S.q = qi.value;
      var pos = qi.selectionStart;
      renderList();
      var n = $('#q'); n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) {}
    });
  }

  function patientCard(p, m, pr) {
    var tasks = listTasks(p, m);
    var pending = tasks.filter(function (t) { return !t.done; });
    var limit = S.prefs.expandTasks ? 99 : 3;
    var coreDone = m.core.filter(function (c) { return c.done; }).length;
    var h = '<div class="pt' + (m.complete ? ' done' : '') + '" data-open="' + p.mlId + '">' +
      '<span class="stripe" style="background:' + pr.color + '"></span>' +
      '<div class="idcol"><span class="rm">' + esc(p.RM || '—') + '</span>' +
      (p.MRN ? '<button class="mrn" data-copy="' + esc(p.MRN) + '" aria-label="Copy MRN">' + esc(p.MRN) + '</button>' : '') + '</div>' +
      '<div class="body">' +
      '<div class="l1"><span class="nm">' + esc(p.Name || 'Unnamed') + '</span>' + (isConsult(p) ? '<span class="pill acc">C</span>' : '') +
      '<span class="cnt' + (m.complete ? ' ok' : '') + '">' + (m.complete ? '✅ done' : (pending.length ? pending.length + ' left' : '')) + '</span>' +
      '<button class="pbtn" data-pprio="' + p.mlId + '" aria-label="Priority: ' + esc(pr.name) + '"><span class="pdot" style="background:' + pr.color + '"></span></button></div>' +
      '<div class="l2">' + (esc(oneLiner(p)) || '<span class="muted">No summary</span>') + '</div>';
    pending.slice(0, limit).forEach(function (t) {
      h += '<div class="lt" data-ltask="' + p.mlId + '|' + t.key + '">' + CHECK_SVG + '<span>' + esc(t.text) + '</span></div>';
    });
    var more = pending.length - limit;
    var foot = [];
    if (more > 0) foot.push('+' + more + ' more');
    if (S.prefs.countChecklist && coreDone < m.core.length) foot.push('📋 ' + coreDone + '/' + m.core.length);
    if (foot.length) h += '<div class="l3">' + foot.join(' · ') + '</div>';
    h += '</div></div>';
    return h;
  }
  function chip(group, val, label, n) {
    var on = group === 'filter' ? S.filter === val : S.prefs.sort === val;
    return '<button class="chip' + (on ? ' on' : '') + '" data-chip="' + group + '" data-val="' + val + '">' + esc(label) + (n != null ? ' <span class="n">' + n + '</span>' : '') + '</button>';
  }

  // ── Patient screen ──
  function renderPatient() {
    var p = byId(S.route.id);
    if (!p) { go('#/'); return; }
    var tab = S.route.tab;
    var order = sortedPatients();
    var idx = order.indexOf(p);
    var m = checklistModel(p);
    var pr = prio(p);
    var sub = [p.RM ? 'Rm ' + p.RM : '', p.mlAge ? p.mlAge + 'y' : '', isConsult(p) ? 'Consult' : '', p.mlImportAt ? 'data ' + ago(p.mlImportAt) : '', p.MRN ? 'MRN ' + p.MRN : ''].filter(Boolean).join(' · ');
    var html = '<header class="topbar">' +
      '<button class="icon-btn" data-act="back" aria-label="Back">' + ICON('back') + '</button>' +
      '<button class="icon-btn sm" data-act="prio" aria-label="Priority: ' + esc(pr.name) + '"><span class="pdot" style="background:' + pr.color + '"></span></button>' +
      '<div class="title" data-act="edit-pt"><b>' + esc(p.Name || 'Unnamed') + '</b><small>' + esc(sub || 'Tap to edit details') + '</small></div>' +
      '<button class="icon-btn" data-act="import" aria-label="Paste EMR data">' + ICON('paste') + '</button>' +
      '<button class="icon-btn sm" data-act="nav" data-dir="-1" ' + (idx <= 0 ? 'disabled style="opacity:.3"' : '') + ' aria-label="Previous patient">' + ICON('back') + '</button>' +
      '<button class="icon-btn sm" data-act="nav" data-dir="1" ' + (idx >= order.length - 1 ? 'disabled style="opacity:.3"' : '') + ' aria-label="Next patient">' + ICON('fwd') + '</button>' +
      '</header><main id="pmain">';
    if (tab === 'data') html += viewData(p);
    else if (tab === 'problems') html += viewProblems(p);
    else if (tab === 'meds') html += viewMeds(p);
    else html += viewOverview(p, m);
    html += '</main>';
    var pend = m.total - m.done;
    html += '<nav class="tabbar"><div class="tabbar-inner">' +
      tabBtn('overview', 'Overview', 'home', tab, pend && !m.complete ? pend : 0) + tabBtn('data', 'Vitals/Labs', 'chart', tab) +
      tabBtn('problems', 'Problems', 'list', tab) + tabBtn('meds', 'Meds', 'pill', tab) + '</div></nav>';
    $('#app').innerHTML = html;
    afterRender(p);
  }
  function tabBtn(k, label, icon, cur, badge) {
    return '<button class="' + (cur === k ? 'on' : '') + '" data-tab="' + k + '">' + ICON(icon) + '<span>' + label + '</span>' + (badge ? '<span class="badge">' + badge + '</span>' : '') + '</button>';
  }

  // ── Overview ──
  function viewOverview(p, m) {
    var h = '';
    var pct = m.total ? Math.round(m.done / m.total * 100) : 0;
    h += '<div class="card">';
    h += '<div class="idstrip"><span class="idroom">🛏️ <b>' + esc(p.RM || '—') + '</b></span>' +
      (p.MRN ? '<button class="idmrn" data-copy="' + esc(p.MRN) + '">MRN <b>' + esc(p.MRN) + '</b> <span class="muted">⧉</span></button>' : '<button class="idmrn muted" data-act="edit-pt">+ MRN</button>') +
      '<span class="idmeta">' + esc([p.mlAge ? p.mlAge + 'y' : '', isConsult(p) ? 'Consult' : '', p.Att ? 'Att ' + p.Att : ''].filter(Boolean).join(' · ')) + '</span></div>';
    h += '<div class="statusbar' + (m.complete ? ' complete' : '') + '"><span class="lbl">' + (m.complete ? '✅ Complete' : m.total ? m.done + '/' + m.total + ' done' : 'No checklist items') + '</span>' +
      '<div class="progress' + (m.complete ? ' full' : '') + '"><i style="width:' + pct + '%"></i></div></div>';
    var ol = oneLiner(p);
    h += '<div class="oneliner' + (ol ? '' : ' empty-ol') + '" data-act="edit-summary">' + (ol ? esc(ol) : 'Tap to add a one-liner (first line of the clinical summary)') + '</div>';
    h += '</div>';

    // Data lines
    var vs = vitalsSummary(p), ls = labsSummary(p), io = ioSummary(p);
    h += '<div class="card" data-goto="data">';
    h += dataLine('❤️', vs ? vs.html : '', vs && vs.t);
    h += dataLine('🧪', ls ? ls.html : '', ls && ls.t);
    h += dataLine('💧', io ? io.html : '', io && io.t, io && io.range);
    if (p.mlDiet) h += dataLine('🍽️', esc(p.mlDiet));
    if (!vs && !ls && !io) h += '<div class="dline"><span class="val muted">No data yet — tap <b>paste</b> ' + '(top right) to import from Cerner or Epic.</span></div>';
    h += '</div>';

    // Problems (abbreviated)
    var probs = getProblems(p);
    h += '<div class="card"><div class="card-h"><h3>📋 Problems</h3><button class="sec-link" data-tab="problems">' + (probs.length ? 'Edit' : '+ Add') + '</button></div>';
    if (probs.length) {
      probs.forEach(function (pr, i) {
        var open = pr.items.filter(function (it) { return it.type === 'pending'; }).length;
        var plan = pr.items.filter(function (it) { return it.type !== 'done' && it.type !== 'pending'; }).slice(0, 3).map(function (it) { return (it.type !== 'plain' ? TYPE_BY_K[it.type].e + ' ' : '') + it.text; }).join(' · ');
        h += '<div class="prob-mini" data-prob="' + i + '"><span class="sdot st-' + esc(pr.status) + '"></span><span class="no">' + (i + 1) + '.</span>' +
          '<span class="nm">' + esc(pr.name) + '</span><span class="sub">' + (open ? '<b style="color:var(--accent)">☑️' + open + '</b> ' : '') + esc(plan) + '</span></div>';
      });
    } else if (parseProblems(p.ICS).legacy) {
      h += '<div class="note-line">' + esc(p.ICS.split('\n').slice(0, 4).join('\n')) + '</div>';
    } else h += '<div class="note-line muted" style="padding-bottom:10px">No problems yet.</div>';
    h += '</div>';

    // Plan / to-do checklist
    h += '<div class="card"><div class="card-h"><h3>☑️ Plan / To do</h3><span class="when">' + (m.todoTasks.length + m.probTasks.length) + ' tasks</span></div>';
    if (m.notes.length) h += m.notes.map(function (n) { return '<div class="note-line">' + esc(n.text) + '</div>'; }).join('');
    if (m.todoTasks.length) {
      h += '<div class="chk-group">' + m.todoTasks.map(function (t) {
        return '<div class="chk' + (t.done ? ' on' : '') + '" data-todo="' + t.i + '">' + CHECK_SVG + '<span class="txt">' + esc(t.text) + '</span><button class="x" data-todo-del="' + t.i + '" aria-label="Delete">×</button></div>';
      }).join('') + '</div>';
    }
    if (m.probTasks.length) {
      var byProb = {};
      m.probTasks.forEach(function (t) { (byProb[t.pi] = byProb[t.pi] || []).push(t); });
      Object.keys(byProb).forEach(function (pi) {
        var list = byProb[pi];
        h += '<div class="chk-group"><div class="chk-ghead">#' + (+pi + 1) + ' ' + esc(list[0].prob) + '</div>' + list.map(function (t) {
          return '<div class="chk' + (t.done ? ' on' : '') + '" data-ptask="' + t.pi + ':' + t.ii + '">' + CHECK_SVG + '<span class="txt">' + esc(t.text) + '</span></div>';
        }).join('') + '</div>';
      });
    }
    h += '<form class="adder" data-form="todo"><input name="t" placeholder="Add a task…" enterkeyhint="done" autocomplete="off"><button class="btn primary" type="submit">Add</button></form>';
    h += '</div>';

    // Rounding checklist
    var coreDone = m.core.filter(function (c) { return c.done; }).length;
    h += '<details class="card fold"' + (coreDone < m.core.length ? ' open' : '') + '><summary class="card-h"><h3><span class="chev">▸</span> ✅ Rounding checklist</h3><span class="when">' + coreDone + '/' + m.core.length + (S.prefs.countChecklist ? '' : ' · not counted') + '</span></summary>';
    var lastS = null;
    h += '<div class="chk-group">';
    m.core.forEach(function (c) {
      if (c.s !== lastS) { h += '<div class="chk-ghead">' + esc(c.s) + '</div>'; lastS = c.s; }
      h += '<div class="chk' + (c.done ? ' on' : '') + '" data-core="' + esc(c.t) + '">' + CHECK_SVG + '<span class="txt">' + esc(c.t) + '</span></div>';
    });
    h += '</div></details>';

    // Optional order-set reference (not counted)
    var optDone = CHECK_OPTIONAL.filter(function (c) { return p.mlCheck && p.mlCheck[c.t]; }).length;
    h += '<details class="card fold"><summary class="card-h"><h3><span class="chev">▸</span> 📑 Order set reference</h3><span class="when">' + optDone + '/' + CHECK_OPTIONAL.length + ' · optional</span></summary><div class="chk-group">';
    lastS = null;
    CHECK_OPTIONAL.forEach(function (c) {
      if (c.s !== lastS) { h += '<div class="chk-ghead">' + esc(c.s) + '</div>'; lastS = c.s; }
      var on = p.mlCheck && p.mlCheck[c.t];
      h += '<div class="chk' + (on ? ' on' : '') + '" data-core="' + esc(c.t) + '">' + CHECK_SVG + '<span class="txt">' + esc(c.t) + '</span></div>';
    });
    h += '</div></details>';
    return h;
  }
  function dataLine(tag, html, t, range) {
    if (!html) return '';
    var stale = t && Date.now() - t > 30 * 36e5;
    return '<div class="dline"><span class="tag">' + tag + '</span><span class="val">' +
      (t ? '<span class="ts' + (stale ? ' stale' : '') + '">' + esc(range || fmtDT(t)) + '</span>' : '') + html + '</span></div>';
  }

  // ── Data (vitals / labs / I/O) ──
  function viewData(p) {
    var obs = obsOf(p);
    var f = S.prefs.dataFilter || 'all';
    var h = '<div class="chips">' +
      ['all', 'labs', 'vitals', 'io'].map(function (k) {
        return '<button class="chip' + (f === k ? ' on' : '') + '" data-chip="data" data-val="' + k + '">' + { all: 'All', labs: 'Labs', vitals: 'Vitals', io: 'I/O' }[k] + '</button>';
      }).join('') + '</div>';
    if (f !== 'io') h += vlTable(obs, f);
    if (f === 'all' || f === 'io') h += ioTable(p);
    if (!obs.length && !(p.mlIO && (p.mlIO.entries || []).length)) {
      h += '<div class="empty"><b>No imported data</b>Tap the clipboard (top right) and paste a Cerner or Epic export.</div>';
    }
    return h;
  }

  function vlTable(obs, f) {
    var rows = [];
    P.GROUPS.forEach(function (g) {
      if (f === 'labs' && g.g === 'vital') return;
      if (f === 'vitals' && g.g !== 'vital') return;
      var keys = P.PARAMS.filter(function (pp) { return pp.g === g.g && obs.some(function (o) { return o.k === pp.k; }); }).map(function (pp) { return pp.k; });
      if (g.g === 'vital') {
        if (obs.some(function (o) { return o.k === 'o2dev' || o.k === 'vent'; })) keys.push('o2dev');
        // merge SBP/DBP into one BP row
        if (keys.indexOf('sbp') >= 0) { keys = keys.filter(function (k) { return k !== 'dbp'; }); }
      }
      if (keys.length) rows.push({ grp: g.name, keys: keys });
    });
    if (!rows.length) return '';
    var keySet = {};
    rows.forEach(function (r) { r.keys.forEach(function (k) { keySet[k] = 1; if (k === 'sbp') keySet.dbp = 1; if (k === 'o2dev') keySet.vent = 1; }); });
    var rel = obs.filter(function (o) { return keySet[o.k]; });
    // Columns: cluster timestamps within 20 min, newest first
    var times = rel.map(function (o) { return o.t; }).sort(function (a, b) { return b - a; });
    var cols = [];
    times.forEach(function (t) { if (!cols.length || cols[cols.length - 1] - t > 20 * 60000) cols.push(t); });
    cols = cols.slice(0, 60);
    function colOf(t) { for (var i = 0; i < cols.length; i++) if (cols[i] - t <= 20 * 60000 && cols[i] >= t) return i; return -1; }
    var grid = {};
    rel.forEach(function (o) {
      var c = colOf(o.t);
      if (c < 0) return;
      var k = o.k === 'vent' ? 'o2dev' : o.k;
      grid[k + '|' + c] = o;
    });
    var h = '<div class="card"><div class="card-h"><h3>' + (f === 'vitals' ? 'Vitals' : f === 'labs' ? 'Labs' : 'Vitals & labs') + '</h3><span class="when">' + cols.length + ' times · newest left</span></div>';
    h += '<div class="tscroll"><table class="grid"><thead><tr><th class="lab"></th>';
    var lastDay = '';
    cols.forEach(function (t, i) {
      var d = fmtD(t);
      h += '<th class="' + (i === 0 ? 'first' : '') + '"><span class="th-d">' + (d !== lastDay ? d : '&nbsp;') + '</span><span class="th-t">' + fmtT(t) + '</span></th>';
      lastDay = d;
    });
    h += '</tr></thead><tbody>';
    rows.forEach(function (r) {
      h += '<tr class="grp"><td class="lab">' + esc(r.grp) + '</td><td colspan="' + cols.length + '"></td></tr>';
      r.keys.forEach(function (k) {
        var label = k === 'sbp' ? 'BP' : k === 'o2dev' ? 'O2' : (P.BY_KEY[k] || {}).s || k;
        h += '<tr data-trend="' + k + '"><td class="lab">' + esc(label) + '</td>';
        cols.forEach(function (t, i) {
          var o = grid[k + '|' + i];
          if (!o) { h += '<td class="c' + (i === 0 ? ' first' : '') + '"></td>'; return; }
          var fl = flagOf(o);
          var txt;
          if (k === 'sbp') { var d2 = grid['dbp|' + i]; txt = fmtNum('sbp', o.v) + (d2 ? '/' + fmtNum('dbp', d2.v) : ''); }
          else if (k === 'o2dev') txt = esc(o.k === 'vent' ? 'Vent' : shortO2(o.v));
          else txt = fmtNum(k, o.v);
          h += '<td class="c ' + fl + (i === 0 ? ' first' : '') + '">' + txt + '</td>';
        });
        h += '</tr>';
      });
    });
    h += '</tbody></table></div>';
    h += '<div class="legend"><span class="v H">high ↑</span><span class="v L">low ↓</span><span class="v CH">critical</span><span>Tap a row for the trend · swipe sideways for older</span></div></div>';
    return h;
  }

  function ioTable(p) {
    var io = p.mlIO || {};
    var w = ioWindow(p);
    var h = '';
    if (w) {
      // Hourly columns (only hours with entries), newest first
      var hours = {};
      w.cur.forEach(function (e) { var d = new Date(e.t); d.setMinutes(0, 0, 0); hours[d.getTime()] = 1; });
      var cols = Object.keys(hours).map(Number).sort(function (a, b) { return b - a; });
      var inRows = {}, outRows = {};
      function add(rowsObj, name, colKey, ml) { rowsObj[name] = rowsObj[name] || {}; rowsObj[name][colKey] = (rowsObj[name][colKey] || 0) + ml; }
      w.cur.forEach(function (e) {
        var d = new Date(e.t); d.setMinutes(0, 0, 0);
        var target = e.d === 'in' ? inRows : outRows;
        var name = e.d === 'in' ? e.c : (e.c === 'Drain' || e.c === 'Chest tube' ? e.n : e.c);
        add(target, name, d.getTime(), e.ml); add(target, name, 'tot', e.ml);
      });
      w.prev.forEach(function (e) {
        var target = e.d === 'in' ? inRows : outRows;
        var name = e.d === 'in' ? e.c : (e.c === 'Drain' || e.c === 'Chest tube' ? e.n : e.c);
        add(target, name, 'prev', e.ml);
      });
      var allCols = ['tot', 'prev'].concat(cols);
      function rowHTML(name, vals, cls) {
        var r = '<tr class="' + (cls || '') + '"><td class="lab">' + esc(name) + '</td>';
        allCols.forEach(function (c, i) {
          var v = vals[c];
          r += '<td class="c' + (i === 0 ? ' first' : '') + '">' + (v != null && v !== 0 ? (cls === 'tot net' ? signed(v) : Math.round(v)) : '') + '</td>';
        });
        return r + '</tr>';
      }
      function sumRows(rowsObj) {
        var s = {};
        Object.keys(rowsObj).forEach(function (n) { allCols.forEach(function (c) { if (rowsObj[n][c]) s[c] = (s[c] || 0) + rowsObj[n][c]; }); });
        return s;
      }
      var tin = sumRows(inRows), tout = sumRows(outRows), net = {};
      allCols.forEach(function (c) { if (tin[c] != null || tout[c] != null) net[c] = (tin[c] || 0) - (tout[c] || 0); });
      h += '<div class="card"><div class="card-h"><h3>Intake / output</h3><span class="when">24h ending ' + fmtDT(w.end + 1000) + '</span></div>';
      h += '<div class="tscroll"><table class="grid"><thead><tr><th class="lab">mL</th><th class="first">24h</th><th>Prev 24h</th>';
      var lastDay = '';
      cols.forEach(function (t) { var d = fmtD(t); h += '<th><span class="th-d">' + (d !== lastDay ? d : '&nbsp;') + '</span><span class="th-t">' + fmtT(t) + '</span></th>'; lastDay = d; });
      h += '</tr></thead><tbody>';
      h += '<tr class="grp"><td class="lab">Intake</td><td colspan="' + allCols.length + '"></td></tr>';
      Object.keys(inRows).forEach(function (n) { h += rowHTML(n, inRows[n]); });
      h += rowHTML('Total in', tin, 'tot');
      h += '<tr class="grp"><td class="lab">Output</td><td colspan="' + allCols.length + '"></td></tr>';
      Object.keys(outRows).forEach(function (n) { h += rowHTML(n, outRows[n]); });
      h += rowHTML('Total out', tout, 'tot');
      h += rowHTML('Net', net, 'tot net');
      h += '</tbody></table></div><div class="scroll-hint">Swipe sideways for hourly entries.</div></div>';
    }
    (io.summaries || []).forEach(function (s) {
      h += '<div class="card"><div class="card-h"><h3>I/O — ' + esc(s.label) + '</h3></div><div class="infobar"><b>In ' + fmtML(s.inn) + '</b>' +
        (s.inParts.length ? ' <span class="muted">(' + esc(s.inParts.join('; ')) + ')</span>' : '') + '<br><b>Out ' + fmtML(s.out) + '</b>' +
        (s.outParts.length ? ' <span class="muted">(' + esc(s.outParts.join('; ')) + ')</span>' : '') + '<br>Net <b>' + signed(s.inn - s.out) + '</b></div></div>';
    });
    return h;
  }

  // ── Problems ──
  function viewProblems(p) {
    var parsed = parseProblems(p.ICS);
    var list = parsed.list;
    var h = '';
    if (S.ui.rawProblems) {
      h += '<div class="card"><div class="card-h"><h3>✏️ Edit as text</h3></div><div class="card-b">' +
        '<textarea class="field" id="rawProb" style="min-height:52vh;font-family:var(--mono);font-size:13.5px" autocapitalize="sentences">' + esc(parsed.legacy ? p.ICS : problemsToRaw(list)) + '</textarea>' +
        '<div class="hint">Same format as Copy for EMR: <code>## 1. Name</code>, then lines like <code>Imaging: …</code>, <code>Procedures: …</code>, <code>Consults: …</code>, <code>Labs: …</code>, <code>Pending: …</code>, then <code>Plan:</code> with <code>-task</code> lines (<code>-✓ task</code> = done). Other lines are kept as info.</div>' +
        '<div style="display:flex;gap:8px;margin-top:10px"><button class="btn primary" data-act="raw-save" style="flex:1">Save</button><button class="btn" data-act="raw-convert">Convert free text</button><button class="btn" data-act="raw-cancel">Cancel</button></div></div></div>';
      return h;
    }
    h += '<div class="ptools">' +
      '<button class="btn sm" data-act="copy-emr">📋 Copy for EMR</button>' +
      '<button class="btn sm" data-act="view-emr">👁️ Preview</button>' +
      '<button class="btn sm" data-act="raw">✏️ Edit as text</button></div>';
    if (parsed.legacy) {
      h += '<div class="warnbox">This problem list is free text. <button class="btn sm" data-act="convert-legacy" style="margin-left:6px">Convert to structured</button></div>' +
        '<div class="card"><div class="card-b" style="padding-top:10px;white-space:pre-wrap">' + esc(parsed.legacy) + '</div></div>';
    }
    list.forEach(function (pr, i) { h += probCard(pr, i, list.length); });
    h += '<form class="addprob" data-form="prob"><div class="row">' +
      '<input class="field" name="name" list="commonProbs" placeholder="➕ New problem (e.g. SBO s/p ex lap)" autocomplete="off" enterkeyhint="go">' +
      '<button class="btn primary" type="submit">Add</button></div></form>';
    h += '<datalist id="commonProbs">' + COMMON_PROBLEMS.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>';
    return h;
  }

  function itemRow(i, ii, it) {
    var type = it.type;
    var isTask = type === 'pending' || type === 'done';
    var key = i + ':' + ii;
    var h = '<div class="item' + (type === 'done' ? ' done on' : '') + (isTask ? ' task' : '') + '" data-item="' + key + '">';
    h += isTask ? '<button class="ico" data-itoggle="' + key + '" aria-label="Toggle done">' + CHECK_SVG + '</button>'
      : '<span class="ico emo" title="' + esc(TYPE_BY_K[type].name) + '">' + TYPE_BY_K[type].e + '</span>';
    if (S.ui.editing === key) {
      h += '<input class="edit" data-iedit="' + key + '" value="' + esc(it.text) + '" enterkeyhint="done">' +
        '<select class="sel-pill" data-itype="' + key + '">' + ITEM_TYPES.map(function (t) { return '<option value="' + t.k + '"' + (t.k === type ? ' selected' : '') + '>' + t.e + ' ' + t.name + '</option>'; }).join('') + '</select>';
    } else {
      h += '<span class="itxt" data-istart="' + key + '">' + esc(it.text) + '</span>';
    }
    return h + '<button class="x" data-idel="' + key + '" aria-label="Delete">×</button></div>';
  }

  function probCard(pr, i, n) {
    var h = '<div class="prob' + (pr.status === 'resolved' ? ' st-resolved-card' : '') + '" id="prob-' + i + '">';
    h += '<div class="prob-h"><button class="sdot-btn" data-pcycle="' + i + '" aria-label="Status: ' + esc(pr.status) + '"><span class="sdot st-' + esc(pr.status) + '"></span></button>' +
      '<span class="no">' + (i + 1) + '.</span><div class="pname" data-rename="' + i + '">' + esc(pr.name) + '</div>' +
      '<button class="icon-btn sm" data-pmenu="' + i + '" aria-label="Problem options">' + ICON('more') + '</button></div>';
    var rows = [];
    INFO_ORDER.forEach(function (type) {
      pr.items.forEach(function (it, ii) { if (it.type === type) rows.push(itemRow(i, ii, it)); });
    });
    h += rows.join('');
    var plan = [], done = [];
    pr.items.forEach(function (it, ii) {
      if (it.type === 'pending') plan.push(itemRow(i, ii, it));
      if (it.type === 'done') done.push(itemRow(i, ii, it));
    });
    if (plan.length || done.length) h += '<div class="sub-h">Plan' + (plan.length ? ' <span class="muted">' + plan.length + ' left</span>' : '') + '</div>' + plan.join('') + done.join('');
    var ct = S.ui.composerType[i] || 'pending';
    h += '<form class="composer" data-form="item" data-pi="' + i + '"><div class="types">' +
      ITEM_TYPES.map(function (t) { return '<button type="button" class="' + (t.k === ct ? 'on' : '') + '" data-ctype="' + t.k + '" data-pi="' + i + '">' + t.e + ' ' + t.name + '</button>'; }).join('') +
      '</div><div class="row"><input name="t" placeholder="' + TYPE_BY_K[ct].e + ' Add ' + esc(TYPE_BY_K[ct].name.toLowerCase()) + '…" autocomplete="off" enterkeyhint="done" data-pi="' + i + '"><button class="btn primary" type="submit">Add</button></div></form>';
    h += '</div>';
    return h;
  }

  // Shortcut prefixes typed into the composer ("img: CT A/P", "c: GI", "f/u path")
  function detectType(text, fallback) {
    var t = text.trim();
    var rules = [
      [/^(img|imaging|ct|mri|xr|cxr|kub|us|u\/s|ultrasound|echo|tte|tee|ir)\b[:\s]/i, 'imaging', /^(img|imaging):\s*/i],
      [/^(lab|labs|study|studies|cx|culture)\s*:\s*/i, 'study', /^(lab|labs|study|studies)\s*:\s*/i],
      [/^(c|consult|cs)\s*:\s*/i, 'consult', /^(c|consult|cs)\s*:\s*/i],
      [/^(f\/u|fu|follow[- ]?up|pending)\s*:?\s+/i, 'followup', /^(f\/u|fu|follow[- ]?up|pending)\s*:?\s*/i],
      [/^(i|info|note)\s*:\s*/i, 'plain', /^(i|info|note)\s*:\s*/i],
      [/^(x|done|✓)\s*:?\s+/i, 'done', /^(x|done|✓)\s*:?\s*/i],
      [/^(t|todo|to do)\s*:\s*/i, 'pending', /^(t|todo|to do)\s*:\s*/i],
      [/^(p|proc|procedure|procedures|intervention|s\/p)\s*:\s*/i, 'intervention', /^(p|proc|procedure|procedures|intervention|s\/p)\s*:\s*/i],
      [/^(plan\s*:|-)\s*/i, 'pending', /^(plan\s*:|-)\s*/i]
    ];
    for (var i = 0; i < rules.length; i++) {
      if (rules[i][0].test(t)) return { type: rules[i][1], text: t.replace(rules[i][2], '').trim() || t };
    }
    return { type: fallback, text: t };
  }

  // ── Meds ──
  function viewMeds(p) {
    var md = p.mlMeds || { inpatient: [], home: [] };
    var ed = p.mlMedEdits || { added: [], hidden: [] };
    var hidden = {};
    (ed.hidden || []).forEach(function (r) { hidden[r] = 1; });
    var inpt = (md.inpatient || []).filter(function (m) { return !hidden[m.raw]; }).concat((ed.added || []).map(function (raw) {
      var m = P.parseMedLine(raw) || { name: raw, kind: 'sched', cat: 'Other', raw: raw };
      m.manual = 1;
      return m;
    }));
    var drips = inpt.filter(function (m) { return m.kind === 'infusion'; });
    var sched = inpt.filter(function (m) { return m.kind === 'sched'; });
    var prn = inpt.filter(function (m) { return m.kind === 'prn'; });
    var h = '<div class="kpis"><div class="kpi"><b>' + sched.length + '</b><span>Scheduled</span></div><div class="kpi"><b>' + prn.length + '</b><span>PRN</span></div><div class="kpi"><b>' + drips.length + '</b><span>Drips</span></div></div>';
    if (p.mlDiet || p.mlAllergies) {
      h += '<div class="card"><div class="infobar">' + (p.mlDiet ? '<b>Diet:</b> ' + esc(p.mlDiet) + '<br>' : '') + (p.mlAllergies ? '<b>Allergies:</b> ' + esc(p.mlAllergies) : '') + '</div></div>';
    }
    h += '<div class="ptools"><button class="btn sm" data-act="copy-meds">' + ICON('copy') + 'Copy med list</button></div>';
    if (drips.length) h += medCard('Infusions / drips', drips);
    var cats = {};
    sched.concat(prn).forEach(function (m) { (cats[m.cat] = cats[m.cat] || []).push(m); });
    P.MED_CATS.map(function (c) { return c.c; }).concat(['Other']).forEach(function (c) {
      if (cats[c]) h += medCard(c, cats[c].sort(function (a, b) { return (a.prn ? 1 : 0) - (b.prn ? 1 : 0); }));
    });
    var home = md.home || [];
    if (home.length) {
      var names = inpt.map(function (m) { return (m.name || '').toLowerCase().split(/[\s\-]/)[0]; });
      h += '<div class="card"><div class="card-h"><h3>Home meds</h3><span class="when">orange = not ordered inpatient</span></div>';
      home.forEach(function (m) {
        var first = (m.name || '').toLowerCase().split(/[\s\-]/)[0];
        var ordered = names.indexOf(first) >= 0;
        h += '<div class="med' + (ordered ? '' : ' home-miss') + '"><span class="mn">' + esc(m.name) + '</span><span class="md">' + esc([m.dose, m.route, m.freq].filter(Boolean).join(' ')) + (ordered ? ' <span class="pill ok">ordered</span>' : '') + '</span></div>';
      });
      h += '</div>';
    }
    if (!inpt.length && !home.length) h += '<div class="empty"><b>No medications</b>Import a Cerner or Epic export, or add one below.</div>';
    h += '<form class="adder card" data-form="med" style="padding:10px"><input name="t" placeholder="Add med (e.g. heparin 5000 u SQ q8h)" autocomplete="off"><button class="btn primary" type="submit">Add</button></form>';
    if ((ed.hidden || []).length) h += '<div style="text-align:center"><button class="btn ghost sm" data-act="meds-unhide">Show ' + ed.hidden.length + ' hidden med' + (ed.hidden.length > 1 ? 's' : '') + '</button></div>';
    return h;
  }
  function medCard(title, list) {
    var h = '<div class="card"><div class="card-h"><h3>' + esc(title) + '</h3><span class="when">' + list.length + '</span></div>';
    list.forEach(function (m) {
      var meta = [m.dose, m.route, m.freq].filter(Boolean).join(' ');
      h += '<div class="med"><span class="mn">' + esc(m.name) + '</span><span class="md">' + esc(meta) +
        (m.prn ? ' <span class="pill warn">PRN' + (m.ind ? ' ' + esc(m.ind) : '') + '</span>' : '') +
        (m.kind === 'infusion' ? ' <span class="pill hi">drip</span>' : '') + (m.manual ? ' <span class="pill acc">added</span>' : '') +
        '</span><button class="x" data-medhide="' + esc(m.raw) + '" data-manual="' + (m.manual ? 1 : 0) + '" aria-label="Hide">×</button></div>';
    });
    return h + '</div>';
  }
  function medsText(p) {
    var md = p.mlMeds || {};
    var ed = p.mlMedEdits || { added: [], hidden: [] };
    var all = (md.inpatient || []).filter(function (m) { return (ed.hidden || []).indexOf(m.raw) < 0; }).concat((ed.added || []).map(function (r) { return P.parseMedLine(r) || { name: r, kind: 'sched', raw: r }; }));
    function line(m) { return [m.name, m.dose, m.route, m.freq].filter(Boolean).join(' '); }
    var out = [];
    var d = all.filter(function (m) { return m.kind === 'infusion'; }), s = all.filter(function (m) { return m.kind === 'sched'; }), pr = all.filter(function (m) { return m.kind === 'prn'; });
    if (d.length) out.push('Drips: ' + d.map(line).join('; '));
    if (s.length) out.push('Scheduled: ' + s.map(line).join('; '));
    if (pr.length) out.push('PRN: ' + pr.map(line).join('; '));
    return out.join('\n');
  }

  // ───────────────────────── After-render wiring for inputs ─────────────────────────
  function afterRender(p) {
    var f = S.ui.focus;
    S.ui.focus = null;
    if (f) {
      var el = $(f);
      if (el) { el.focus(); if (el.setSelectionRange && el.value) { var L = el.value.length; try { el.setSelectionRange(L, L); } catch (e) {} } }
    }
    $all('[data-iedit]').forEach(function (inp) {
      inp.focus();
      var commit = function () {
        if (inp._done) return;
        inp._done = true;
        var ids = inp.getAttribute('data-iedit').split(':').map(Number);
        var list = getProblems(p);
        var it = list[ids[0]] && list[ids[0]].items[ids[1]];
        if (it) {
          var old = it.text;
          var nv = inp.value.trim();
          if (!nv) list[ids[0]].items.splice(ids[1], 1);
          else {
            it.text = nv;
            renameMatchingTodo(p, old, nv);
          }
          setProblems(p, list);
        }
        S.ui.editing = null;
        render();
      };
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); commit(); } if (e.key === 'Escape') { S.ui.editing = null; inp._done = true; render(); } });
      inp.addEventListener('blur', function () { setTimeout(function () { if (document.activeElement && document.activeElement.hasAttribute('data-itype')) return; commit(); }, 120); });
    });
  }

  function renameMatchingTodo(p, oldText, newText) {
    var td = parseTodo(p['To do']);
    var changed = false;
    td.items.forEach(function (it) { if (it.type === 'task' && sameText(it.text, oldText)) { it.text = newText; changed = true; } });
    if (changed) p['To do'] = serializeTodo(td);
  }
  function setTodoDoneByText(p, text, done) {
    var td = parseTodo(p['To do']);
    var changed = false;
    td.items.forEach(function (it) { if (it.type === 'task' && sameText(it.text, text)) { it.done = done; changed = true; } });
    if (changed) p['To do'] = serializeTodo(td);
  }

  // ───────────────────────── Events ─────────────────────────
  // Keep the keyboard up when tapping a type chip / Add while typing an item
  document.addEventListener('pointerdown', function (e) {
    if (e.target.closest('.composer [data-ctype], .composer button[type=submit]')) e.preventDefault();
  });
  document.addEventListener('click', function (e) {
    var t = e.target;
    var el;
    var p = S.route.name === 'patient' ? byId(S.route.id) : null;

    if ((el = t.closest('[data-copy]'))) { copyText(el.getAttribute('data-copy'), 'Copied ' + el.getAttribute('data-copy')); return; }
    if ((el = t.closest('[data-pprio]'))) { var pp = byId(el.getAttribute('data-pprio')); if (pp) sheetPriority(pp); return; }
    if ((el = t.closest('[data-ltask]'))) {
      var parts = el.getAttribute('data-ltask').split('|');
      var lp = byId(parts[0]);
      var tk = parts[1].split(':');
      el.classList.add('on');
      setTimeout(function () {
        if (tk[0] === 'todo') {
          var tdl = parseTodo(lp['To do']);
          var itl = tdl.items[+tk[1]];
          if (itl) { itl.done = !itl.done; lp['To do'] = serializeTodo(tdl); save(); }
        } else toggleProbTask(lp, +tk[1], +tk[2], true);
        maybeCelebrate(lp);
        render();
      }, 220); // brief check animation before the task leaves the card
      return;
    }
    if ((el = t.closest('[data-chip]'))) {
      var g = el.getAttribute('data-chip'), v = el.getAttribute('data-val');
      if (g === 'expand') { S.prefs.expandTasks = !S.prefs.expandTasks; savePrefs(); render(); return; }
      if (g === 'filter') S.filter = v;
      if (g === 'sort') { S.prefs.sort = v; savePrefs(); }
      if (g === 'data') { S.prefs.dataFilter = v; savePrefs(); }
      render();
      return;
    }
    if ((el = t.closest('[data-open]'))) { go('#/p/' + el.getAttribute('data-open') + '/overview'); return; }
    if ((el = t.closest('[data-tab]'))) { if (p) go('#/p/' + p.mlId + '/' + el.getAttribute('data-tab')); return; }
    if ((el = t.closest('[data-goto]'))) { if (p) go('#/p/' + p.mlId + '/' + el.getAttribute('data-goto')); return; }
    if ((el = t.closest('[data-prob]'))) {
      if (p) { S.ui.scrollTo = 'prob-' + el.getAttribute('data-prob'); go('#/p/' + p.mlId + '/problems'); setTimeout(function () { var x = document.getElementById(S.ui.scrollTo); if (x) x.scrollIntoView({ block: 'start' }); }, 30); }
      return;
    }

    // Overview checkboxes
    if (p && (el = t.closest('[data-todo-del]'))) {
      e.stopPropagation();
      var td0 = parseTodo(p['To do']);
      td0.items.splice(+el.getAttribute('data-todo-del'), 1);
      p['To do'] = serializeTodo(td0); save(); render();
      return;
    }
    if (p && (el = t.closest('[data-todo]'))) {
      var td = parseTodo(p['To do']);
      var it = td.items[+el.getAttribute('data-todo')];
      if (it) { it.done = !it.done; p['To do'] = serializeTodo(td); save(); maybeCelebrate(p); render(); }
      return;
    }
    if (p && (el = t.closest('[data-ptask]'))) {
      var ids = el.getAttribute('data-ptask').split(':').map(Number);
      toggleProbTask(p, ids[0], ids[1]);
      return;
    }
    if (p && (el = t.closest('[data-core]'))) {
      var k = el.getAttribute('data-core');
      p.mlCheck = p.mlCheck || {};
      if (p.mlCheck[k]) delete p.mlCheck[k]; else p.mlCheck[k] = true;
      save(); maybeCelebrate(p);
      // keep <details> open state
      render();
      return;
    }

    // Problems
    if (p && (el = t.closest('[data-itoggle]'))) {
      var ii = el.getAttribute('data-itoggle').split(':').map(Number);
      toggleProbTask(p, ii[0], ii[1]);
      return;
    }
    if (p && (el = t.closest('[data-idel]'))) {
      var d = el.getAttribute('data-idel').split(':').map(Number);
      var list = getProblems(p);
      list[d[0]].items.splice(d[1], 1);
      setProblems(p, list); render();
      return;
    }
    if (p && (el = t.closest('[data-istart]'))) {
      S.ui.editing = el.getAttribute('data-istart');
      render();
      return;
    }
    if (p && (el = t.closest('[data-ctype]'))) {
      var pi = +el.getAttribute('data-pi');
      S.ui.composerType[pi] = el.getAttribute('data-ctype');
      S.ui.focus = 'form[data-pi="' + pi + '"] input[name=t]';
      render();
      return;
    }
    if (p && (el = t.closest('[data-pcycle]'))) {
      var ci = +el.getAttribute('data-pcycle');
      var cl = getProblems(p);
      var order = ['active', 'watch', 'stable', 'resolved'];
      cl[ci].status = order[(order.indexOf(cl[ci].status) + 1) % order.length];
      setProblems(p, cl); render();
      toast(cl[ci].name + ' → ' + cl[ci].status);
      return;
    }
    if (p && (el = t.closest('[data-pmove]'))) {
      var i = +el.getAttribute('data-pmove'), dir = +el.getAttribute('data-dir');
      var l2 = getProblems(p);
      if (i + dir < 0 || i + dir >= l2.length) return;
      var tmp = l2[i]; l2[i] = l2[i + dir]; l2[i + dir] = tmp;
      var ct = S.ui.composerType; var a = ct[i]; ct[i] = ct[i + dir]; ct[i + dir] = a;
      setProblems(p, l2); render();
      return;
    }
    if (p && (el = t.closest('[data-rename]'))) { renameProblem(p, +el.getAttribute('data-rename')); return; }
    if (p && (el = t.closest('[data-pmenu]'))) { problemMenu(p, +el.getAttribute('data-pmenu')); return; }

    // Meds
    if (p && (el = t.closest('[data-medhide]'))) {
      var raw = el.getAttribute('data-medhide');
      p.mlMedEdits = p.mlMedEdits || { added: [], hidden: [] };
      if (el.getAttribute('data-manual') === '1') p.mlMedEdits.added = p.mlMedEdits.added.filter(function (r) { return r !== raw; });
      else p.mlMedEdits.hidden.push(raw);
      save(); render();
      return;
    }

    if ((el = t.closest('[data-act]'))) { action(el.getAttribute('data-act'), el, p); }
  });

  document.addEventListener('change', function (e) {
    var t = e.target;
    var p = S.route.name === 'patient' ? byId(S.route.id) : null;
    if (!p) return;
    var list;
    if (t.hasAttribute('data-pstatus')) { list = getProblems(p); list[+t.getAttribute('data-pstatus')].status = t.value; setProblems(p, list); render(); }
    if (t.hasAttribute('data-psys')) { list = getProblems(p); list[+t.getAttribute('data-psys')].system = t.value; setProblems(p, list); render(); }
    if (t.hasAttribute('data-itype')) {
      var ids = t.getAttribute('data-itype').split(':').map(Number);
      list = getProblems(p);
      var it = list[ids[0]].items[ids[1]];
      var input = $('[data-iedit="' + ids.join(':') + '"]');
      if (input) { it.text = input.value.trim() || it.text; input._done = true; }
      it.type = t.value;
      setProblems(p, list);
      S.ui.editing = null;
      render();
    }
  });

  document.addEventListener('submit', function (e) {
    var f = e.target;
    var kind = f.getAttribute('data-form');
    if (!kind) return;
    e.preventDefault();
    var p = S.route.name === 'patient' ? byId(S.route.id) : null;
    var inp = f.querySelector('input[name=t], input[name=name]');
    var val = (inp && inp.value || '').trim();
    if (!val || !p) return;
    if (kind === 'todo') {
      var td = parseTodo(p['To do']);
      // Keep plain notes first, then tasks in entry order
      td.items.push({ type: 'task', text: val, done: false });
      p['To do'] = serializeTodo(td); save();
      S.ui.focus = 'form[data-form=todo] input';
      render();
    } else if (kind === 'item') {
      var pi = +f.getAttribute('data-pi');
      var list = getProblems(p);
      var d = detectType(val, S.ui.composerType[pi] || 'pending');
      list[pi].items.push({ type: d.type, text: d.text });
      setProblems(p, list);
      S.ui.focus = 'form[data-pi="' + pi + '"] input[name=t]';
      render();
    } else if (kind === 'prob') {
      var l2 = getProblems(p);
      l2.push({ name: val, status: 'active', system: '', items: [] });
      setProblems(p, l2);
      S.ui.focus = 'form[data-pi="' + (l2.length - 1) + '"] input[name=t]';
      render();
    } else if (kind === 'med') {
      p.mlMedEdits = p.mlMedEdits || { added: [], hidden: [] };
      p.mlMedEdits.added.push(val);
      save(); render();
    }
  });

  function toggleProbTask(p, pi, ii, noRender) {
    var list = getProblems(p);
    var it = list[pi] && list[pi].items[ii];
    if (!it) return;
    it.type = it.type === 'done' ? 'pending' : 'done';
    setTodoDoneByText(p, it.text, it.type === 'done');
    setProblems(p, list);
    if (noRender) return;
    maybeCelebrate(p);
    render();
  }

  var wasComplete = {};
  function maybeCelebrate(p) {
    var m = checklistModel(p);
    if (m.complete && !wasComplete[p.mlId]) {
      toast('✓ ' + (p.Name || 'Patient') + ' complete');
      if (navigator.vibrate) navigator.vibrate(30);
    }
    wasComplete[p.mlId] = m.complete;
  }

  // ───────────────────────── Actions ─────────────────────────
  function action(a, el, p) {
    switch (a) {
      case 'back': go('#/'); break;
      case 'nav': {
        var order = sortedPatients();
        var i = order.indexOf(p) + (+el.getAttribute('data-dir'));
        if (order[i]) go('#/p/' + order[i].mlId + '/' + S.route.tab);
        break;
      }
      case 'add': sheetAddPatient(); break;
      case 'import': sheetImport(p); break;
      case 'import-any': sheetImport(null); break;
      case 'menu': sheetMenu(); break;
      case 'lists': sheetLists(); break;
      case 'prio': sheetPriority(p); break;
      case 'edit-pt': sheetEditPatient(p); break;
      case 'edit-summary': sheetEditPatient(p, true); break;
      case 'copy-emr': copyText(problemsToEMR(getProblems(p)), 'Problem list copied'); break;
      case 'view-emr': {
        var txt = problemsToEMR(getProblems(p));
        openSheet('Problem list (text)', '<pre class="emr">' + esc(txt || '(empty)') + '</pre>', [{ label: 'Copy', primary: true, fn: function () { copyText(txt, 'Problem list copied'); } }, { label: 'Close', fn: closeSheet }]);
        break;
      }
      case 'raw': S.ui.rawProblems = true; render(); break;
      case 'raw-cancel': S.ui.rawProblems = false; render(); break;
      case 'raw-save': {
        var v = $('#rawProb').value;
        var before = getProblems(p);
        var parsedNew = parseProblems(v);
        if (parsedNew.list.length) {
          parsedNew.list.forEach(function (np) {
            var old = before.filter(function (o) { return sameText(o.name, np.name); })[0];
            if (old) { if (!/\[\w+\]/.test(v)) np.status = old.status; np.system = np.system || old.system; }
          });
          setProblems(p, parsedNew.list);
        } else { p.ICS = v; save(); }
        S.ui.rawProblems = false; render();
        if (v.trim() && !getProblems(p).length) toast('Saved as free text — use Convert to structure it');
        break;
      }
      case 'raw-convert': {
        var ta = $('#rawProb');
        var conv = freeTextToProblems(ta.value);
        if (conv.length) ta.value = serializeProblems(conv);
        toast(conv.length + ' problems — review, then Save');
        break;
      }
      case 'convert-legacy': {
        var c2 = freeTextToProblems(p.ICS);
        if (c2.length) { setProblems(p, c2); render(); toast('Converted ' + c2.length + ' problems'); }
        break;
      }
      case 'copy-meds': copyText(medsText(p) || '(no meds)', 'Med list copied'); break;
      case 'meds-unhide': p.mlMedEdits.hidden = []; save(); render(); break;
    }
  }

  function renameProblem(p, i) {
    var list = getProblems(p);
    openSheet('Rename problem', '<div class="form-row"><input class="field" id="rn" value="' + esc(list[i].name) + '" list="commonProbs" autocomplete="off"></div>' +
      '<datalist id="commonProbs">' + COMMON_PROBLEMS.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>',
      [{ label: 'Save', primary: true, fn: function () { var v = $('#rn').value.trim(); if (v) { list[i].name = v; setProblems(p, list); } closeSheet(); render(); } }, { label: 'Cancel', fn: closeSheet }]);
    setTimeout(function () { var r = $('#rn'); if (r) r.focus(); }, 250);
  }
  function problemMenu(p, i) {
    var list = getProblems(p);
    var pr = list[i];
    openSheet((i + 1) + '. ' + pr.name,
      '<div class="seg">' + STATUSES.map(function (st) {
        return '<button data-st="' + st.k + '" class="' + (st.k === pr.status ? 'on' : '') + '"><span class="sdot st-' + st.k + '"></span>' + st.name + '</button>';
      }).join('') + '</div>' +
      '<div class="menu-list">' +
      '<button data-m="rename"><span class="ic">✏️</span>Rename</button>' +
      (i > 0 ? '<button data-m="up"><span class="ic">⬆️</span>Move up</button>' : '') +
      (i < list.length - 1 ? '<button data-m="down"><span class="ic">⬇️</span>Move down</button>' : '') +
      '<button data-m="copy"><span class="ic">📋</span>Copy this problem for EMR</button>' +
      '<button data-m="cleardone"><span class="ic">🧹</span>Remove done items</button>' +
      '<button data-m="del" style="color:var(--hi)"><span class="ic">🗑️</span>Delete problem</button></div>', []);
    $('#sheet .sb').addEventListener('click', function (e) {
      var st = e.target.closest('[data-st]');
      if (st) { pr.status = st.getAttribute('data-st'); setProblems(p, list); closeSheet(); render(); return; }
      var b = e.target.closest('[data-m]');
      if (!b) return;
      var m = b.getAttribute('data-m');
      if (m === 'rename') { closeSheet(true); renameProblem(p, i); return; }
      if (m === 'up' || m === 'down') {
        var j = m === 'up' ? i - 1 : i + 1;
        var tmp = list[i]; list[i] = list[j]; list[j] = tmp;
        var ct = S.ui.composerType; var a2 = ct[i]; ct[i] = ct[j]; ct[j] = a2;
        setProblems(p, list);
      }
      if (m === 'copy') copyText(problemsToEMR([pr], i), 'Copied');
      if (m === 'cleardone') { pr.items = pr.items.filter(function (it) { return it.type !== 'done'; }); setProblems(p, list); }
      if (m === 'del') {
        if (!confirm('Delete problem “' + pr.name + '” and its ' + pr.items.length + ' items?')) return;
        list.splice(i, 1); setProblems(p, list);
      }
      closeSheet(); render();
    });
  }

  // ───────────────────────── Sheets ─────────────────────────
  function openSheet(title, body, buttons, opts) {
    closeSheet(true);
    var scrim = document.createElement('div');
    scrim.className = 'scrim'; scrim.id = 'scrim';
    var sh = document.createElement('div');
    sh.className = 'sheet'; sh.id = 'sheet';
    sh.setAttribute('role', 'dialog');
    sh.innerHTML = '<div class="grab"></div><div class="sh"><h2>' + esc(title) + '</h2><button class="icon-btn sm" data-close aria-label="Close">' + ICON('x') + '</button></div>' +
      '<div class="sb">' + body + '</div>' + (buttons && buttons.length ? '<div class="sf">' + buttons.map(function (b, i) {
        return '<button class="btn ' + (b.primary ? 'primary' : b.danger ? 'danger' : '') + '" data-sbtn="' + i + '">' + esc(b.label) + '</button>';
      }).join('') + '</div>' : '');
    document.body.appendChild(scrim);
    document.body.appendChild(sh);
    setTimeout(function () {
      if (sh.id !== 'sheet') return; // closed before the open animation started
      scrim.classList.add('show'); sh.classList.add('show');
    }, 16);
    scrim.addEventListener('click', function () { closeSheet(); });
    sh.querySelector('[data-close]').addEventListener('click', function () { closeSheet(); });
    (buttons || []).forEach(function (b, i) { sh.querySelector('[data-sbtn="' + i + '"]').addEventListener('click', b.fn); });
    if (opts && opts.onOpen) opts.onOpen(sh);
    return sh;
  }
  function closeSheet(instant) {
    if (instant === true) {
      ['#sheet', '#scrim'].forEach(function (s) { var x = $(s); if (x) x.remove(); });
      return;
    }
    var sh = $('#sheet'), sc = $('#scrim');
    if (!sh) return;
    sh.classList.remove('show'); if (sc) sc.classList.remove('show');
    sh.id = ''; if (sc) sc.id = '';
    setTimeout(function () { sh.remove(); if (sc) sc.remove(); }, 230);
  }

  function sheetPriority(p) {
    var cur = prio(p).k;
    openSheet('Priority', PRIORITIES.map(function (x) {
      return '<button class="prio-opt' + (x.k === cur ? ' on' : '') + '" data-pk="' + x.k + '"><span class="pdot" style="background:' + x.color + '"></span><span>' + x.name + '<small>' + x.hint + '</small></span></button>';
    }).join(''), []);
    $('#sheet .sb').addEventListener('click', function (e) {
      var b = e.target.closest('[data-pk]');
      if (!b) return;
      p.Priority = b.getAttribute('data-pk');
      save(); closeSheet(); render();
    });
  }

  function patientForm(p) {
    p = p || {};
    return '<div class="form-grid"><div class="form-row"><label>Name</label><input class="field" id="f-name" value="' + esc(p.Name || '') + '" placeholder="LAST, First" autocomplete="off"></div>' +
      '<div class="form-row"><label>Room</label><input class="field" id="f-rm" value="' + esc(p.RM || '') + '" autocomplete="off"></div>' +
      '<div class="form-row"><label>MRN</label><input class="field" id="f-mrn" value="' + esc(p.MRN || '') + '" inputmode="numeric" autocomplete="off"></div>' +
      '<div class="form-row"><label>Type</label><select class="field" id="f-type"><option' + (p.Type !== 'Consult' ? ' selected' : '') + '>Patient</option><option' + (p.Type === 'Consult' ? ' selected' : '') + '>Consult</option></select></div></div>' +
      '<div class="form-row"><label>Attending</label><input class="field" id="f-att" value="' + esc(p.Att || '') + '" autocomplete="off"></div>' +
      '<div class="form-row"><label>Clinical summary <span style="text-transform:none;font-weight:500">(first line = one-liner)</span></label><textarea class="field" id="f-sum" rows="6" placeholder="67M POD#2 s/p ex-lap SBR for SBO, NGT to LIWS…">' + esc(p.Problems || '') + '</textarea></div>';
  }
  function readPatientForm(p) {
    p.Name = $('#f-name').value.trim();
    p.RM = $('#f-rm').value.trim();
    p.MRN = $('#f-mrn').value.trim();
    p.Type = $('#f-type').value;
    p.Att = $('#f-att').value.trim();
    p.Problems = $('#f-sum').value;
  }
  function newPatient() {
    return { mlId: uid(), Type: 'Patient', Name: '', RM: '', MRN: '', Att: '', Problems: '', ICS: '', 'To do': '', Priority: '', mlCheck: {} };
  }
  function sheetAddPatient() {
    openSheet('New patient', patientForm({}) + '<button class="btn" style="width:100%" data-paste-new>' + ICON('paste') + 'Or paste from Cerner / Epic</button>', [
      { label: 'Create', primary: true, fn: function () {
        var p = newPatient();
        readPatientForm(p);
        if (!p.Name && !p.RM) { toast('Add a name or room'); return; }
        S.patients.push(p); save(); closeSheet(true); go('#/p/' + p.mlId + '/overview');
      } },
      { label: 'Cancel', fn: closeSheet }
    ]);
    $('#sheet [data-paste-new]').addEventListener('click', function () { closeSheet(true); sheetImport(null); });
    setTimeout(function () { var n = $('#f-name'); if (n) n.focus(); }, 250);
  }
  function sheetEditPatient(p, focusSummary) {
    openSheet('Patient details', patientForm(p) + '<button class="btn danger" style="width:100%;margin-top:6px" data-del-pt>Delete patient</button>', [
      { label: 'Save', primary: true, fn: function () { readPatientForm(p); save(); closeSheet(); render(); } },
      { label: 'Cancel', fn: closeSheet }
    ]);
    $('#sheet [data-del-pt]').addEventListener('click', function () {
      if (!confirm('Delete ' + (p.Name || 'this patient') + ' from the list? This cannot be undone (export a backup first if unsure).')) return;
      S.patients.splice(S.patients.indexOf(p), 1); save(true); closeSheet(true); go('#/');
    });
    if (focusSummary) setTimeout(function () { var s = $('#f-sum'); if (s) { s.focus(); s.setSelectionRange(0, 0); } }, 260);
  }

  function sheetImport(target) {
    var body = '<div class="form-row"><label>' + (target ? 'Paste data for ' + esc(target.Name || 'this patient') : 'Paste a patient export') + '</label>' +
      '<textarea class="field" id="imp" rows="9" placeholder="Paste free text from Cerner or Epic (vitals, labs, I/O, meds)…" style="font-family:var(--mono);font-size:13px"></textarea></div>' +
      '<div id="imp-prev"></div>';
    var parsed = null, match = null;
    var sh = openSheet(target ? 'Import EMR data' : 'Import from EMR', body, [
      { label: 'Paste', fn: function () {
        if (navigator.clipboard && navigator.clipboard.readText) {
          navigator.clipboard.readText().then(function (t) { $('#imp').value = t; preview(); }, function () { toast('Long-press the box and choose Paste'); $('#imp').focus(); });
        } else { $('#imp').focus(); toast('Long-press the box and choose Paste'); }
      } },
      { label: 'Import', primary: true, fn: doImport }
    ]);
    var ta = $('#imp');
    ta.addEventListener('input', preview);
    setTimeout(function () { ta.focus(); }, 260);
    function preview() {
      var text = ta.value;
      var out = $('#imp-prev');
      if (!text.trim()) { out.innerHTML = ''; parsed = null; return; }
      parsed = P.parseAll(text);
      var labs = parsed.obs.filter(function (o) { var g = (P.BY_KEY[o.k] || {}).g; return g && g !== 'vital'; }).length;
      var vit = parsed.obs.length - labs;
      var h = '<div class="preview-stats"><div><b>' + vit + '</b><span>vitals</span></div><div><b>' + labs + '</b><span>labs</span></div><div><b>' + (parsed.io.entries.length + parsed.io.summaries.length) + '</b><span>I/O</span></div><div><b>' + (parsed.meds.inpatient.length + parsed.meds.home.length) + '</b><span>meds</span></div></div>';
      h += '<div class="muted" style="font-size:13px">Detected: <b>' + parsed.source + '</b>' + (parsed.header.name ? ' · ' + esc(parsed.header.name) : '') + (parsed.header.mrn ? ' · MRN ' + esc(parsed.header.mrn) : '') + '</div>';
      if (target) {
        match = target;
        if (parsed.header.name && target.Name && !namesMatch(parsed.header.name, target.Name)) {
          h += '<div class="warnbox">⚠️ Name mismatch: pasted data is for <b>' + esc(parsed.header.name) + '</b>, but this patient is <b>' + esc(target.Name) + '</b>. Double-check before importing.</div>';
        }
      } else {
        match = findPatientFor(parsed.header);
        h += match ? '<div class="okbox">Will update <b>' + esc(match.Name || match.RM) + '</b> (already on your list).</div>'
          : '<div class="okbox">Will create a new patient' + (parsed.header.name ? ': <b>' + esc(parsed.header.name) + '</b>' : '') + '.</div>';
      }
      if (!parsed.obs.length && !parsed.io.entries.length && !parsed.meds.inpatient.length && !parsed.io.summaries.length) {
        h += '<div class="warnbox">Nothing recognized yet. Labs need a value and a date/time (e.g. <code>Sodium: 138 (11/26/26 05:30)</code> or an Epic results table).</div>';
      }
      out.innerHTML = h;
    }
    function doImport() {
      if (!parsed) preview();
      if (!parsed) { toast('Paste something first'); return; }
      var p = target || match;
      var isNew = false;
      if (!p) {
        p = newPatient();
        p.Name = parsed.header.name || '';
        p.MRN = parsed.header.mrn || '';
        p.RM = parsed.header.room || '';
        S.patients.push(p);
        isNew = true;
      }
      mergeImport(p, ta.value, parsed);
      closeSheet(true);
      toast((isNew ? 'Created · ' : 'Imported · ') + parsed.obs.length + ' values');
      go('#/p/' + p.mlId + '/' + (S.route.tab && S.route.name === 'patient' ? S.route.tab : 'overview'));
      render();
    }
    return sh;
  }

  function sheetMenu() {
    var th = S.prefs.theme || 'dark';
    openSheet('Menu', '<div class="menu-list">' +
      '<button data-m="signout"><span class="ic">⧉</span>Copy sign-out for whole list</button>' +
      '<button data-m="newday"><span class="ic">☀︎</span>Start new day<span class="sw">reset checklists</span></button>' +
      '<button data-m="count"><span class="ic">☑︎</span>Rounding checklist counts toward complete<span class="sw">' + (S.prefs.countChecklist ? 'On' : 'Off') + '</span></button>' +
      '<button data-m="theme"><span class="ic">◐</span>Theme<span class="sw">' + { dark: 'Dark', light: 'Light', auto: 'Auto' }[th] + '</span></button>' +
      '<button data-m="export"><span class="ic">⇩</span>Export backup (.json)</button>' +
      '<button data-m="importjson"><span class="ic">⇧</span>Restore backup (.json)</button>' +
      '<button data-m="classic"><span class="ic">↗</span>Open classic app<span class="sw">HPI/ROS/PE, PDF, OCR</span></button>' +
      '</div><input type="file" id="jsonfile" accept=".json,application/json" class="hidden">', []);
    var sh = $('#sheet');
    sh.querySelector('.menu-list').addEventListener('click', function (e) {
      var b = e.target.closest('[data-m]');
      if (!b) return;
      var m = b.getAttribute('data-m');
      if (m === 'signout') { copyText(signoutText(), 'Sign-out copied'); closeSheet(); }
      if (m === 'newday') {
        if (!confirm('Start a new day?\n\n• Uncheck every rounding checklist\n• Remove completed to-do tasks\n\nProblems (including done items) are kept.')) return;
        S.patients.forEach(function (p) {
          p.mlCheck = {};
          var td = parseTodo(p['To do']);
          td.items = td.items.filter(function (it) { return !(it.type === 'task' && it.done); });
          p['To do'] = serializeTodo(td);
        });
        save(); closeSheet(); render(); toast('New day — checklists reset');
      }
      if (m === 'count') { S.prefs.countChecklist = !S.prefs.countChecklist; savePrefs(); closeSheet(); render(); }
      if (m === 'theme') { S.prefs.theme = th === 'dark' ? 'light' : th === 'light' ? 'auto' : 'dark'; savePrefs(); closeSheet(true); render(); sheetMenu(); }
      if (m === 'export') { exportJSON(); closeSheet(); }
      if (m === 'importjson') $('#jsonfile').click();
      if (m === 'classic') { save(true); location.href = 'legacy.html'; }
    });
    $('#jsonfile').addEventListener('change', function (e) {
      var file = e.target.files[0];
      if (!file) return;
      var r = new FileReader();
      r.onload = function () {
        try {
          var d = JSON.parse(r.result);
          var pts = Array.isArray(d) ? d : d.patients;
          if (!Array.isArray(pts)) throw new Error('No patients array in file');
          if (!confirm('Replace the ' + S.patients.length + ' patients in “' + ((S.lists.filter(function (l) { return l.id === S.listId; })[0] || {}).name) + '” with ' + pts.length + ' from the backup?')) return;
          S.patients = pts; S.checklistStates = d.checklistStates || {};
          migrateAll(); save(true); closeSheet(); render(); toast('Restored ' + pts.length + ' patients');
        } catch (err) { alert('Could not read backup: ' + err.message); }
      };
      r.readAsText(file);
    });
  }

  function exportJSON() {
    var d = new Date();
    var data = JSON.stringify({ version: '2.0', exportDate: d.toISOString(), patients: S.patients, checklistStates: S.checklistStates }, null, 2);
    var blob = new Blob([data], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'list_' + (d.getMonth() + 1) + '.' + d.getDate() + '.' + String(d.getFullYear()).slice(-2) + '.json';
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function signoutText() {
    return sortedPatients().map(function (p) {
      var m = checklistModel(p);
      var out = [(p.RM ? p.RM + ' — ' : '') + (p.Name || 'Unnamed') + (m.complete ? ' ✓' : '')];
      var ol = oneLiner(p); if (ol) out.push(ol);
      var probs = getProblems(p).filter(function (x) { return x.status !== 'resolved'; });
      probs.forEach(function (pr, i) {
        var plan = pr.items.filter(function (it) { return it.type !== 'done'; }).map(function (it) { return (it.type === 'pending' ? '[ ] ' : '') + it.text; }).join('; ');
        out.push('  #' + (i + 1) + ' ' + pr.name + (plan ? ': ' + plan : ''));
      });
      m.todoTasks.filter(function (t) { return !t.done; }).forEach(function (t) { out.push('  [ ] ' + t.text); });
      return out.join('\n');
    }).join('\n\n');
  }

  function sheetLists() {
    var body = '<div class="menu-list">' + S.lists.map(function (l) {
      return '<button data-lid="' + esc(l.id) + '" class="' + (l.id === S.listId ? 'on' : '') + '"><span class="ic">' + (l.id === S.listId ? '●' : '○') + '</span>' + esc(l.name) + '</button>';
    }).join('') + '<button data-lm="new"><span class="ic">＋</span>New list</button>' +
      '<button data-lm="rename"><span class="ic">✎</span>Rename current list</button>' +
      (S.lists.length > 1 ? '<button data-lm="delete" style="color:var(--hi)"><span class="ic">🗑</span>Delete current list</button>' : '') + '</div>';
    openSheet('Lists', body, []);
    $('#sheet .menu-list').addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      var lid = b.getAttribute('data-lid'), lm = b.getAttribute('data-lm');
      if (lid) { save(true); loadList(lid); save(true); closeSheet(); go('#/'); render(); return; }
      if (lm === 'new') {
        var name = prompt('Name for the new list:', 'List ' + (S.lists.length + 1));
        if (!name) return;
        save(true);
        var id = genListId();
        S.lists.push({ id: id, name: name.trim() });
        S.listId = id; S.patients = []; S.checklistStates = {};
        save(true); closeSheet(); go('#/'); render();
      }
      if (lm === 'rename') {
        var cur = S.lists.filter(function (l) { return l.id === S.listId; })[0];
        var nn = prompt('Rename list:', cur.name);
        if (nn) { cur.name = nn.trim(); save(true); closeSheet(); render(); }
      }
      if (lm === 'delete') {
        var c = S.lists.filter(function (l) { return l.id === S.listId; })[0];
        if (!confirm('Delete list “' + c.name + '” and its ' + S.patients.length + ' patients? This cannot be undone.')) return;
        localStorage.removeItem(LIST_DATA_PREFIX + S.listId);
        S.lists = S.lists.filter(function (l) { return l.id !== S.listId; });
        loadList(S.lists[0].id); save(true); closeSheet(); go('#/'); render();
      }
    });
  }

  // Trend sheet for a data row
  document.addEventListener('click', function (e) {
    var row = e.target.closest('tr[data-trend]');
    if (!row || S.route.name !== 'patient') return;
    var p = byId(S.route.id);
    var k = row.getAttribute('data-trend');
    if (k === 'o2dev') return;
    var list = obsOf(p).filter(function (o) { return o.k === k; });
    if (!list.length) return;
    var dbp = k === 'sbp' ? obsOf(p).filter(function (o) { return o.k === 'dbp'; }) : [];
    var meta = P.BY_KEY[k] || {};
    var vals = list.map(function (o) { return o.v; });
    var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    if (meta.lo != null) min = Math.min(min, meta.lo);
    if (meta.hi != null) max = Math.max(max, meta.hi);
    var pad0 = (max - min) * 0.1 || 1; min -= pad0; max += pad0;
    var t0 = list[0].t, t1 = list[list.length - 1].t || t0 + 1;
    var W = 320, H = 70;
    var x = function (t) { return t1 === t0 ? W / 2 : 6 + (t - t0) / (t1 - t0) * (W - 12); };
    var y = function (v) { return H - 6 - (v - min) / (max - min) * (H - 12); };
    var band = meta.lo != null || meta.hi != null ? '<rect x="0" y="' + y(meta.hi != null ? meta.hi : max) + '" width="' + W + '" height="' + Math.max(0, y(meta.lo != null ? meta.lo : min) - y(meta.hi != null ? meta.hi : max)) + '" fill="var(--ok-soft)"/>' : '';
    var path = list.map(function (o, i) { return (i ? 'L' : 'M') + x(o.t).toFixed(1) + ' ' + y(o.v).toFixed(1); }).join(' ');
    var dots = list.map(function (o) { var f = flagOf(o); return '<circle cx="' + x(o.t).toFixed(1) + '" cy="' + y(o.v).toFixed(1) + '" r="3" fill="' + (f ? (f.indexOf('H') >= 0 ? 'var(--hi)' : f.indexOf('L') >= 0 ? 'var(--lo)' : 'var(--warn)') : 'var(--accent)') + '"/>'; }).join('');
    var svg = '<svg class="spark" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' + band + '<path d="' + path + '" fill="none" stroke="var(--accent)" stroke-width="2" vector-effect="non-scaling-stroke"/>' + dots + '</svg>';
    var rows = list.slice().reverse().map(function (o) {
      var d = dbp.filter(function (x2) { return Math.abs(x2.t - o.t) < 60000; })[0];
      return '<div class="trend-row"><span class="muted">' + fmtDT(o.t) + '</span><span class="v ' + flagOf(o) + '">' + fmtNum(k, o.v) + (d ? '/' + fmtNum('dbp', d.v) : '') + '</span></div>';
    }).join('');
    var range = (meta.lo != null ? meta.lo : '') + (meta.lo != null || meta.hi != null ? '–' : '') + (meta.hi != null ? meta.hi : '');
    openSheet((k === 'sbp' ? 'Blood pressure' : meta.s || k) + (range ? '  (ref ' + range + ')' : ''), svg + rows, []);
  });

  // ───────────────────────── Boot ─────────────────────────
  loadPrefs();
  loadAll();
  S.patients.forEach(function (p) { wasComplete[p.mlId] = checklistModel(p).complete; });
  if (S._migrated) save(true);
  render();
})();
