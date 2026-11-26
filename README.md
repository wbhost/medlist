# MedList

Phone-first rounding list. Open `index.html` (or https://wbhost.github.io/medlist/) and use **Share → Add to Home Screen** on iPhone.

- **Overview** — one-liner (first line of the clinical summary), latest vitals / labs / 24h I/O on one line each, abbreviated problem list, plan/to-do checklist. A patient is marked **complete** automatically when every box is checked (to-dos, problem tasks, and the rounding checklist — that last part can be switched off in the menu).
- **Vitals/Labs** — one table, newest column on the left, swipe sideways for older values; tap a row for a trend. I/O table with 24h, previous 24h and hourly columns.
- **Problems** — problems with status + system dropdowns and subsections (to do, done, info, imaging, labs/studies, consults, follow-up, interventions). Quick prefixes: `img:`, `c:`, `lab:`, `f/u`, `i:`, `x:`. *Copy for EMR* gives plain text; *Raw edit* keeps the classic `## 1. [active] Name` text format.
- **Meds** — grouped by class, drips first, PRN flagged, home meds not ordered inpatient highlighted.
- **Import** — paste free text from Cerner (the existing export template) or Epic (Recent Labs tables, vitals flowsheets, `BP 120/80 | Pulse 88 | …` lines, I/O summaries, Scheduled/PRN/Continuous meds).

Data stays in the browser's localStorage (same keys as the classic app, which is still at `legacy.html`). Use **Menu → Export backup** regularly.

Parser tests (synthetic data only): `node tests/run.js`
