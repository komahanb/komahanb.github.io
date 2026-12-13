/* Computational Projects 0.5: a catalogue driven by one manifest (projects/data/manifest.js).
   Every control, chip, card label and search alias derives from M.facets and the applications' classification. */
(function () {
  'use strict';
  const M = window.PROJECTS_MANIFEST, RUNS = (window.PROJECTS_RUNS || { runs: [] }).runs;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  if (!M || !Array.isArray(M.applications) || !Array.isArray(M.facets)) { $('gallery').innerHTML = '<p class="empty">The manifest did not load.</p>'; return; }
  const APPS = M.applications, byId = Object.fromEntries(APPS.map(a => [a.id, a]));
  const FACETS = M.facets, F = Object.fromEntries(FACETS.map(f => [f.id, f]));
  const VAL = {}; FACETS.forEach(f => f.values.forEach(v => { VAL[f.id + ':' + v.id] = v; }));
  const label = (fid, vid) => (VAL[fid + ':' + vid] || {}).label || vid;
  const LABI = M.projects || {};
  [['mv', M.manifest_version], ['tv', M.taxonomy_version], ['mv2', M.manifest_version], ['author', LABI.author || LABI.owner], ['author2', LABI.author || LABI.owner],
   ['updated', LABI.reviewed], ['updated2', LABI.reviewed], ['guides-note', M.guides_note]].forEach(([id, v]) => { if ($(id)) $(id).textContent = v || ''; });
  const isPrivate = a => !!(a.external && a.external.access === 'private');
  const PRIV = '<span class="lock">private</span>';
  const extLink = (url, text, priv) => '<a href="' + esc(url) + '" target="_blank" rel="noopener"' + (priv ? ' class="priv" title="Private: opens only for the owner"' : '') + '>' + text + (priv ? ' ' + PRIV : ' ↗') + '</a>';

  // ---------------- text normalization and search ----------------
  // lower case, accents removed, every dash and slash a hyphen, punctuation dropped
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[‐-―−\/]/g, '-').replace(/[^a-z0-9\-\s.]/g, ' ').replace(/\s+/g, ' ').trim();
  // synonym groups from the manifest: each facet value's label and aliases, and each application's aliases
  const groups = [];
  FACETS.forEach(f => f.values.forEach(v => groups.push([v.label, v.title || '', ...(v.aliases || [])].map(norm).filter(Boolean))));
  APPS.forEach(a => groups.push([a.title, ...(a.aliases || [])].map(norm)));
  const variants = term => {
    const out = new Set([term]);
    groups.forEach(g => { if (g.includes(term) || g.includes(term.replace(/-/g, ' ')) || g.includes(term.replace(/ /g, '-'))) g.forEach(x => out.add(x)); });
    out.add(term.replace(/-/g, ' ')); out.add(term.replace(/ /g, '-'));
    return [...out];
  };
  // an application's searchable text: only its own fields, never shared page text
  function hayOf(a) {
    // scope notes and limitations ("not validation", "not global optimality") are not indexed: a negated word is not a capability
    const parts = [a.title, a.scope, ...(a.aliases || []), ...(a.search_terms || []), a.program && a.program.name];
    const c = a.classification || {};
    Object.keys(c).forEach(fid => (c[fid] || []).forEach(vid => { const v = VAL[fid + ':' + vid]; if (v) parts.push(v.label, v.title, ...(v.aliases || [])); }));
    if (a.guide) parts.push(...a.guide.explore, ...a.guide.know);
    (a.evidence_items || []).forEach(e => parts.push(e.text));
    return ' ' + norm(parts.filter(Boolean).join(' | ')) + ' ';
  }
  const HAY = Object.fromEntries(APPS.map(a => [a.id, hayOf(a)]));
  // a query: phrases in quotes stay together; every term must match (through one of its variants)
  const terms = q => (String(q || '').replace(/[\u201c\u201d]/g, '"').match(/"[^"]+"|[^\s"]+/g) || []).map(t => norm(t.replace(/"/g, ''))).filter(Boolean);
  const at = (hay, v) => new RegExp('(^|[\\s|(\\-])' + v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(hay);
  const matchesQuery = (a, q) => terms(q).every(t => variants(t).some(v => at(HAY[a.id], v)));

  // ---------------- filter state ----------------
  const state = { q: '' }; FACETS.forEach(f => { state[f.id] = new Set(); });
  const has = (a, fid, vid) => ((a.classification || {})[fid] || []).includes(vid);
  // within a facet: any selected value (OR); across facets and the query: all (AND)
  function passes(a, skip) {
    if (state.q && !matchesQuery(a, state.q)) return false;
    return FACETS.every(f => f.id === skip || !state[f.id].size || [...state[f.id]].some(v => has(a, f.id, v)));
  }

  // ---------------- controls derived from the manifest ----------------
  function facetBox(f) {
    return '<fieldset class="facet" data-facet="' + esc(f.id) + '"><legend>' + esc(f.label) + '</legend><div class="chips">' +
      f.values.map(v => '<label' + (v.title ? ' title="' + esc(v.title) + '"' : '') + '><input type="checkbox" data-f="' + esc(f.id) + '" value="' + esc(v.id) + '"><span>' + esc(v.label) + '</span> <span class="n" data-n="' + esc(f.id + ':' + v.id) + '"></span></label>').join('') + '</div></fieldset>';
  }
  $('facets-primary').innerHTML = FACETS.filter(f => f.primary).map(facetBox).join('');
  let groupSeen = {};
  $('facets-more').innerHTML = FACETS.filter(f => !f.primary).map(f => { let h = ''; if (f.group && !groupSeen[f.group]) { groupSeen[f.group] = 1; h = '<p class="group-h">' + esc(f.group) + '</p>'; } return h + facetBox(f); }).join('');
  document.querySelectorAll('input[data-f]').forEach(c => c.addEventListener('change', () => { (c.checked ? state[c.dataset.f].add(c.value) : state[c.dataset.f].delete(c.value)); update(); }));
  $('q').addEventListener('input', () => { state.q = $('q').value; update(); });

  // ---------------- cards ----------------
  const STATUS = { available: '', 'recorded-only': 'Recorded results · live connector installation pending', 'pending-interface': 'Program exists; web interface pending', unavailable: 'Unavailable' };
  const metaRow = (a, fids) => fids.map(fid => {
    const c = (a.classification || {})[fid] || [], nd = (a.not_documented || []).includes(fid), ne = (a.not_established || []).includes(fid);
    if (!c.length && !nd && !ne) return '';
    return '<div><dt>' + esc(F[fid].label) + '</dt><dd>' + (c.length ? c.map(v => esc(label(fid, v)) + (a.notes && a.notes[v] ? ' <span class="hint">(' + esc(a.notes[v]) + ')</span>' : '')).join(', ') :
      '<span class="hint">' + (ne ? 'none established in the recorded material' : 'not documented') + '</span>') + '</dd></div>';
  }).join('');
  function card(a) {
    const off = a.status !== 'available', c = a.cover, priv = isPrivate(a), ex = a.external;
        const fig = c
      ? '<figure><div class="pic">' + (c.video
          // a recorded animation: muted and looped, played while the card is in view; the poster is its first frame
          ? '<video src="' + esc(c.video) + '" poster="' + esc(c.poster || c.file) + '" width="' + c.width + '" height="' + c.height + '" muted loop playsinline preload="none" aria-label="' + esc(c.alt) + '"></video>'
          : '<img src="' + esc(c.file) + '" width="' + c.width + '" height="' + c.height + '" alt="' + esc(c.alt) + '" loading="lazy" decoding="async">') + '</div>' +
        '<figcaption><span class="kind' + (c.kind === 'Program output' ? '' : ' rec') + '">' + esc(c.kind) + '</span>' + esc(c.caption) +
        '<details class="prov"><summary>How this ' + (c.video ? 'animation' : 'picture') + ' was made</summary><dl>' +
        [['Application', extLink(c.provenance.source_artifact, esc(a.title), priv)], ['View', esc(c.provenance.view)], ['Data', esc(c.provenance.data)],
         ['Captured', esc(c.provenance.captured)], ['Method', esc(c.provenance.method)]].map(([k, v]) => '<dt>' + k + '</dt><dd>' + v + '</dd>').join('') + '</dl></details></figcaption></figure>'
      : '<figure><div class="pending" role="img" aria-label="' + esc(a.cover_pending || 'No cover') + '">' + esc(a.cover_pending || 'No cover') + '</div></figure>';
    const ev = (a.evidence_items || []).length
      ? '<details class="sec"><summary>Evidence and sources</summary><ul class="ev">' + a.evidence_items.map(e => '<li><b>' + esc(label('evidence', e.value)) + '.</b> ' + esc(e.text) + ' ' + extLink(e.source, 'Source', e.source_access === 'private') + '<br><span class="hint">Scope: ' + esc(e.limit) + '</span></li>').join('') + '</ul></details>'
      : '<p class="hint">No numerical evidence (convergence, derivative check, residual) is recorded for this application.</p>';
    const comp = a.companion ? '<p class="hint">' + (a.companion.access === 'private' ? 'Private companion, owner access only: ' : 'Companion: ') + extLink(a.companion.url, esc(a.companion.label), a.companion.access === 'private') + (a.companion.note ? '. ' + esc(a.companion.note) : '') + '</p>' : '';
    const guide = a.guide ? '<details class="sec"><summary>Study guide</summary><div class="guide2"><div><b>What you can explore</b><ul>' + a.guide.explore.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></div><div><b>What you should know</b><ul>' + a.guide.know.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></div></div>' + comp + '</details>' : '';
    const secs = (a.sections || []).length && ex ? '<details class="sec"><summary>Sections of the application' + (priv ? ' (private)' : '') + '</summary>' + (priv ? '<p class="hint">These links open only for the owner.</p>' : '') + '<ul>' +
      a.sections.map(x => '<li>' + extLink(ex.url + x.anchor, esc(x.label), priv) + '</li>').join('') + '</ul></details>' : '';
    const live = ((a.classification || {}).availability || []).includes('live');
    const run = !ex ? '' : priv
      ? '<p class="access"><span class="lock">private</span> The application page opens only for the owner. This card is the public preview: its picture, evidence and recorded data come from that page.' + (a.unavailable_reason ? ' ' + esc(a.unavailable_reason) : '') + '</p>'
      : '<div class="cta-row"><a class="cta" href="' + esc(ex.url) + '" target="_blank" rel="noopener">Open the application ↗</a><span class="hint">Its recorded results open as they are. ' +
        (live ? 'Running it needs the owner\'s solver service.' : a.status === 'recorded-only' && a.unavailable_reason ? a.unavailable_reason : 'It has no live runs.') + '</span></div>';
    return '<article class="app' + (off ? ' unavailable' : '') + '" role="listitem" id="app-' + esc(a.id) + '" data-id="' + esc(a.id) + '" aria-labelledby="h-' + esc(a.id) + '" tabindex="-1">' + fig +
      '<div class="body"><span class="sys">' + esc(((a.classification || {}).physics || []).map(v => label('physics', v)).join(' · ')) + '</span>' +
      '<h3 id="h-' + esc(a.id) + '">' + esc(a.title) + '</h3>' +
      (off ? '<span class="status off">' + esc(STATUS[a.status] || a.status) + '</span>' : '') +
      '<p>' + esc(a.scope) + '</p>' +
      '<dl class="meta">' + metaRow(a, ['goal', 'model', 'space', 'time', 'derivatives', 'design-type', 'evidence']) + '</dl>' +
      (a.verification_note ? '<p class="hint">' + esc(a.verification_note) + '</p>' : '') +
      (a.limitation ? '<p class="hint"><b>Limitation.</b> ' + esc(a.limitation.text) + ' ' + extLink(a.limitation.source, 'Source', priv) + '</p>' : '') +
      run + guide + ev + secs + '</div></article>';
  }
  $('gallery').innerHTML = APPS.map(card).join('');
  // the recorded animations play while their card is in view, and stay on their poster where motion is reduced
  (() => {
    const videos = [...$('gallery').querySelectorAll('video')];
    const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still) { videos.forEach(v => { v.controls = true; }); return; }
    if (!('IntersectionObserver' in window)) { videos.forEach(v => { v.preload = 'auto'; v.autoplay = true; v.play().catch(() => {}); }); return; }
    const seen = new IntersectionObserver(es => es.forEach(e => {
      const v = e.target;
      if (e.isIntersecting) { v.preload = 'auto'; v.play().catch(() => { v.controls = true; }); } else v.pause();
    }), { threshold: 0.25 });
    videos.forEach(v => seen.observe(v));
  })();

  // ---------------- update: cards, counts, chips, glossary matches ----------------
  function update(announce) {
    let n = 0;
    APPS.forEach(a => { const ok = passes(a); $('app-' + a.id).hidden = !ok; if (ok) n++; });
    // the count beside each option: applications shown if that option were added to its facet
    FACETS.forEach(f => f.values.forEach(v => {
      const k = APPS.filter(a => passes(a, f.id) && has(a, f.id, v.id)).length;
      const el = document.querySelector('[data-n="' + f.id + ':' + v.id + '"]'); if (el) el.textContent = '(' + k + ')';
    }));
    const active = [];
    if (state.q.trim()) active.push(['q', '', 'Search: “' + state.q.trim() + '”']);
    FACETS.forEach(f => state[f.id].forEach(v => active.push([f.id, v, f.label + ': ' + label(f.id, v)])));
    $('chips').innerHTML = active.map(([f, v, t]) => '<button type="button" class="chip-x" data-f="' + esc(f) + '" data-v="' + esc(v) + '" aria-label="Remove filter ' + esc(t) + '">' + esc(t) + ' <span aria-hidden="true">×</span></button>').join('') +
      (active.length ? '<button type="button" class="linkish" id="clear-all">Clear all</button>' : '');
    $('count').textContent = n + ' of ' + APPS.length + ' applications shown';
    $('empty').hidden = n > 0;
    // concepts: the glossary entries the query names (definitions, not application support)
    const qs = terms(state.q);
    const hits = qs.length ? M.glossary.filter(g => qs.some(t => t.length > 1 && at(' ' + norm(g.term + ' ' + g.id) + ' ', t))) : [];
    $('concepts').innerHTML = hits.length ? '<p class="hint">Concepts named in your search (definitions only; they say nothing about which application implements them):</p><dl>' + hits.map(g => '<dt>' + esc(g.term) + '</dt><dd>' + esc(g.def) + '</dd>').join('') + '</dl>' : '';
    $('concepts').hidden = !hits.length;
  }
  $('chips').addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.id === 'clear-all') clearAll();
    else if (b.dataset.f === 'q') { state.q = ''; $('q').value = ''; }
    else { state[b.dataset.f].delete(b.dataset.v); const c = document.querySelector('input[data-f="' + b.dataset.f + '"][value="' + b.dataset.v + '"]'); if (c) c.checked = false; }
    update(); $('q').focus();
  });
  function clearAll() { state.q = ''; $('q').value = ''; FACETS.forEach(f => state[f.id].clear()); document.querySelectorAll('input[data-f]').forEach(c => { c.checked = false; }); update(); }
  $('reset').addEventListener('click', () => { clearAll(); $('q').focus(); });
  function setFilter(sel) {
    clearAll();
    Object.entries(sel || {}).forEach(([fid, vals]) => vals.forEach(v => { state[fid].add(v); const c = document.querySelector('input[data-f="' + fid + '"][value="' + v + '"]'); if (c) c.checked = true; }));
    if (Object.keys(sel || {}).some(fid => !F[fid].primary)) $('more').open = true;
    update();
  }

  // ---------------- guides ----------------
  $('guides').innerHTML = M.guides.map(g => '<details class="guide" id="guide-' + esc(g.id) + '"><summary><b>' + esc(g.title) + '</b> <span>' + esc(g.question) + '</span></summary><ol>' +
    g.steps.map(s => '<li><a href="#app-' + esc(s.app) + '" data-go="' + esc(s.app) + '">' + esc(byId[s.app].title) + '</a>: ' + esc(s.concept) + '<br><span class="hint">Before you start: ' + esc(s.prereq) + '.</span><br><span class="q">' + esc(s.observe) + '</span></li>').join('') +
    '</ol><button type="button" data-guide="' + esc(g.id) + '">Show these applications</button></details>').join('');
  $('guides').addEventListener('click', ev => {
    const b = ev.target.closest('[data-guide]'), a = ev.target.closest('a[data-go]');
    if (b) {
      const g = M.guides.find(x => x.id === b.dataset.guide), ids = g.steps.map(s => s.app);
      setFilter(g.filter);
      $('status').textContent = 'Filtered by the ' + g.title + ' route: ' + ids.map(i => byId[i].title).join(', ') + '.';
      $('applications').scrollIntoView();
    }
    if (a) { ev.preventDefault(); const id = a.dataset.go; if ($('app-' + id).hidden) clearAll(); const el = $('app-' + id); el.scrollIntoView(); el.focus({ preventScroll: true }); }
  });

  // ---------------- glossary ----------------
  $('glossary').innerHTML = M.glossary.map(g => '<div id="g-' + esc(g.id) + '"><dt>' + esc(g.term) + '</dt><dd>' + esc(g.def) + '</dd></div>').join('');

  // ---------------- versions, dates and access ----------------
  const ACCESS = { public: 'public', 'public-link': 'public link', private: 'private (owner only)' };
  $('prov').querySelector('tbody').innerHTML = APPS.map(a => '<tr><td>' + esc(a.title) + '</td><td>' + (a.cover ? esc(a.cover.provenance.captured) : '—') + '</td><td>' +
    (a.external ? esc(a.external.reviewed) : '—') + '</td><td>' + esc(a.external ? ACCESS[a.external.access] || a.external.access : '—') + '</td></tr>').join('');
  update();

  // ---------------- runs ----------------
  const KIND = { 'embedded-example': 'Embedded example', 'service-run-reference': 'Service run reference', 'recorded-executable-output': 'Recorded executable output', 'recorded-solver-output': 'Recorded solver output' };
  $('run-app').insertAdjacentHTML('beforeend', APPS.filter(a => RUNS.some(r => r.application_id === a.id)).map(a => '<option value="' + esc(a.id) + '">' + esc(a.title) + '</option>').join(''));
  const findRun = (app, id) => RUNS.find(r => r.application_id === app && r.run_id === id) || null;
  function resultRef(r) {
    const a = byId[r.application_id];
    return r.results.map(x => x.kind === 'embedded' ? 'in the ' + (a && a.external ? extLink(a.external.url, 'application page', isPrivate(a)) : 'application page')
      : x.kind === 'service' ? 'on the owner\'s service, not hosted' : x.kind === 'file' && x.hosted ? '<a href="' + esc(x.path) + '">' + esc(x.path) + '</a>' : esc(x.path || x.location || x.kind)).join('; ');
  }
  function runRows() {
    const app = $('run-app').value, list = RUNS.filter(r => !app || r.application_id === app);
    $('run-table').querySelector('tbody').innerHTML = list.map(r => '<tr><td>' + esc((byId[r.application_id] || {}).title || r.application_id) + '</td><td><button type="button" class="linkish" data-app="' + esc(r.application_id) + '" data-run="' + esc(r.run_id) + '" aria-label="Show run ' + esc(r.run_id) + ' of ' + esc((byId[r.application_id] || {}).title) + '"><code>' + esc(r.run_id) + '</code></button></td><td>' +
      esc(KIND[r.record_kind] || r.record_kind) + '</td><td>' + esc(r.status) + '</td><td>' + esc(r.discretization || '—') + '</td><td>' + resultRef(r) + '</td></tr>').join('');
    $('run-table').hidden = !list.length; $('run-empty').hidden = !!list.length;
  }
  function showRun(r, focus) {
    const ul = l => '<ul>' + (l || []).map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>';
    $('run-detail').innerHTML = r ? '<h3>Run <code>' + esc(r.run_id) + '</code> of ' + esc((byId[r.application_id] || {}).title) + '</h3>' +
      '<p><span class="kind rec">' + esc(KIND[r.record_kind] || r.record_kind) + '</span>' + esc(r.title || '') + '</p><p>' + esc(r.summary || '') + '</p>' +
      '<dl class="meta run-meta"><div><dt>Configuration</dt><dd>' + esc(r.configuration.format) + '</dd></div><div><dt>Results</dt><dd>' + resultRef(r) + '</dd></div><div><dt>Observed</dt><dd>' + esc(r.provenance.observed) + ' · ' + esc(r.provenance.source) + '</dd></div></dl>' +
      '<div class="guide2"><div><b>Recorded</b>' + ul(r.recorded) + '</div><div><b>Missing</b>' + ul(r.missing) + '</div></div>' +
      '<details class="sec"><summary>The record as JSON</summary><pre class="mono json">' + esc(JSON.stringify(r, null, 2)) + '</pre></details>' : '';
    if (r && focus) $('run-detail').focus();
  }
  $('run-app').addEventListener('change', () => { runRows(); showRun(null); $('lk-msg').textContent = ''; });
  $('run-table').addEventListener('click', ev => { const b = ev.target.closest('button[data-run]'); if (b) showRun(findRun(b.dataset.app, b.dataset.run), true); });
  $('lookup').addEventListener('submit', ev => {
    ev.preventDefault();
    const app = $('run-app').value, id = $('lk-id').value.trim();
    if (!app) { $('lk-msg').textContent = 'Choose an application first: a run id is only unique within its application.'; $('lk-msg').className = 'msg bad'; return; }
    if (!id) { $('lk-msg').textContent = 'Type a run id.'; $('lk-msg').className = 'msg bad'; return; }
    const r = findRun(app, id);
    $('lk-msg').className = r ? 'msg' : 'msg bad';
    $('lk-msg').textContent = r ? '' : 'No catalogued run "' + id + '" for ' + byId[app].title + '. A lookup finds only the records catalogued here, not the service\'s history.';
    showRun(r, !!r);
  });
  runRows();

  // ---------------- studies: browser-local experiment plans ----------------
  const STORE = 'projects-studies-v1';
  const storageOK = (() => { try { localStorage.setItem('projects-probe', '1'); localStorage.removeItem('projects-probe'); return true; } catch (e) { return false; } })();
  const store = {
    read() { try { const v = JSON.parse(localStorage.getItem(STORE) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } },
    write(v) { try { localStorage.setItem(STORE, JSON.stringify(v)); return true; } catch (e) { return false; } }
  };
  const TL = M.study_type_labels || {}, tlabel = t => TL[t] || t;
  const studiable = a => !!a && (a.status === 'available' || a.status === 'recorded-only');
  const readOnly = a => !!a && a.status === 'recorded-only';
  const STUDY_APPS = APPS.filter(studiable);
  const nowIso = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const newId = app => app + '-' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
  const say = (id, text, bad, html) => { const m = $(id); m.className = 'msg' + (bad ? ' bad' : ''); if (html) m.innerHTML = html; else m.textContent = text; };
  $('st-app').innerHTML = STUDY_APPS.map(a => '<option value="' + esc(a.id) + '">' + esc(a.title) + (readOnly(a) ? ' (recorded only: read-only inspection)' : '') + '</option>').join('');
  function types() {
    const a = byId[$('st-app').value], ro = readOnly(a);
    $('st-type').innerHTML = a.study_types.map(t => '<option value="' + esc(t) + '">' + esc(tlabel(t)) + '</option>').join('');
    $('st-config').readOnly = ro;
    if (ro) $('st-config').value = '{}';
    $('st-config-hint').textContent = ro
      ? 'This application has no live execution: a study of it inspects the recorded run, so its configuration stays empty.'
      : 'Not checked against the program here. The application checks the entries when a run is started there.';
  }
  $('st-app').addEventListener('change', types); types();
  const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
  // validates against schemas/study.schema.json (the subset this page needs); returns a list of problems
  function validateStudy(s) {
    const p = [];
    if (!s || typeof s !== 'object' || Array.isArray(s)) return ['not an object'];
    const allowed = ['contract', 'study_id', 'application_id', 'study_type', 'question', 'configuration', 'run_refs', 'notes', 'created', 'updated', 'storage'];
    Object.keys(s).forEach(k => { if (!allowed.includes(k)) p.push('unknown field "' + k + '"'); });
    if (s.contract !== 'study/0.1.0') p.push('contract must be "study/0.1.0"');
    if (typeof s.study_id !== 'string' || !/^[a-z0-9][a-z0-9-]{2,63}$/.test(s.study_id)) p.push('study_id: 3–64 lower-case letters, digits or hyphens');
    const a = byId[s.application_id];
    if (!studiable(a)) p.push('application_id must name an application in this catalogue');
    else if (!a.study_types.includes(s.study_type)) p.push('study type must be one of: ' + a.study_types.map(tlabel).join('; '));
    if (typeof s.question !== 'string' || s.question.trim().length < 3 || s.question.length > 2000) p.push('question: 3 to 2000 characters');
    if (!s.configuration || typeof s.configuration !== 'object' || Array.isArray(s.configuration)) p.push('configuration must be a JSON object, such as {}');
    else if (JSON.stringify(s.configuration).length > 100000) p.push('configuration larger than 100 kB');
    else if (readOnly(a) && Object.keys(s.configuration).length) p.push('configuration must be empty for a recorded-only application');
    if (s.run_refs !== undefined && (!Array.isArray(s.run_refs) || s.run_refs.length > 200 || s.run_refs.some(r => !r || typeof r.application_id !== 'string' || typeof r.run_id !== 'string'))) p.push('run_refs: a list of {application_id, run_id}');
    if (s.notes !== undefined && (typeof s.notes !== 'string' || s.notes.length > 5000)) p.push('notes: text up to 5000 characters');
    if (typeof s.created !== 'string' || !ISO.test(s.created)) p.push('created: an ISO 8601 UTC time');
    if (s.updated !== undefined && (typeof s.updated !== 'string' || !ISO.test(s.updated))) p.push('updated: an ISO 8601 UTC time');
    if (!['browser-local', 'repository'].includes(s.storage)) p.push('storage: browser-local or repository');
    return p;
  }
  window.ProjectsContracts = { validateStudy, findRun };
  const exportText = () => JSON.stringify({ contract: 'studies/0.1.0', exported: nowIso(), note: 'Experiment plans saved in a browser; not submitted runs and not validated against any program.', studies: store.read() }, null, 2);
  function listStudies() {
    const list = store.read();
    $('st-list').innerHTML = !storageOK ? '<p class="empty">This browser view does not allow local storage, so studies cannot be saved here. Use Copy JSON on a study you type, or open the page in a normal browser tab.</p>'
      : list.length ? '<div class="scroll"><table><caption class="sr">Studies saved in this browser</caption><thead><tr><th scope="col">Question</th><th scope="col">Application</th><th scope="col">Study type</th><th scope="col">Created</th><th scope="col"><span class="sr">Actions</span></th></tr></thead><tbody>' +
      list.map((s, i) => '<tr><td>' + esc(s.question) + '<br><code class="hint">' + esc(s.study_id) + '</code></td><td>' + esc((byId[s.application_id] || {}).title || s.application_id) + '</td><td>' + esc(tlabel(s.study_type)) + '</td><td>' + esc(String(s.created || '').replace('T', ' ').replace('Z', ' UTC')) +
        '</td><td class="acts"><button type="button" data-dup="' + i + '" aria-label="Duplicate study ' + esc(s.study_id) + '">Duplicate</button> <button type="button" data-del="' + i + '" class="danger" aria-label="Delete study ' + esc(s.study_id) + '">Delete</button></td></tr>').join('') + '</tbody></table></div>'
      : '<p class="empty">No studies saved in this browser yet. Fill in the form above to save one.</p>';
    $('st-out').value = exportText();
    ['st-download', 'st-copy', 'st-clear'].forEach(id => { $(id).disabled = !storageOK || !list.length; });
  }
  // undo for destructive actions: the removed studies come back in place
  let undo = null;
  function offerUndo(text, removed) {
    undo = removed;
    say('st-io', '', false, esc(text) + ' <button type="button" id="st-undo">Undo</button>');
    $('st-undo').addEventListener('click', () => {
      if (!undo) return;
      const cur = store.read(), ids = new Set(cur.map(s => s.application_id + '/' + s.study_id));
      const back = undo.filter(s => !ids.has(s.application_id + '/' + s.study_id));
      if (!store.write(back.concat(cur))) { say('st-io', 'Could not restore: local storage refused the write.', true); return; }
      undo = null; listStudies(); say('st-io', 'Restored ' + back.length + (back.length === 1 ? ' study.' : ' studies.'));
    });
    $('st-undo').focus();
  }
  $('st-list').addEventListener('click', ev => {
    const d = ev.target.closest('[data-del]'), u = ev.target.closest('[data-dup]');
    const l = store.read();
    if (d) {
      const [gone] = l.splice(+d.dataset.del, 1);
      if (!gone || !store.write(l)) { say('st-io', 'Not deleted: local storage refused the write.', true); return; }
      listStudies(); offerUndo('Deleted “' + gone.question.slice(0, 60) + (gone.question.length > 60 ? '…' : '') + '”.', [gone]);
    }
    if (u) {
      const src = l[+u.dataset.dup]; if (!src) return;
      const copy = Object.assign({}, src, { study_id: newId(src.application_id), created: nowIso(), storage: 'browser-local' }); delete copy.updated;
      l.push(copy);
      if (!store.write(l)) { say('st-io', 'Not duplicated: local storage refused the write.', true); return; }
      listStudies(); say('st-io', 'Duplicated as ' + copy.study_id + '.');
    }
  });
  $('study-form').addEventListener('submit', ev => {
    ev.preventDefault();
    let cfg;
    try { cfg = JSON.parse($('st-config').value.trim() || '{}'); } catch (e) { say('st-msg', 'Not saved: the configuration is not valid JSON (' + e.message + ').', true); return; }
    const app = $('st-app').value;
    const s = { contract: 'study/0.1.0', study_id: newId(app), application_id: app, study_type: $('st-type').value, question: $('st-question').value.trim(), configuration: cfg, run_refs: [], created: nowIso(), storage: 'browser-local' };
    const p = validateStudy(s);
    if (p.length) { say('st-msg', 'Not saved: ' + p.join('; ') + '.', true); return; }
    if (!storageOK) { say('st-msg', 'Not saved: this browser view does not allow local storage.', true); return; }
    const l = store.read(); l.push(s);
    if (!store.write(l)) { say('st-msg', 'Not saved: local storage refused the write (it may be full or blocked).', true); return; }
    say('st-msg', 'Saved in this browser as an experiment plan (' + s.study_id + '). Nothing was run.');
    listStudies();
  });
  $('st-download').addEventListener('click', () => {
    const blob = new Blob([exportText()], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'projects-studies.json';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    say('st-io', 'Download started: projects-studies.json. If your viewer blocks downloads, use Copy JSON.');
  });
  async function copyJson() {
    const text = exportText();
    try { await navigator.clipboard.writeText(text); say('st-io', 'Copied the studies as JSON to the clipboard.'); return true; }
    catch (e) {
      const t = $('st-out'); t.value = text; t.closest('details').open = true; t.focus(); t.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      say('st-io', ok ? 'Copied the studies as JSON to the clipboard.' : 'The clipboard is blocked here; the JSON is selected below for you to copy.', !ok);
      return ok;
    }
  }
  $('st-copy').addEventListener('click', copyJson);
  $('st-import-label').addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); $('st-import').click(); } });
  $('st-import').addEventListener('change', async ev => {
    const f = ev.target.files && ev.target.files[0]; ev.target.value = '';
    if (!f) return;
    if (!storageOK) { say('st-io', 'Refused: this browser view does not allow local storage.', true); return; }
    if (f.size > 2e6) { say('st-io', 'Refused: file larger than 2 MB.', true); return; }
    let data;
    try { data = JSON.parse(await f.text()); } catch (e) { say('st-io', 'Refused: the file is not valid JSON.', true); return; }
    const list = Array.isArray(data) ? data : data && Array.isArray(data.studies) ? data.studies : null;
    if (!list) { say('st-io', 'Refused: expected {"studies": [...]} or a list of studies.', true); return; }
    const ok = [], bad = [];
    list.forEach((s, i) => { const p = validateStudy(s); if (p.length) bad.push('#' + (i + 1) + ': ' + p[0]); else ok.push(Object.assign({}, s, { storage: 'browser-local' })); });
    const cur = store.read(), ids = new Set(cur.map(s => s.application_id + '/' + s.study_id));
    const fresh = ok.filter(s => !ids.has(s.application_id + '/' + s.study_id));
    if (fresh.length && !store.write(cur.concat(fresh))) { say('st-io', 'Not imported: local storage refused the write.', true); return; }
    say('st-io', 'Imported ' + fresh.length + ', skipped ' + (ok.length - fresh.length) + ' already present, refused ' + bad.length + (bad.length ? ' (' + bad.slice(0, 3).join('; ') + ')' : '') + '.', bad.length > 0);
    listStudies();
  });
  // deleting everything asks first, offers a download, and can be undone
  $('st-clear').addEventListener('click', () => {
    const n = store.read().length; if (!n) return;
    const box = $('st-confirm'); box.hidden = false;
    box.innerHTML = '<p><b>Delete ' + (n === 1 ? 'the 1 study' : 'all ' + n + ' studies') + ' stored in this browser?</b> Download a copy first if you want to keep them.</p><div class="bar"><button type="button" id="cf-dl">Download JSON first</button> <button type="button" class="danger" id="cf-yes">Delete ' + n + (n === 1 ? ' study' : ' studies') + '</button> <button type="button" id="cf-no">Cancel</button></div>';
    $('cf-no').focus();
    $('cf-dl').addEventListener('click', () => $('st-download').click());
    $('cf-no').addEventListener('click', () => { box.hidden = true; box.innerHTML = ''; $('st-clear').focus(); });
    $('cf-yes').addEventListener('click', () => {
      const all = store.read();
      if (!store.write([])) { say('st-io', 'Not deleted: local storage refused the write.', true); return; }
      box.hidden = true; box.innerHTML = ''; listStudies(); offerUndo('Deleted all ' + all.length + (all.length === 1 ? ' study.' : ' studies.'), all);
    });
  });
  listStudies();

})();
