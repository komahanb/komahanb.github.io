/* The parts the cantilever and the stem pages share: the formatting of numbers, the equations typeset
   from their LaTeX, the setup panel built from the entries the program declares, the run through the
   solver service, and the line chart. Each page passes its own drawings to these. */
(function () {
  'use strict';
  const B = window.Bench = {};
  const $ = B.$ = id => document.getElementById(id);
  B.esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ok = v => v !== null && v !== undefined && isFinite(v);
  B.sig = (v, n) => ok(v) ? Number((+v).toPrecision(n || 4)).toString() : '—';
  B.sci = (v, n) => ok(v) ? (+v).toExponential(n === undefined ? 2 : n) : '—';
  B.fmt = v => !ok(v) ? '—' : (v !== 0 && (Math.abs(v) < 1e-3 || Math.abs(v) >= 1e6)) ? B.sci(v, 3) : B.sig(v, 6);
  B.duration = s => s < 90 ? Math.round(s) + ' s' : s < 5400 ? Math.round(s / 60) + ' min' : B.sig(s / 3600, 2) + ' h';
  B.token = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  // a small store in the viewer's browser for the setup typed, which may be absent
  B.store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* no storage in this view */ } },
  };

  // ---------------------------------------------------------------- equations
  // An element with data-tex is typeset by KaTeX, displayed where it has the class eq and inline
  // elsewhere. Where KaTeX is absent or one expression fails, the element keeps the text written in it.
  B.typeset = function (root) {
    if (!window.katex || typeof window.katex.render !== 'function') return;
    (root || document).querySelectorAll('[data-tex]').forEach(el => {
      if (el.dataset.typeset) return;
      const out = document.createElement('span');
      try { window.katex.render(el.dataset.tex, out, { displayMode: el.classList.contains('eq'), throwOnError: true }); }
      catch (e) { return; }
      el.textContent = '';
      el.appendChild(out);
      el.dataset.typeset = '1';
    });
  };
  B.tex = (t, fallback) => '<span class="m" data-tex="' + B.esc(t) + '">' + B.esc(fallback || t) + '</span>';

  // ---------------------------------------------------------------- the entries
  // applies: "analysis=margin" states the choice of another entry under which alone an entry applies
  B.applies = (e, setup) => {
    if (!e.applies) return true;
    const k = e.applies.indexOf('=');
    return String(setup[e.applies.slice(0, k)]) === e.applies.slice(k + 1);
  };
  B.boundsText = e => {
    if (e.kind === 'choice') return e.choices.join(' | ');
    const lo = 'low' in e ? (e.open_low ? '(' : '[') + B.sig(e.low, 4) : '(−∞';
    const hi = 'high' in e ? B.sig(e.high, 4) + (e.open_high ? ')' : ']') : '∞)';
    return lo + ', ' + hi + (e.kind === 'integer' && e.step > 1 ? ', step ' + e.step : e.kind === 'integer' ? ', whole' : '');
  };
  // the reason a value is refused, as the service refuses it, or '' where it is taken
  B.reason = (e, v, most) => {
    if (e.kind === 'choice') return e.choices.includes(v) ? '' : 'one of ' + e.choices.join(', ');
    if (typeof v !== 'number' || !isFinite(v)) return 'a finite number';
    if (e.kind === 'integer') {
      if (!Number.isInteger(v)) return 'a whole number';
      if ('low' in e && (v - e.low) % e.step) return B.sig(e.low, 4) + ' plus a multiple of ' + e.step;
    }
    if ('low' in e && (v < e.low || (e.open_low && v === e.low))) return (e.open_low ? 'a number above ' : 'at least ') + B.sig(e.low, 4);
    if ('high' in e && (v > e.high || (e.open_high && v === e.high))) return (e.open_high ? 'a number below ' : 'at most ') + B.sig(e.high, 4);
    if (most && e.name in most && v > most[e.name]) return 'at most ' + most[e.name] + ' on the service';
    return '';
  };

  /* The panel: one fieldset for each group of the entries, in the page's order, each with the page's
     schematic of what its entries set at its top. A choice is a row of buttons, one pressed; a number
     is an input with its bounds. cfg: holder, schema, groups [[name, title]], schematic {group: fn(svg
     holder, setup)}, captions {group: text}, storeKey, onChange(setup, problems). */
  B.panel = function (cfg) {
    const P = { setup: {}, schema: cfg.schema, most: null };
    function build() {
      const remembered = B.store.get(cfg.storeKey) || {};
      P.setup = {};
      P.schema.entries.forEach(e => {
        const v = remembered[e.name];
        P.setup[e.name] = v !== undefined && !B.reason(e, v, P.most) ? v : e.default;
      });
      const holder = cfg.holder;
      holder.innerHTML = '';
      const order = cfg.groups.map(g => g[0]);
      const titles = Object.fromEntries(cfg.groups);
      order.concat([...new Set(P.schema.entries.map(e => e.group))].filter(g => !order.includes(g))).forEach(g => {
        const entries = P.schema.entries.filter(e => e.group === g);
        if (!entries.length) return;
        const fs = document.createElement('fieldset');
        fs.innerHTML = '<legend>' + B.esc(titles[g] || g) + '</legend>';
        if (cfg.schematic[g]) fs.insertAdjacentHTML('beforeend', '<figure class="schematic" data-group="' + g + '"><div class="sch-holder"></div>' +
          '<figcaption>' + (cfg.captions[g] || '') + '</figcaption></figure>');
        entries.forEach(e => {
          const div = document.createElement('div');
          div.className = 'entry';
          div.dataset.name = e.name;
          const id = cfg.storeKey + '-' + e.name;
          let control;
          if (e.kind === 'choice') {
            control = '<div class="axis" role="group" aria-labelledby="' + id + '-l">' + e.choices.map(c =>
              '<button type="button" data-v="' + B.esc(c) + '">' + B.esc(c) + '</button>').join('') + '</div>';
          } else {
            control = '<input id="' + id + '" type="number" inputmode="decimal" step="' + (e.kind === 'integer' ? e.step || 1 : 'any') + '">';
          }
          div.innerHTML = '<label id="' + id + '-l" for="' + id + '"><span>' + B.esc(e.name) + '</span><span class="bounds">' + B.esc(B.boundsText(e)) + '</span></label>' +
            control + '<span class="meaning">' + B.esc(e.meaning) + '</span><span class="reason" hidden></span>';
          if (e.kind === 'choice') {
            div.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { P.setup[e.name] = b.dataset.v; changed(); }));
          } else {
            const input = div.querySelector('input');
            input.value = P.setup[e.name];
            input.addEventListener('input', () => { P.setup[e.name] = input.value === '' ? NaN : Number(input.value); changed(); });
          }
          fs.appendChild(div);
        });
        holder.appendChild(fs);
      });
      changed();
    }
    P.problems = () => P.schema.entries.filter(e => B.applies(e, P.setup)).map(e => [e, B.reason(e, P.setup[e.name], P.most)]).filter(([, r]) => r);
    P.given = () => { const g = {}; P.schema.entries.filter(e => B.applies(e, P.setup)).forEach(e => { g[e.name] = P.setup[e.name]; }); return g; };
    function changed() {
      const bad = new Map(P.problems().map(([e, r]) => [e.name, r]));
      cfg.holder.querySelectorAll('.entry').forEach(div => {
        const e = P.schema.entries.find(x => x.name === div.dataset.name);
        if (!e) return;
        div.hidden = !B.applies(e, P.setup);
        const r = bad.get(e.name) || '';
        const input = div.querySelector('input');
        if (input) input.classList.toggle('bad', !!r);
        div.querySelectorAll('.axis button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === P.setup[e.name])));
        const span = div.querySelector('.reason');
        span.hidden = !r;
        span.textContent = r ? 'Takes ' + r + '.' : '';
      });
      cfg.holder.querySelectorAll('figure.schematic').forEach(f => {
        const g = f.dataset.group;
        try { cfg.schematic[g](f.querySelector('.sch-holder'), P.setup); } catch (err) { /* a drawing of an unfinished value */ }
      });
      if (!bad.size) B.store.set(cfg.storeKey, P.setup);
      if (cfg.onChange) cfg.onChange(P.setup, P.problems());
    }
    P.build = build;
    P.reset = () => { B.store.set(cfg.storeKey, {}); build(); };
    P.setSchema = (schema, most) => { P.schema = schema; P.most = most || null; build(); };
    return P;
  };

  // ---------------------------------------------------------------- the solver service
  const STATES = {
    finished: 'The run finished.', failed: 'The program ended with an error.', stopped: 'The run was stopped.',
    'timed out': 'The run reached the service\'s time limit and was stopped.',
    interrupted: 'The service was restarted during the run, and the run was ended.',
  };
  B.failure = function (e, server) {
    const code = e && e.code, message = (e && e.message) || '';
    const reconnect = 'Reconnect ' + server + ' in the service settings, so that its tools are read again; the tools program_setup and start_program_run were added on 11 November.';
    if (/unknown tool|tool not found|not found.*tool|no such tool|program_setup|start_program_run/i.test(message) && code !== 'tool_error') return reconnect;
    const text = {
      server_not_connected: 'Add a connector named ' + server + ' in the service settings, with the URL the service prints.',
      server_not_found: 'The ' + server + ' service no longer exists. Add it again in the service settings.',
      needs_reauth: 'Reconnect ' + server + ' in the service settings.',
      selection_required: 'Several connectors are named ' + server + '. Choose one when the choice is offered.',
      not_in_manifest: 'The ' + server + ' service is turned off for this page.',
      tool_not_found: reconnect, unknown_tool: reconnect,
      blocked_by_policy: 'Your organization\'s policy blocks the ' + server + ' service.',
      approval_required: 'Running needs your approval for the ' + server + ' service. Press Run to give it.',
      server_unavailable: 'The service does not respond. Start it, and its tunnel, on the machine.',
      tool_error: 'The service refused: ' + message.replace(/^Error executing tool \w+: /, ''),
    }[code];
    return text || 'The solver service failed (' + (code || 'unknown') + (message ? ': ' + message.slice(0, 160) : '') + '). ' + reconnect;
  };
  const fatal = e => ['needs_reauth', 'server_not_connected', 'server_not_found', 'selection_required', 'not_in_manifest',
    'blocked_by_policy', 'not_granted', 'capability_disabled', 'capability_removed', 'tool_not_found', 'unknown_tool'].includes(e && e.code);

  /* The run of one program through the solver service. cfg: server, program, panel, ids {run, stop, reset,
     bar, said, out, source}, onSchema(d), onResults(found, run, ended), and extra(), the service's entries
     beside the program's, such as images. The page shows its recorded run until a run of its program is
     read from the service. */
  B.runner = function (cfg) {
    let mcp = null, current = null, timer = null, quiet = 0, starting = false;
    const call = (tool, input) => mcp.callTool(cfg.server, tool, input || {}, { cache: false }).then(r => r.payload);
    const el = k => $(cfg.ids[k]);
    function sync() {
      const busy = current && current.state === 'running';
      el('run').disabled = !mcp || starting || busy || cfg.panel.problems().length > 0;
      el('stop').hidden = !(busy && current.program === cfg.program);
    }
    const state = (k, v) => { if (cfg.onState) try { cfg.onState(k, v); } catch (e) { /* the page's status strip only */ } };
    function status(s) {
      current = s;
      state('run', s);
      sync();
      const said = el('said'), bar = el('bar');
      if (!s || s.state === 'none') { bar.hidden = true; return; }
      if (s.program !== cfg.program) {
        bar.hidden = true;
        said.textContent = s.state === 'running' ? 'The service is running the ' + s.program + ' (' + s.id + '); it runs one program at a time.' :
          'The service last ran the ' + s.program + '. Run starts the ' + cfg.program + '.';
        return;
      }
      const on = s.images > 1 ? ' on ' + s.images + ' images' : '';
      if (s.state === 'running') {
        bar.hidden = false;
        bar.removeAttribute('value');
        said.textContent = 'Finding the design' + on + ': design iterate ' + (s.design_iterates || 0) + '. ' + B.duration(s.elapsed_s || 0) + ' elapsed; the limit is ' + B.duration(s.limit_s || 0) + '.';
      } else {
        bar.hidden = true;
        said.textContent = (STATES[s.state] || 'The run is ' + s.state + '.') + ' Run ' + s.id + (on ? ',' + on : '') + ', ' + B.duration(s.elapsed_s || 0) + '.';
      }
    }
    async function poll(id) {
      clearTimeout(timer);
      try {
        const s = await call('run_status', id ? { id } : {});
        quiet = 0;
        status(s);
        if (s.program !== cfg.program) return;
        if (s.state === 'running') {
          const r = await call('run_results', { id: s.id, tail: 20 });
          cfg.onResults(r[cfg.program] || {}, r, false);
          timer = setTimeout(() => poll(s.id), document.hidden ? 20000 : 4000);
        } else if (s.state !== 'none') {
          const r = await call('run_results', { id: s.id, tail: 40 });
          cfg.onResults(r[cfg.program] || {}, r, true);
        }
      } catch (e) {
        el('said').textContent = B.failure(e, cfg.server);
        if (fatal(e)) { state('connector', { ok: false, text: e.code, said: B.failure(e, cfg.server) }); return; }
        quiet += 1;
        if (current && current.state === 'running') timer = setTimeout(() => poll(current.id), Math.min(30000, 4000 * 2 ** quiet) + Math.random() * 1000);
      }
    }
    el('run').addEventListener('click', async () => {
      if (!mcp || cfg.panel.problems().length) return;
      starting = true; sync();
      state('run', { state: 'starting' });
      el('said').textContent = 'Starting the run…';
      try {
        const sent = Object.assign({}, cfg.panel.given(), cfg.extra ? cfg.extra() : {});
        const s = await call('start_program_run', { program: cfg.program, setup: sent });
        state('started', { id: s.id, setup: sent });
        el('out').innerHTML = '<details><summary>The setup file the service wrote</summary><pre class="code">' + B.esc(s.setup || '') + '</pre></details>';
        starting = false;
        status(s);
        timer = setTimeout(() => poll(s.id), 3000);
      } catch (e) {
        starting = false; sync();
        state('run', { state: 'not started', code: e && e.code });
        el('said').textContent = B.failure(e, cfg.server);
        if (e && (e.code === 'server_unavailable' || e.code === 'upstream_error')) {
          el('said').textContent += ' The run may have started; reading its state.';
          setTimeout(() => poll(null), 3000);
        }
      }
    });
    el('stop').addEventListener('click', async () => {
      if (!current || current.state !== 'running') return;
      el('stop').disabled = true;
      try { status(await call('stop_run', { id: current.id })); poll(current.id); }
      catch (e) { el('said').textContent = B.failure(e, cfg.server); }
      el('stop').disabled = false;
    });
    el('reset').addEventListener('click', () => cfg.panel.reset());
    const R = { sync, start: async () => {
      try { mcp = window.claude && typeof window.claude.use === 'function' ? await window.claude.use('mcp') : null; }
      catch (e) { mcp = null; }
      if (!mcp) {
        el('said').textContent = 'This copy of the page does not reach the solver service, which is needed to run the program; the figures show the recorded run.';
        state('connector', { ok: false, text: 'unavailable in this view' });
        sync();
        return;
      }
      try {
        const d = await call('program_setup', { program: cfg.program });
        cfg.onSchema(d);
        state('connector', { ok: true });
        el('source').textContent = 'entries read from the program on the machine, installed ' + (d.installed || '');
      } catch (e) {
        el('source').textContent = 'the recorded entries';
        state('connector', { ok: false, text: (e && e.code) || 'error', said: B.failure(e, cfg.server) });
        el('said').textContent = B.failure(e, cfg.server);
        sync();
        return;
      }
      el('said').textContent = 'Reading the service\'s last run…';
      sync();
      await poll(null);
      if (!current || current.state === 'none') el('said').textContent = 'No run yet. Run starts the program with the setup above.';
    } };
    return R;
  };

  // ---------------------------------------------------------------- the line chart
  /* holder; o: title, unit, xs, series [{ys, cls, label}], log (a logarithmic axis of y), hline {y,
     label}, marks [{x, label}] (vertical lines), xName, yName, pick(k). */
  B.lineChart = function (holder, o) {
    const W = 360, H = 200, L = 52, R = 12, T = 14, Bm = 28;
    const tr = o.log ? v => Math.log10(v) : v => v;
    const all = [];
    const hlines = (o.hlines || (o.hline ? [o.hline] : [])).filter(h => h && ok(h.y) && (!o.log || h.y > 0));
    o.series.forEach(s => s.ys.forEach(v => { if (ok(v) && (!o.log || v > 0)) all.push(tr(v)); }));
    hlines.forEach(h => all.push(tr(h.y)));
    if (!all.length) { holder.innerHTML = ''; return; }
    let lo = Math.min(...all), hi = Math.max(...all);
    if (o.zero && !o.log) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    if (hi - lo < 1e-12) { hi += 1; lo -= 1; }
    if (o.log) { lo = Math.floor(lo); hi = Math.ceil(hi); } else { const pad = (hi - lo) * 0.08; lo -= pad; hi += pad; }
    const x0 = Math.min(...o.xs), x1 = Math.max(...o.xs);
    const X = x => L + (W - L - R) * (x - x0) / ((x1 - x0) || 1), Y = v => T + (H - T - Bm) * (hi - v) / (hi - lo);
    const ticks = (a, b, n) => { const step = Math.pow(10, Math.floor(Math.log10((b - a) / n))); const m = [1, 2, 5, 10].find(k => (b - a) / (k * step) <= n) * step; const out = []; for (let k = Math.ceil(a / m - 1e-9); k * m <= b + 1e-9; k++) out.push(+(k * m).toPrecision(12)); return out; };
    let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + B.esc(o.title) + '">';
    const yt = o.log ? ticks(lo, hi, 6).filter(v => Number.isInteger(v)) : ticks(lo, hi, 4);
    yt.forEach(v => { svg += '<line class="gridline" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text class="axis-text" x="' + (L - 6) + '" y="' + (Y(v) + 3.5) + '" text-anchor="end">' + (o.log ? '1e' + v : B.sig(v, 3)) + '</text>'; });
    ticks(x0, x1, 6).forEach(v => { svg += '<text class="axis-text" x="' + X(v) + '" y="' + (H - 9) + '" text-anchor="middle">' + B.sig(v, 3) + '</text>'; });
    (o.marks || []).forEach(m => { svg += '<line class="mark" x1="' + X(m.x) + '" x2="' + X(m.x) + '" y1="' + T + '" y2="' + (H - Bm) + '"/><text class="mark-text" x="' + (X(m.x) + 4) + '" y="' + (T + 10) + '">' + B.esc(m.label) + '</text>'; });
    hlines.forEach(h => {
      // a line of a range of x alone where it states from and to; its label at the start or the end
      const y = Y(tr(h.y)), xa = ok(h.from) ? X(h.from) : L, xb = ok(h.to) ? X(h.to) : W - R;
      svg += '<line class="hline" x1="' + xa + '" x2="' + xb + '" y1="' + y + '" y2="' + y + '"/><text class="hline-text" x="' + (h.align === 'start' ? xa + 2 : xb - 2) + '" y="' + (y + (h.below ? 12 : -4)) + '" text-anchor="' + (h.align === 'start' ? 'start' : 'end') + '">' + B.esc(h.label) + '</text>';
    });
    o.series.forEach(s => {
      // a series breaks where its value is absent, or not positive on a logarithmic axis
      let path = '', on = false;
      s.ys.forEach((v, i) => {
        const good = ok(v) && (!o.log || v > 0);
        if (!good) { on = false; return; }
        path += (on ? ' L' : ' M') + X(o.xs[i]).toFixed(1) + ',' + Y(tr(v)).toFixed(1); on = true;
      });
      svg += '<path class="series ' + (s.cls || '') + '" d="' + path + '"/>';
      if (o.xs.length <= 70) s.ys.forEach((v, i) => { if (ok(v) && (!o.log || v > 0)) svg += '<circle class="marker ' + (s.cls || '') + '" r="2.6" cx="' + X(o.xs[i]) + '" cy="' + Y(tr(v)) + '"/>'; });
    });
    svg += '<line class="cursor" x1="0" x2="0" y1="' + T + '" y2="' + (H - Bm) + '" visibility="hidden"/>';
    svg += '<rect class="hit" x="' + L + '" y="0" width="' + (W - L - R) + '" height="' + H + '"/></svg>';
    const legend = o.series.length > 1 ? '<div class="legend">' + o.series.map(s => '<span class="' + (s.cls || '') + '">' + B.esc(s.label) + '</span>').join('') + '</div>' : '';
    holder.innerHTML = '<h3>' + B.esc(o.title) + (o.unit ? ' <span class="unit">(' + B.esc(o.unit) + ')</span>' : '') + '</h3>' + svg + legend + '<div class="tip" hidden></div>';
    const s = holder.querySelector('svg'), cur = holder.querySelector('.cursor'), tip = holder.querySelector('.tip');
    s.addEventListener('pointermove', ev => {
      const box = s.getBoundingClientRect(), px = (ev.clientX - box.left) / box.width * W;
      let k = 0; o.xs.forEach((x, i) => { if (Math.abs(X(x) - px) < Math.abs(X(o.xs[k]) - px)) k = i; });
      cur.setAttribute('x1', X(o.xs[k])); cur.setAttribute('x2', X(o.xs[k])); cur.setAttribute('visibility', 'visible');
      const first = o.series.find(q => ok(q.ys[k])) || o.series[0];
      const yv = first.ys[k];
      tip.hidden = false;
      tip.style.left = (X(o.xs[k]) / W * 100) + '%';
      tip.style.top = ((ok(yv) && (!o.log || yv > 0) ? Y(tr(yv)) : T) / H * box.height + 18) + 'px';
      tip.textContent = (o.xName || 'x') + ' ' + B.sig(o.xs[k], 4) + ' · ' + o.series.filter(q => ok(q.ys[k])).map(q => (o.series.length > 1 ? q.label + ' ' : '') + B.fmt(q.ys[k])).join(' · ');
      if (o.pick) o.pick(k);
    });
    s.addEventListener('pointerleave', () => { cur.setAttribute('visibility', 'hidden'); tip.hidden = true; });
  };

  // a table from rows of cells; numbers right-aligned
  B.table = function (head, rows, numeric) {
    return '<table class="t"><thead><tr>' + head.map((h, i) => '<th' + (numeric[i] ? ' class="n"' : '') + '>' + h + '</th>').join('') + '</tr></thead><tbody>' +
      rows.map(r => '<tr>' + r.map((c, i) => '<td' + (numeric[i] ? ' class="n"' : '') + '>' + c + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
  };

  // the iterations of a design, split into its minimizations: [{k, J[], s[]}]
  B.minimizations = function (found) {
    const out = {};
    (found.iterates || []).forEach(it => { (out[it.minimization] = out[it.minimization] || { k: it.minimization, iterate: [], J: [], iteration: [], s: [] }); out[it.minimization].iterate.push(it.iterate); out[it.minimization].J.push(it.J); });
    (found.iterations || []).forEach(it => { (out[it.minimization] = out[it.minimization] || { k: it.minimization, iterate: [], J: [], iteration: [], s: [] }); out[it.minimization].iteration.push(it.iteration); out[it.minimization].s.push(it.stationarity); });
    return Object.values(out).sort((a, b) => a.k - b.k);
  };

  // the stop of each minimization, as the library states it in its note: met, or ended at the most iterates;
  // the stationarity and τ, the largest inequality, the least μ_k |A_k|, the largest |μ_k c_k| and τ_J
  B.stops = function (found) {
    const num = (text, re) => { const m = text.match(re); return m ? parseFloat(m[1]) : null; };
    return (found.notes || []).filter(n => /the design iteration (met|ended)/.test(n)).map(n => ({
      met: /the design iteration met/.test(n),
      iterate: num(n, /at its iterate\s+(\d+)/),
      most: num(n, /most iterates,\s*(\d+)/),
      stationarity: num(n, /\|dJ\/ds \+ A\^T mu\| is\s*([-+0-9.Ee]+)/),
      tau: num(n, /mu\| is\s*\S+ against the tolerance\s*([-+0-9.Ee]+)/),
      largest: num(n, /the largest (?:inequality|violation)\s*([-+0-9.Ee]+)/),
      leastMu: num(n, /the least mu_k \|A_k\|\s*([-+0-9.Ee]+)/),
      complementarity: num(n, /the largest \|mu_k c_k\|\s*([-+0-9.Ee]+)/),
      tauJ: num(n, /against the tolerance of J\s*([-+0-9.Ee]+)/)
    }));
  };

  // the program's own test at each stop, one row a minimization, each value against its tolerance
  B.stopTable = function (stops, labels) {
    const mark = (ok, v) => '<span class="' + (ok ? 'pass' : 'fail') + '">' + v + '</span>';
    const rows = stops.map((s, k) => {
      const inequalities = s.largest !== null;
      return [labels[k] || 'minimization ' + (k + 1), s.met ? s.iterate : s.most,
        mark(s.stationarity < s.tau, B.sci(s.stationarity, 2)), B.sci(s.tau, 2),
        inequalities ? mark(s.largest <= 1e-12, B.sci(s.largest, 2)) : '—',
        inequalities ? mark(s.leastMu > -s.tau, B.sci(s.leastMu, 2)) : '—',
        inequalities ? mark(s.complementarity < s.tauJ, B.sci(s.complementarity, 2)) : '—',
        inequalities ? B.sci(s.tauJ, 2) : '—',
        s.met ? mark(true, 'all four met') : mark(false, 'most iterates')];
    });
    return B.table(['Minimization', 'Iterate', '‖∇J + Aᵀμ‖', 'τ', 'Largest c<sub>k</sub>', 'Least μ<sub>k</sub>‖a<sub>k</sub>‖', 'Largest |μ<sub>k</sub> c<sub>k</sub>|', 'τ<sub>J</sub>', 'Ended'],
      rows, [false, true, true, true, true, true, true, true, false]);
  };

  // the notes that warn: every note of the library but the statement of a stop met
  B.warnings = found => (found.notes || []).filter(n => !/the design iteration met/.test(n));

  // a refused step, as the line search refuses it: the merit rose where the model predicted a fall
  B.refusedText = lines => {
    const steps = lines.filter(l => /^refused: the merit/.test(l)).length;
    const other = lines.filter(l => !/^refused: the merit/.test(l));
    let html = '';
    if (steps) html += '<p class="note">The line search refused ' + steps + ' step' + (steps > 1 ? 's' : '') + ' that the design iteration proposed: at each, the merit (J plus a penalty on the violated laws) rose where the quadratic model predicted a fall, and the iteration tried a shorter step from the design it had accepted. The iteration ordinarily works this way; it is not an error.</p>';
    if (other.length) html += '<p class="note warn">' + B.esc(other.join(' ')) + '</p>';
    return html;
  };
})();
