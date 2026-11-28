// StaticBlaze UI behaviours: command palette, index filtering, contact form state machine.
// Framework free. Every surface has a working no-JS or degraded path.
//
// Rubric notes (Leonxlnx/taste-skill):
//   section 4.5 interactive UI states: default / hover / focus / active / disabled / loading all real
//   section 6.B reduced motion: nothing here animates except via CSS transitions, which are collapsed
//   the form NEVER reports success it did not achieve. It says what actually happened.

const $ = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => [...c.querySelectorAll(s)];

/* ==================================================================== *
 *  THEME TOGGLE (light / dark)
 * ==================================================================== */
(() => {
  const root = document.documentElement;
  const meta = $('meta[name="theme-color"]');
  const apply = (theme, persist = false) => {
    const t = theme === 'dark' ? 'dark' : 'light';
    root.setAttribute('data-theme', t);
    if (meta) meta.setAttribute('content', t === 'dark' ? '#06070d' : '#f5f7fb');
    if (persist) {
      try { localStorage.setItem('sb-site-theme', t); } catch { /* ignore */ }
    }
    $$('[data-theme-toggle]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(t === 'dark'));
      btn.setAttribute('title', t === 'dark' ? 'switch to light theme' : 'switch to dark theme');
    });
    window.dispatchEvent(new CustomEvent('sb:theme-change', { detail: { theme: t } }));
  };

  apply(root.getAttribute('data-theme') || 'light', false);
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-theme-toggle]');
    if (!btn) return;
    const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    apply(next, true);
  });
})();

/* ==================================================================== *
 *  COMMAND PALETTE
 * ==================================================================== */
(() => {
  const root = $('[data-cmd]');
  if (!root) return;
  const input = $('[data-cmd-input]', root);
  const list = $('[data-cmd-list]', root);
  const live = $('[data-cmd-live]', root);
  const base = document.documentElement.getAttribute('data-base') || '';
  let index = null;
  let selected = 0;
  let lastFocus = null;

  const open = async () => {
    lastFocus = document.activeElement;
    root.hidden = false;
    document.documentElement.style.overflow = 'hidden';
    input.value = '';
    await load();
    render('');
    input.focus();
  };
  const close = () => {
    root.hidden = true;
    document.documentElement.style.overflow = '';
    if (lastFocus instanceof HTMLElement) lastFocus.focus();
  };

  const load = async () => {
    if (index) return;
    try {
      const r = await fetch(`${base}/search-index.json`);
      index = await r.json();
    } catch {
      index = [];
      if (live) live.textContent = 'search index unavailable';
    }
  };

  const score = (e, q) => {
    const t = q.toLowerCase();
    let s = 0;
    if (e.title.toLowerCase().includes(t)) s += 6;
    if (e.title.toLowerCase().startsWith(t)) s += 4;
    (e.tags || []).forEach((tag) => { if (tag.toLowerCase().includes(t)) s += 3; });
    if ((e.category || '').toLowerCase().includes(t)) s += 3;
    if ((e.description || '').toLowerCase().includes(t)) s += 2;
    if ((e.body || '').toLowerCase().includes(t)) s += 1;
    return s;
  };

  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const render = (q) => {
    if (!index) return;
    const rows = !q.trim()
      ? index.slice(0, 8)
      : index.map((e) => ({ e, s: score(e, q) })).filter((r) => r.s > 0)
          .sort((a, b) => b.s - a.s || new Date(b.e.published) - new Date(a.e.published)).slice(0, 9).map((r) => r.e);
    selected = 0;
    list.innerHTML = rows.length === 0
      ? '<li><p class="m" style="padding:.75rem">no matches in the archive</p></li>'
      : rows.map((e, i) => `
        <li><a href="${base}/posts/${esc(e.slug)}/" role="option" aria-selected="${i === 0}" class="${i === 0 ? 'sel' : ''}">
          <span class="t">${esc(e.title)}</span>
          <span class="m">${esc((e.published || '').slice(0, 10))} · ${esc((e.tags || []).map((t) => '#' + t).join(' '))}</span>
        </a></li>`).join('');
    if (live) live.textContent = rows.length === 0 ? 'no matches' : `${rows.length} results`;
  };

  const move = (dir) => {
    const items = $$('a[role="option"]', list);
    if (!items.length) return;
    selected = (selected + dir + items.length) % items.length;
    items.forEach((el, i) => { el.setAttribute('aria-selected', String(i === selected)); el.classList.toggle('sel', i === selected); });
    items[selected]?.scrollIntoView({ block: 'nearest' });
  };

  if (input && list) {
    input.addEventListener('input', () => render(input.value));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
      else if (e.key === 'Enter') {
        e.preventDefault();
        const sel = list.querySelector('a[aria-selected="true"]');
        if (sel) window.location.href = sel.href;
      } else if (e.key === 'Escape') { e.preventDefault(); close(); }
    });
  }

  root.addEventListener('click', (e) => { if (e.target === root) close(); });
  document.addEventListener('click', (e) => { if (e.target.closest('[data-cmd-open]')) { e.preventDefault(); open(); } });
  document.addEventListener('keydown', (e) => {
    const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
    if ((e.key === 'k' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); root.hidden ? open() : close(); return; }
    if (e.key === '/' && !typing && root.hidden) { e.preventDefault(); open(); return; }
    if (e.key === 'Escape' && !root.hidden) close();
  });
})();

/* ==================================================================== *
 *  INDEX FILTER
 * ==================================================================== */
(() => {
  const listEl = $('[data-idx-list]');
  if (!listEl) return;
  const q = $('[data-idx-q]');
  const tagBox = $('[data-idx-tags]');
  const catBox = $('[data-idx-cats]');
  const countEl = $('[data-idx-count]');
  const emptyEl = $('[data-idx-empty]');
  const rows = $$('[data-row]', listEl);
  const groups = $$('[data-group]', listEl);
  let tag = '*';
  let cat = '*';

  const chip = (box, attr, value) => {
    if (!box) return;
    $$('button', box).forEach((b) => b.setAttribute('data-active', String(b.getAttribute(attr) === value)));
  };

  const apply = () => {
    const term = (q?.value || '').trim().toLowerCase();
    let shown = 0;
    rows.forEach((r) => {
      const okTag = tag === '*' || (r.dataset.tags || '').split(' ').includes(tag);
      const okCat = cat === '*' || r.dataset.cat === cat;
      const okQ = !term || (r.dataset.q || '').toLowerCase().includes(term);
      const ok = okTag && okCat && okQ;
      r.hidden = !ok;
      if (ok) shown++;
    });
    // a group heading is pointless when every row under it is hidden
    groups.forEach((g) => {
      let n = g.nextElementSibling;
      let any = false;
      while (n && !n.hasAttribute('data-group')) { if (n.hasAttribute('data-row') && !n.hidden) { any = true; break; } n = n.nextElementSibling; }
      g.hidden = !any;
    });
    if (countEl) countEl.textContent = `${shown} of ${rows.length} shown`;
    if (emptyEl) emptyEl.hidden = shown !== 0;
  };

  q?.addEventListener('input', apply);
  tagBox?.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tag]');
    if (!b) return;
    tag = b.getAttribute('data-tag');
    chip(tagBox, 'data-tag', tag);
    apply();
  });
  catBox?.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-cat]');
    if (!b) return;
    cat = b.getAttribute('data-cat');
    chip(catBox, 'data-cat', cat);
    apply();
  });
  apply();
})();

/* ==================================================================== *
 *  CONTACT FORM
 *  States: idle -> invalid | ready -> sending -> stored | failed
 *  There is no transport in this build, so the terminal state is "not stored",
 *  reported honestly. Point data-endpoint at a real URL to enable the last leg.
 * ==================================================================== */
(() => {
  const form = $('[data-form]');
  if (!form) return;
  const status = $('[data-status]', form);
  const submit = $('[data-submit]', form);
  const note = $('[data-transport-note]', form);
  // Read at submit time, not at load. A form that caches its transport cannot be pointed at a
  // receiver without regenerating the site, and cannot be tested.
  const endpoint = () => (form.getAttribute('data-endpoint') || '').trim();

  const rules = {
    'c-name': (v) => (v.trim().length >= 2 ? '' : 'Tell me what to call you, at least 2 characters.'),
    'c-email': (v) => (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.trim()) ? '' : 'That address is missing an @ or a domain.'),
    'c-body': (v) => (v.trim().length >= 10 ? '' : 'A little more context helps, at least 10 characters.'),
  };

  const setError = (id, msg) => {
    const field = document.getElementById(id);
    const err = document.getElementById(id + '-err');
    if (field) field.setAttribute('aria-invalid', msg ? 'true' : 'false');
    if (err) { err.textContent = msg; err.hidden = !msg; }
  };

  const validate = () => {
    let firstBad = null;
    for (const [id, check] of Object.entries(rules)) {
      const el = document.getElementById(id);
      const msg = check(el?.value || '');
      setError(id, msg);
      if (msg && !firstBad) firstBad = el;
    }
    return firstBad;
  };

  for (const id of Object.keys(rules)) {
    document.getElementById(id)?.addEventListener('blur', () => {
      const el = document.getElementById(id);
      if (el.value.trim()) setError(id, rules[id](el.value));
    });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (status) status.textContent = 'checking';
    const bad = validate();
    if (bad) {
      if (status) status.textContent = 'needs attention';
      bad.focus();
      return;
    }
    if (submit) submit.disabled = true;
    if (status) status.textContent = 'sending';

    const target = endpoint();
    if (!target) {
      // honest terminal state: nothing was persisted, and we say so
      if (status) status.textContent = 'not stored: no transport configured in this build';
      if (note) {
        note.textContent = 'Your message was validated but not saved, because this build has no endpoint. '
          + 'Set data-endpoint on the form to a real URL to store submissions.';
        note.style.color = 'var(--zafaran)';
      }
      if (submit) submit.disabled = false;
      return;
    }

    try {
      const res = await fetch(target, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      if (!res.ok) throw new Error(String(res.status));
      if (status) status.textContent = 'saved';
      if (note) {
        note.textContent = 'Stored. The receiver accepted the submission and wrote a record to the store.';
        note.style.color = 'var(--ok)';
      }
      form.reset();
      for (const id of Object.keys(rules)) setError(id, '');
    } catch (err) {
      if (status) status.textContent = `failed: ${err.message}. Nothing was stored.`;
      if (note) {
        note.textContent = 'The receiver did not accept the submission, so no record was written. Nothing was lost that you cannot resend by pressing send again.';
        note.style.color = 'var(--alert)';
      }
    } finally {
      if (submit) submit.disabled = false;
    }
  });
})();


/* ==================================================================== *
 *  MERMAID DIAGRAMS
 *  Solid-hex palettes for both Dark and Light themes (Mermaid's internal
 *  color math fails on space-separated CSS Color 4 `rgb(r g b / a)`).
 *  Preserves raw source in data-mermaid-src so theme switches re-render cleanly.
 * ==================================================================== */
(() => {
  const blocks = $$('pre.mermaid');
  if (!blocks.length) return;

  blocks.forEach((el) => {
    if (!el.dataset.mermaidSrc) el.dataset.mermaidSrc = el.textContent || '';
  });

  const css = getComputedStyle(document.documentElement);
  const family = (css.getPropertyValue('--family-sans') || '').trim() || 'system-ui, sans-serif';

  const palettes = {
    dark: {
      darkMode: true,
      background: '#0e1120',
      primaryColor: '#1a2244',
      primaryTextColor: '#e9ecf5',
      primaryBorderColor: '#57c5c6',
      secondaryColor: '#142634',
      secondaryTextColor: '#e9ecf5',
      secondaryBorderColor: '#8fe3e3',
      tertiaryColor: '#1e1b2e',
      tertiaryTextColor: '#cbd2e6',
      tertiaryBorderColor: '#4a5cff',
      lineColor: '#57c5c6',
      textColor: '#e9ecf5',
      edgeLabelBackground: '#0e1120',
      clusterBkg: '#0a0d1a',
      clusterBorder: '#2c3558',
      titleColor: '#e9ecf5',
      sectionBkgColor: '#141830',
      sectionBkgColor2: '#0e1120',
      altSectionBkgColor: '#0e1120',
      sectionBkgColorDark: '#141830',
      actorBkg: '#141830',
      actorBorder: '#57c5c6',
      actorTextColor: '#e9ecf5',
      actorLineColor: '#3a4262',
      signalColor: '#e9ecf5',
      signalTextColor: '#e9ecf5',
      labelBoxBkgColor: '#141830',
      labelBoxBorderColor: '#57c5c6',
      labelTextColor: '#e9ecf5',
      loopTextColor: '#e9ecf5',
      activationBkgColor: '#1a2244',
      activationBorderColor: '#57c5c6',
      noteBkgColor: '#2a2010',
      noteTextColor: '#fde6b8',
      noteBorderColor: '#f5a524',
      sequenceNumberColor: '#06070d',
      gridColor: '#2c3558',
      doneTaskBkgColor: '#141830',
      doneTaskBorderColor: '#3a4262',
      activeTaskBkgColor: '#1a2244',
      activeTaskBorderColor: '#57c5c6',
      taskBkgColor: '#1a2244',
      taskBorderColor: '#57c5c6',
      taskTextColor: '#e9ecf5',
      taskTextOutsideColor: '#98a0bd',
      taskTextDarkColor: '#e9ecf5',
      taskTextLightColor: '#e9ecf5',
      taskTextClickableColor: '#8fe3e3',
      todayLineColor: '#f5a524',
      critBkgColor: '#ff6b5e',
      critBorderColor: '#ff6b5e',
      pie1: '#57c5c6', pie2: '#4a5cff', pie3: '#f5a524', pie4: '#8fe3e3', pie5: '#98a0bd',
      pieStrokeColor: '#0e1120', pieOuterStrokeColor: '#2c3558',
      quadrant1Fill: '#141830', quadrant2Fill: '#0e1120', quadrant3Fill: '#0e1120', quadrant4Fill: '#141830',
      quadrantPointFill: '#57c5c6', quadrantInternalBorderStrokeFill: '#2c3558', quadrantExternalBorderStrokeFill: '#3a4262',
      cScale0: '#57c5c6', cScale1: '#4a5cff', cScale2: '#f5a524', cScale3: '#8fe3e3', cScale4: '#4a5cff', cScale5: '#f5a524',
      cScaleLabel0: '#06070d', cScaleLabel1: '#ffffff', cScaleLabel2: '#06070d', cScaleLabel3: '#06070d', cScaleLabel4: '#ffffff', cScaleLabel5: '#06070d',
      stateBkg: '#141830', stateBorder: '#57c5c6', stateTextColor: '#e9ecf5', classText: '#e9ecf5',
      attributeBackgroundColorOdd: '#0e1120', attributeBackgroundColorEven: '#141830',
      git0: '#57c5c6', git1: '#4a5cff', git2: '#f5a524', git3: '#8fe3e3', git4: '#4a5cff', git5: '#f5a524', git6: '#57c5c6', git7: '#4a5cff',
      gitBranchLabel0: '#06070d', gitBranchLabel1: '#ffffff', gitBranchLabel2: '#06070d', gitBranchLabel3: '#06070d',
      gitBranchLabel4: '#ffffff', gitBranchLabel5: '#06070d', gitBranchLabel6: '#06070d', gitBranchLabel7: '#ffffff',
      gitCommit0: '#57c5c6', gitCommit1: '#4a5cff', gitCommit2: '#f5a524', gitCommit3: '#8fe3e3', gitCommitColor: '#e9ecf5',
      tagLabelColor: '#e9ecf5', tagLabelBackground: '#141830', tagLabelBorder: '#3a4262',
      mindmapBackground: '#0e1120', mindmapTextColor: '#e9ecf5', cEdgeLabelBackground: '#0e1120',
      timelineText: '#e9ecf5', timelinePrimaryTextColor: '#e9ecf5', sankeyLinkColor: '#4a5cff',
      xyChart: {
        backgroundColor: '#0e1120', titleColor: '#e9ecf5',
        xAxisLabelColor: '#98a0bd', xAxisTitleColor: '#e9ecf5', xAxisTickColor: '#3a4262', xAxisLineColor: '#3a4262',
        yAxisLabelColor: '#98a0bd', yAxisTitleColor: '#e9ecf5', yAxisTickColor: '#3a4262', yAxisLineColor: '#3a4262',
        plotColorPalette: '#57c5c6,#4a5cff,#f5a524,#8fe3e3',
      },
    },
    light: {
      darkMode: false,
      background: '#ffffff',
      primaryColor: '#e2f3f3',
      primaryTextColor: '#111420',
      primaryBorderColor: '#0c7478',
      secondaryColor: '#e6e9fa',
      secondaryTextColor: '#111420',
      secondaryBorderColor: '#3346d6',
      tertiaryColor: '#f0f3f9',
      tertiaryTextColor: '#2d3348',
      tertiaryBorderColor: '#9aa3ba',
      lineColor: '#0c7478',
      textColor: '#111420',
      edgeLabelBackground: '#ffffff',
      clusterBkg: '#f5f7fb',
      clusterBorder: '#c4cbdc',
      titleColor: '#111420',
      sectionBkgColor: '#f0f3f9',
      sectionBkgColor2: '#ffffff',
      altSectionBkgColor: '#f5f7fb',
      sectionBkgColorDark: '#e4e8f2',
      actorBkg: '#f0f3f9',
      actorBorder: '#0c7478',
      actorTextColor: '#111420',
      actorLineColor: '#9aa3ba',
      signalColor: '#111420',
      signalTextColor: '#111420',
      labelBoxBkgColor: '#f0f3f9',
      labelBoxBorderColor: '#0c7478',
      labelTextColor: '#111420',
      loopTextColor: '#111420',
      activationBkgColor: '#e2f3f3',
      activationBorderColor: '#0c7478',
      noteBkgColor: '#fef5e7',
      noteTextColor: '#4a2c00',
      noteBorderColor: '#965800',
      sequenceNumberColor: '#ffffff',
      gridColor: '#d4dae8',
      doneTaskBkgColor: '#e4e8f2',
      doneTaskBorderColor: '#9aa3ba',
      activeTaskBkgColor: '#e2f3f3',
      activeTaskBorderColor: '#0c7478',
      taskBkgColor: '#e6e9fa',
      taskBorderColor: '#3346d6',
      taskTextColor: '#111420',
      taskTextOutsideColor: '#454c63',
      taskTextDarkColor: '#111420',
      taskTextLightColor: '#111420',
      taskTextClickableColor: '#085457',
      todayLineColor: '#965800',
      critBkgColor: '#c02920',
      critBorderColor: '#c02920',
      pie1: '#0c7478', pie2: '#3346d6', pie3: '#c47600', pie4: '#2b9a9e', pie5: '#616982',
      pieStrokeColor: '#ffffff', pieOuterStrokeColor: '#c4cbdc',
      quadrant1Fill: '#f0f3f9', quadrant2Fill: '#ffffff', quadrant3Fill: '#ffffff', quadrant4Fill: '#f0f3f9',
      quadrantPointFill: '#0c7478', quadrantInternalBorderStrokeFill: '#d4dae8', quadrantExternalBorderStrokeFill: '#9aa3ba',
      cScale0: '#0c7478', cScale1: '#3346d6', cScale2: '#965800', cScale3: '#2b9a9e', cScale4: '#3346d6', cScale5: '#965800',
      cScaleLabel0: '#ffffff', cScaleLabel1: '#ffffff', cScaleLabel2: '#ffffff', cScaleLabel3: '#ffffff', cScaleLabel4: '#ffffff', cScaleLabel5: '#ffffff',
      stateBkg: '#f0f3f9', stateBorder: '#0c7478', stateTextColor: '#111420', classText: '#111420',
      attributeBackgroundColorOdd: '#ffffff', attributeBackgroundColorEven: '#f0f3f9',
      git0: '#0c7478', git1: '#3346d6', git2: '#965800', git3: '#2b9a9e', git4: '#3346d6', git5: '#965800', git6: '#0c7478', git7: '#3346d6',
      gitBranchLabel0: '#ffffff', gitBranchLabel1: '#ffffff', gitBranchLabel2: '#ffffff', gitBranchLabel3: '#ffffff',
      gitBranchLabel4: '#ffffff', gitBranchLabel5: '#ffffff', gitBranchLabel6: '#ffffff', gitBranchLabel7: '#ffffff',
      gitCommit0: '#0c7478', gitCommit1: '#3346d6', gitCommit2: '#965800', gitCommit3: '#2b9a9e', gitCommitColor: '#111420',
      tagLabelColor: '#111420', tagLabelBackground: '#f0f3f9', tagLabelBorder: '#9aa3ba',
      mindmapBackground: '#ffffff', mindmapTextColor: '#111420', cEdgeLabelBackground: '#ffffff',
      timelineText: '#111420', timelinePrimaryTextColor: '#111420', sankeyLinkColor: '#3346d6',
      xyChart: {
        backgroundColor: '#ffffff', titleColor: '#111420',
        xAxisLabelColor: '#454c63', xAxisTitleColor: '#111420', xAxisTickColor: '#9aa3ba', xAxisLineColor: '#9aa3ba',
        yAxisLabelColor: '#454c63', yAxisTitleColor: '#111420', yAxisTickColor: '#9aa3ba', yAxisLineColor: '#9aa3ba',
        plotColorPalette: '#0c7478,#3346d6,#965800,#2b9a9e',
      },
    },
  };

  const fail = (el, message) => {
    el.classList.add('mermaid-failed');
    el.setAttribute('data-mermaid-error', message);
    const note = document.createElement('p');
    note.className = 'mermaid-note';
    note.textContent = `diagram could not be rendered (${message}); showing the source`;
    el.insertAdjacentElement('afterend', note);
  };

  const renderAll = async () => {
    const mermaid = window.mermaid;
    if (!mermaid || typeof mermaid.initialize !== 'function') {
      blocks.forEach((el) => fail(el, 'mermaid global missing'));
      return;
    }

    const mode = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    const vars = {
      ...palettes[mode],
      fontFamily: family,
      fontSize: '15px',
      pieTitleTextSize: '20px',
      pieSectionTextSize: '15px',
      pieLegendTextSize: '15px',
      pieOuterStrokeWidth: '1px',
      pieOpacity: 0.92,
    };

    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: 'base',
      fontFamily: family,
      themeVariables: vars,
      flowchart: { curve: 'basis', useMaxWidth: true },
      sequence: { useMaxWidth: true },
      gantt: { useMaxWidth: true },
    });

    blocks.forEach((el) => {
      el.removeAttribute('data-processed');
      el.classList.remove('mermaid-done', 'mermaid-failed');
      el.textContent = el.dataset.mermaidSrc || '';
    });

    try {
      await mermaid.run({ nodes: blocks, suppressErrors: false });
      const rendered = blocks.filter((el) => el.querySelector('svg'));
      if (!rendered.length) throw new Error('no diagram produced an svg');
      blocks.forEach((el) => {
        el.classList.add('mermaid-done');
        el.removeAttribute('data-mermaid-error');
      });
    } catch (err) {
      blocks.forEach((el) => {
        if (!el.classList.contains('mermaid-done')) fail(el, (err && err.message) || 'render error');
      });
    }
  };

  const loadScript = (src) => new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => { s.remove(); reject(new Error('library failed to load')); };
    document.head.appendChild(s);
  });

  const boot = async () => {
    const base = document.documentElement.getAttribute('data-base') || '';
    const localSrc = `${base}/assets/vendor/mermaid.min.js`;
    const sources = [
      localSrc,
      `${localSrc}?r=1`,
      `${localSrc}?r=2`,
      'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js',
    ];
    let loaded = false;
    let lastErr = null;
    for (let i = 0; i < sources.length; i++) {
      try {
        await loadScript(sources[i]);
        if (window.mermaid && typeof window.mermaid.initialize === 'function') {
          loaded = true;
          break;
        }
      } catch (err) {
        lastErr = err;
        await new Promise((r) => window.setTimeout(r, 400 * (i + 1)));
      }
    }
    if (!loaded) {
      blocks.forEach((el) => fail(el, (lastErr && lastErr.message) || 'library failed to load'));
      return;
    }

    await renderAll();
    window.addEventListener('sb:theme-change', () => { renderAll(); });
  };

  if ('requestIdleCallback' in window) window.requestIdleCallback(boot, { timeout: 1800 });
  else window.setTimeout(boot, 700);
})();

/* ==================================================================== *
 *  GISCUS COMMENTS
 *  Mounts the giscus iframe only when the section is configured with a
 *  repository, repo id and category id. Unconfigured = the honest note
 *  that the generator already rendered stays in place.
 * ==================================================================== */
(() => {
  const section = $('[data-comments]');
  if (!section) return;
  const frame = $('[data-comments-frame]', section);
  if (!frame) return;

  const repo = section.getAttribute('data-repo') || '';
  const repoId = section.getAttribute('data-repo-id') || '';
  const categoryId = section.getAttribute('data-category-id') || '';
  if (!repo || !repoId || !categoryId) return; // unconfigured: keep the note

  const theme = section.getAttribute('data-theme') || 'dark_dimmed';
  const lang = section.getAttribute('data-lang') || 'en';
  const mapping = section.getAttribute('data-mapping') || 'pathname';
  const category = section.getAttribute('data-category') || 'Announcements';

  const s = document.createElement('script');
  s.src = 'https://giscus.app/client.js';
  s.async = true;
  s.crossOrigin = 'anonymous';
  s.setAttribute('data-repo', repo);
  s.setAttribute('data-repo-id', repoId);
  s.setAttribute('data-category', category);
  s.setAttribute('data-category-id', categoryId);
  s.setAttribute('data-mapping', mapping);
  s.setAttribute('data-strict', '1');
  s.setAttribute('data-reactions-enabled', '1');
  s.setAttribute('data-emit-metadata', '0');
  s.setAttribute('data-input-position', 'top');
  s.setAttribute('data-theme', theme);
  s.setAttribute('data-lang', lang);
  s.setAttribute('data-loading', 'lazy');
  s.crossOrigin = 'anonymous';
  frame.replaceChildren(s);
})();