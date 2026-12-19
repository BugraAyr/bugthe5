/* Main Dashboard Controller (index.html) */
(function () {
  const S = window.LbxdStore;
  const C = window.LbxdCharts;

  let dataset = null;
  let tmdbCache = {};
  let settings = S.getSettings();
  let entries = [];
  let years = [];
  let focusYear = new Date().getFullYear();
  let activeTab = 'stats';
  let queueSort = { col: 'date', dir: 'desc' };
  let queueSearch = '';
  let queueView = 'table';

  const TAB_META = {
    stats: { title: '📊 Stats', sub: 'Overview of your Letterboxd diary, ratings & watching habits' },
    cinema: { title: '🍿 Cinema', sub: 'Theatrical visits, marathons, streaks & venue progress' },
    stream: { title: '💳 Stream', sub: 'Streaming & Plex/local watching history' },
    technical: { title: '🔬 Technical', sub: 'Directors, actors, genres, countries, languages & crowd comparison' },
    tracking: { title: '🎯 Tracking', sub: 'Completion progress across your Letterboxd lists & decades' },
    queue: { title: '⏳ Queue', sub: 'Watchlist prioritization, search & random picker' },
    lifetime_diary: { title: '📅 Lifetime Diary', sub: 'Multi-year calendar heatmaps across your entire diary' },
    cinema_map: { title: '📍 Cinema History', sub: 'Tag & venue breakdown across your theater visits' },
    year_review: { title: '📱 Mobile Summary', sub: 'Live preview of your mobile-first Year in Review' }
  };

  async function init() {
    settings = S.getSettings();
    dataset = await S.loadActiveDataset();
    tmdbCache = await S.loadTmdbCache();
    recompute();
    wireUI();
    readHash();
    render();
    if (settings.autoSyncRss && settings.letterboxdUsername) {
      runRssSync(true);
    }
  }

  async function runRssSync(silent = false) {
    const statusEl = document.getElementById('sync-status');
    const user = (settings.letterboxdUsername || '').trim();
    if (!user) {
      if (!silent) {
        document.getElementById('btn-open-settings').click();
        document.getElementById('set-lbxd-username').focus();
      }
      return;
    }
    if (statusEl) statusEl.textContent = 'Syncing…';
    try {
      const res = await S.syncFromRSS(dataset, user);
      dataset = res.dataset;
      tmdbCache = res.tmdbCache;
      settings = S.getSettings();
      recompute();
      render();
      if (statusEl) statusEl.textContent = res.added > 0 ? `+${res.added} new from @${user}` : `Up to date (@${user})`;
    } catch (err) {
      if (statusEl) statusEl.textContent = silent ? '' : `Sync failed: ${err.message}`;
    }
  }

  function recompute() {
    entries = S.enrichEntries(dataset, tmdbCache, settings);
    years = S.getAvailableYears(entries);
    if (!years.length) years = [new Date().getFullYear()];
    if (!years.includes(focusYear)) focusYear = years[0];

    const name = dataset.isDemo ? 'Demo' : (settings.profileName || dataset.profileName || 'My');
    document.getElementById('brand-title').textContent = `${name} · lbxd Stats`;
    document.title = `${name} · lbxd Stats`;

    const banner = document.getElementById('demo-banner');
    banner.style.display = dataset.isDemo ? 'flex' : 'none';

    const sel = document.getElementById('year-selector');
    sel.innerHTML = years.map(y => `<option value="${y}" ${y === focusYear ? 'selected' : ''}>${y}</option>`).join('');

    renderLegend();
  }

  function renderLegend() {
    const counts = { cinema: 0, stream: 0, plex: 0, other: 0 };
    const tagCounts = {};
    entries.forEach(e => {
      counts[e.venue] = (counts[e.venue] || 0) + 1;
      (e.tags || []).forEach(t => { tagCounts[t] = (tagCounts[t] || 0) + 1; });
    });

    document.getElementById('legend-venues').innerHTML = Object.entries(S.VENUE_META).map(([k, m]) => `
      <div class="legend-item">
        <div class="legend-item-left">
          <span class="legend-swatch" style="background:${m.color}"></span>
          <span class="legend-name">${m.emoji} ${m.label}</span>
        </div>
        <span class="legend-count">${counts[k] || 0}</span>
      </div>
    `).join('');

    const topTags = Object.entries(tagCounts).sort((a, b) => b[1] - a[1]).slice(0, 18);
    document.getElementById('legend-tags').innerHTML = topTags.length ? topTags.map(([tag, cnt]) => {
      const v = S.classifyVenue([tag], settings);
      const color = S.VENUE_META[v].color;
      return `
        <div class="legend-item">
          <div class="legend-item-left">
            <span class="legend-swatch" style="background:${color}"></span>
            <span class="legend-name" title="${S.escapeHtml(tag)}">${S.escapeHtml(tag)}</span>
          </div>
          <span class="legend-count">${cnt}</span>
        </div>
      `;
    }).join('') : '<div style="font-size:0.78rem;color:var(--text-dim);">No tags found in diary</div>';
  }

  function readHash() {
    const h = window.location.hash.replace('#', '');
    if (TAB_META[h]) activeTab = h;
    updateNavActive();
  }

  function updateNavActive() {
    document.querySelectorAll('.nav-item').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === activeTab);
    });
    const meta = TAB_META[activeTab] || TAB_META.stats;
    document.getElementById('page-heading').textContent = meta.title;
    document.getElementById('page-subtitle').textContent = meta.sub;
  }

  function wireUI() {
    const shell = document.getElementById('app-shell');
    document.getElementById('sidebar-toggle').addEventListener('click', () => {
      shell.classList.toggle('sidebar-collapsed');
      setTimeout(() => window.dispatchEvent(new Event('resize')), 220);
    });
    document.getElementById('btn-toggle-legend').addEventListener('click', () => {
      shell.classList.toggle('legend-hidden');
      setTimeout(() => window.dispatchEvent(new Event('resize')), 220);
    });

    document.querySelectorAll('.nav-item').forEach(btn => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.tab;
        window.location.hash = activeTab;
        updateNavActive();
        render();
      });
    });

    document.getElementById('year-selector').addEventListener('change', e => {
      focusYear = parseInt(e.target.value, 10);
      render();
    });

    // Modals
    const openImport = () => document.getElementById('import-modal').classList.add('open');
    document.getElementById('btn-open-import').addEventListener('click', openImport);
    document.getElementById('btn-top-import').addEventListener('click', openImport);
    document.getElementById('btn-banner-import').addEventListener('click', openImport);
    document.getElementById('btn-sync-rss').addEventListener('click', () => runRssSync(false));
    document.getElementById('btn-open-settings').addEventListener('click', () => {
      document.getElementById('set-profile-name').value = settings.profileName || '';
      document.getElementById('set-lbxd-username').value = settings.letterboxdUsername || '';
      document.getElementById('set-auto-sync').checked = settings.autoSyncRss !== false;
      document.getElementById('set-cinema-tags').value = settings.cinemaTags || '';
      document.getElementById('set-stream-tags').value = settings.streamTags || '';
      document.getElementById('set-plex-tags').value = settings.plexTags || '';
      document.getElementById('set-tmdb-key').value = settings.tmdbApiKey || '';
      document.getElementById('tmdb-status').textContent = '';
      document.getElementById('settings-modal').classList.add('open');
    });

    document.querySelectorAll('[data-close]').forEach(btn => {
      btn.addEventListener('click', () => document.getElementById(btn.dataset.close).classList.remove('open'));
    });
    document.querySelectorAll('.modal-backdrop').forEach(bd => {
      bd.addEventListener('click', e => {
        if (e.target === bd) bd.classList.remove('open');
      });
    });

    // Dropzone & file upload
    const dz = document.getElementById('dropzone');
    const fi = document.getElementById('file-input');
    const status = document.getElementById('import-status');

    dz.addEventListener('click', () => fi.click());
    dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('dragover'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz.addEventListener('drop', e => {
      e.preventDefault();
      dz.classList.remove('dragover');
      handleImport(e.dataTransfer.files);
    });
    fi.addEventListener('change', () => handleImport(fi.files));

    async function handleImport(files) {
      if (!files || !files.length) return;
      status.textContent = 'Parsing Letterboxd files…';
      try {
        dataset = await S.importFiles(files);
        settings = S.getSettings();
        status.textContent = `Imported ${dataset.diary.length} diary logs, ${dataset.watched.length} watched films, ${dataset.watchlist.length} watchlist items, and ${dataset.lists.length} lists!`;
        recompute();
        render();
        setTimeout(() => document.getElementById('import-modal').classList.remove('open'), 900);
      } catch (err) {
        status.textContent = `Error: ${err.message}`;
      }
    }

    // Save settings
    document.getElementById('btn-save-settings').addEventListener('click', () => {
      const prevUser = settings.letterboxdUsername;
      settings = S.saveSettings({
        profileName: document.getElementById('set-profile-name').value.trim() || 'My',
        letterboxdUsername: document.getElementById('set-lbxd-username').value.trim().replace(/^@/, ''),
        autoSyncRss: document.getElementById('set-auto-sync').checked,
        cinemaTags: document.getElementById('set-cinema-tags').value.trim(),
        streamTags: document.getElementById('set-stream-tags').value.trim(),
        plexTags: document.getElementById('set-plex-tags').value.trim(),
        tmdbApiKey: document.getElementById('set-tmdb-key').value.trim()
      });
      recompute();
      render();
      document.getElementById('settings-modal').classList.remove('open');
      if (settings.letterboxdUsername && settings.letterboxdUsername !== prevUser) {
        runRssSync(false);
      }
    });

    // Clear data
    document.getElementById('btn-clear-data').addEventListener('click', async () => {
      if (!confirm('Clear your imported data and return to the demo dataset?')) return;
      dataset = await S.clearActiveDataset();
      recompute();
      render();
      document.getElementById('settings-modal').classList.remove('open');
    });

    // TMDB enrichment
    document.getElementById('btn-enrich-tmdb').addEventListener('click', async () => {
      const apiKey = document.getElementById('set-tmdb-key').value.trim();
      const statusEl = document.getElementById('tmdb-status');
      const wrap = document.getElementById('tmdb-progress-wrap');
      const bar = document.getElementById('tmdb-progress-bar');
      if (!apiKey) {
        statusEl.textContent = 'Enter a TMDB API key first.';
        return;
      }
      settings = S.saveSettings({ tmdbApiKey: apiKey });
      wrap.style.display = 'block';
      bar.style.width = '5%';
      statusEl.textContent = 'Starting TMDB sync…';
      try {
        tmdbCache = await S.enrichWithTMDB(dataset, apiKey, (done, total, title) => {
          const pct = total ? Math.round((done / total) * 100) : 100;
          bar.style.width = pct + '%';
          statusEl.textContent = `${done}/${total} · ${title}`;
        });
        statusEl.textContent = 'TMDB enrichment complete!';
        bar.style.width = '100%';
        recompute();
        render();
      } catch (err) {
        statusEl.textContent = err.message;
      }
    });

    window.addEventListener('hashchange', () => {
      readHash();
      render();
    });
  }

  function render() {
    const container = document.getElementById('tab-content');
    if (activeTab === 'stats') renderStats(container);
    else if (activeTab === 'cinema') renderCinema(container);
    else if (activeTab === 'stream') renderStream(container);
    else if (activeTab === 'technical') renderTechnical(container);
    else if (activeTab === 'tracking') renderTracking(container);
    else if (activeTab === 'queue') renderQueue(container);
    else if (activeTab === 'lifetime_diary') renderLifetimeDiary(container);
    else if (activeTab === 'cinema_map') renderCinemaMap(container);
    else if (activeTab === 'year_review') renderMobileSummary(container);
  }

  /* 1. STATS TAB */
  function renderStats(el) {
    const totalFilms = dataset.watched.length || new Set(entries.map(e => S.filmKey(e.name, e.year))).size;
    const totalLogs = entries.length;
    const ratings = entries.map(e => e.rating).filter(r => r != null && !isNaN(r));
    const avg = S.mean(ratings);
    const sd = S.stddev(ratings);
    const med = S.median(ratings);

    const prevYear = years.includes(focusYear - 1) ? focusYear - 1 : focusYear;
    const curEntries = entries.filter(e => e.watchYear === focusYear);
    const prevEntries = entries.filter(e => e.watchYear === prevYear);

    const refDate = entries.length ? entries[entries.length - 1].date : new Date().toISOString().slice(0, 10);
    const refDt = new Date(refDate + 'T00:00:00');
    const cutoff = new Date(refDt);
    cutoff.setDate(cutoff.getDate() - 29);
    const cutoffStr = cutoff.toISOString().slice(0, 10);
    const last30 = entries.filter(e => e.date >= cutoffStr && e.date <= refDate);
    const active30Days = new Set(last30.map(e => e.date)).size;

    const topAll = [...entries].filter(e => e.rating != null).sort((a, b) => b.rating - a.rating || b.date.localeCompare(a.date)).slice(0, 11);
    const topYear = curEntries.filter(e => e.rating != null && e.year === focusYear).sort((a, b) => b.rating - a.rating || b.date.localeCompare(a.date)).slice(0, 11);
    const topYearFallback = topYear.length ? topYear : curEntries.filter(e => e.rating != null).sort((a, b) => b.rating - a.rating).slice(0, 11);

    // Best Years / Decades
    const byYear = {};
    entries.forEach(e => {
      if (!e.year || e.rating == null) return;
      if (!byYear[e.year]) byYear[e.year] = [];
      byYear[e.year].push(e.rating);
    });
    const bestYears = Object.entries(byYear)
      .filter(([, arr]) => arr.length >= 2)
      .map(([y, arr]) => ({ year: y, count: arr.length, avg: S.mean(arr) }))
      .sort((a, b) => b.avg - a.avg).slice(0, 8);

    const byDecade = {};
    entries.forEach(e => {
      if (!e.year || e.rating == null) return;
      const dec = Math.floor(e.year / 10) * 10 + 's';
      if (!byDecade[dec]) byDecade[dec] = [];
      byDecade[dec].push(e.rating);
    });
    const bestDecades = Object.entries(byDecade)
      .map(([d, arr]) => ({ decade: d, count: arr.length, avg: S.mean(arr) }))
      .sort((a, b) => b.avg - a.avg);

    el.innerHTML = `
      <div class="kpi-strip">
        <div class="kpi-card">
          <span class="kpi-label">Total Films</span>
          <span class="kpi-value accent-green">${totalFilms.toLocaleString()}</span>
          <span class="kpi-sub">${curEntries.length} logged in ${focusYear}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Diary Logs</span>
          <span class="kpi-value accent-cyan">${totalLogs.toLocaleString()}</span>
          <span class="kpi-sub">${entries.filter(e => e.rewatch).length} rewatches</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Average Rating</span>
          <span class="kpi-value accent-gold">${avg.toFixed(2)} <span style="font-size:0.95rem;">± ${sd.toFixed(2)}</span></span>
          <span class="kpi-sub">${S.formatStars(Math.round(avg * 2) / 2)} across ${ratings.length} rated</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Median Rating</span>
          <span class="kpi-value">${med.toFixed(1)}</span>
          <span class="kpi-sub">${entries.filter(e => e.liked).length} ♥ liked · ${entries.filter(e => e.reviewed).length} reviews</span>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">${prevEntries.length} watching activities in ${prevYear}</h3>
          </div>
          <div id="hm-prev"></div>
        </div>
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">${curEntries.length} watching activities in ${focusYear}</h3>
          </div>
          <div id="hm-cur"></div>
        </div>
      </div>

      <div class="grid-4">
        <div class="card"><div class="card-header"><h3 class="card-title">All-time Mix</h3></div><div class="chart-box sm" id="donut-all"></div></div>
        <div class="card"><div class="card-header"><h3 class="card-title">${prevYear} Mix</h3></div><div class="chart-box sm" id="donut-prev"></div></div>
        <div class="card"><div class="card-header"><h3 class="card-title">${focusYear} Mix</h3></div><div class="chart-box sm" id="donut-cur"></div></div>
        <div class="card"><div class="card-header"><h3 class="card-title">Last 30 Days</h3></div><div class="chart-box sm" id="donut-30"></div></div>
      </div>

      <div class="grid-asymmetric">
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Category Activity (By Year)</h3>
          </div>
          <div class="chart-box" id="chart-cat-year"></div>
        </div>
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Last 30 days (${active30Days ? (last30.length / active30Days).toFixed(2) : '0.00'} films / active day)</h3>
          </div>
          <div class="chart-box" id="chart-last30"></div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header"><h3 class="card-title">${focusYear} Monthly (💳 ↑ · 🍿 ↓)</h3></div>
          <div class="chart-box" id="chart-monthly-div"></div>
        </div>
        <div class="card">
          <div class="card-header"><h3 class="card-title">Day of Week (${focusYear})</h3></div>
          <div class="chart-box" id="chart-dow"></div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header"><h3 class="card-title">Release Years (All-time)</h3></div>
          <div class="chart-box" id="chart-rel-years"></div>
        </div>
        <div class="card">
          <div class="card-header"><h3 class="card-title">Ratings Distribution (All-time)</h3></div>
          <div class="chart-box" id="chart-ratings"></div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header"><h3 class="card-title">Best Years (min. 2 rated)</h3></div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Year</th><th class="num">Films</th><th class="num">Avg ★</th></tr></thead>
              <tbody>${bestYears.map(r => `<tr><td>${r.year}</td><td class="num">${r.count}</td><td class="num stars gold">${r.avg.toFixed(2)}</td></tr>`).join('')}</tbody>
            </table>
          </div>
        </div>
        <div class="card">
          <div class="card-header"><h3 class="card-title">Best Decades</h3></div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Decade</th><th class="num">Films</th><th class="num">Avg ★</th></tr></thead>
              <tbody>${bestDecades.map(r => `<tr><td>${r.decade}</td><td class="num">${r.count}</td><td class="num stars gold">${r.avg.toFixed(2)}</td></tr>`).join('')}</tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header"><h3 class="card-title">Top 11 Rated (All-time)</h3></div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>#</th><th>Film</th><th>Rating</th><th>Tags</th></tr></thead>
              <tbody>${topAll.map((f, i) => `
                <tr>
                  <td>${i + 1}</td>
                  <td><strong>${S.escapeHtml(f.name)}</strong> <span style="color:var(--text-dim)">${f.year || ''}</span></td>
                  <td class="stars">${S.formatStars(f.rating)}</td>
                  <td>${(f.tags || []).slice(0, 2).map(t => `<span class="tag-chip ${f.venue}">${S.escapeHtml(t)}</span>`).join('')}</td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
        <div class="card">
          <div class="card-header"><h3 class="card-title">${topYear.length ? `Top Rated in Release Year ${focusYear}` : `Top Rated Logged in ${focusYear}`}</h3></div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>#</th><th>Film</th><th>Rating</th><th>Date</th></tr></thead>
              <tbody>${topYearFallback.map((f, i) => `
                <tr>
                  <td>${i + 1}</td>
                  <td><strong>${S.escapeHtml(f.name)}</strong> <span style="color:var(--text-dim)">${f.year || ''}</span></td>
                  <td class="stars">${S.formatStars(f.rating)}</td>
                  <td style="color:var(--text-dim)">${f.date}</td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    C.renderCalendarHeatmap('hm-prev', prevYear, entries, 'green');
    C.renderCalendarHeatmap('hm-cur', focusYear, entries, 'green');
    C.renderVenueDonut('donut-all', entries, 'all');
    C.renderVenueDonut('donut-prev', prevEntries, String(prevYear));
    C.renderVenueDonut('donut-cur', curEntries, String(focusYear));
    C.renderVenueDonut('donut-30', last30, '30d');
    C.renderStackedByYear('chart-cat-year', entries);
    C.renderLast30Days('chart-last30', entries, refDate);
    C.renderMonthlyDiverging('chart-monthly-div', entries, focusYear);
    C.renderDowStacked('chart-dow', curEntries);
    C.renderReleaseYears('chart-rel-years', entries);
    C.renderRatingsHistogram('chart-ratings', entries);
  }

  /* 2. CINEMA TAB */
  function renderCinema(el) {
    const cine = entries.filter(e => e.venue === 'cinema');
    const cineDates = Array.from(new Set(cine.map(e => e.date))).sort();
    const streaks = S.computeStreaks(cineDates);
    const marathons = S.getMarathons(cine, 2).slice(0, 5);
    const latest = [...cine].sort((a, b) => b.date.localeCompare(a.date));

    el.innerHTML = `
      <div class="kpi-strip">
        <div class="kpi-card"><span class="kpi-label">Cinema Visits</span><span class="kpi-value accent-green">${cine.length}</span><span class="kpi-sub">🍿 All-time</span></div>
        <div class="kpi-card"><span class="kpi-label">Cinema Days</span><span class="kpi-value">${cineDates.length}</span><span class="kpi-sub">Unique dates</span></div>
        <div class="kpi-card"><span class="kpi-label">Avg Gap</span><span class="kpi-value accent-cyan">${streaks.avgGap.toFixed(1)}d</span><span class="kpi-sub">Between visits</span></div>
        <div class="kpi-card"><span class="kpi-label">Longest Streak</span><span class="kpi-value accent-gold">${streaks.longest}d</span><span class="kpi-sub">Consecutive days</span></div>
      </div>

      ${latest.length ? `
        <div class="card mb-14">
          <div class="card-header"><h3 class="card-title">Last Cinema Visits</h3><span class="card-meta">Click any card to open on Letterboxd</span></div>
          <div class="poster-strip">${C.buildPosterStrip(latest, 14)}</div>
        </div>
        <div class="grid-2">
          <div class="card"><div class="card-header"><h3 class="card-title">Cinema Visits by Year</h3></div><div class="chart-box" id="cine-by-year"></div></div>
          <div class="card"><div class="card-header"><h3 class="card-title">${focusYear} Cumulative Progress</h3></div><div class="chart-box" id="cine-cum"></div></div>
        </div>
        <div class="grid-2">
          <div class="card"><div class="card-header"><h3 class="card-title">${focusYear} by Month</h3></div><div class="chart-box" id="cine-month"></div></div>
          <div class="card"><div class="card-header"><h3 class="card-title">Cinema Visits by Weekday</h3></div><div class="chart-box" id="cine-dow"></div></div>
        </div>
        <div class="card">
          <div class="card-header"><h3 class="card-title">Top 5 Cinema Marathons</h3></div>
          <div class="marathon-list">
            ${marathons.length ? marathons.map((m, i) => `
              <div class="marathon-item">
                <div class="marathon-head">
                  <strong>${['🥇', '🥈', '🥉', '4.', '5.'][i]} ${m.count}🍿-in-1 day</strong>
                  <span style="color:var(--text-dim)">${m.date}</span>
                </div>
                <div class="marathon-films">${m.films.map(f => `<span class="marathon-pill">${S.escapeHtml(f.name)}</span>`).join('')}</div>
              </div>`).join('') : '<div class="card-meta">No multi-film cinema days yet.</div>'}
          </div>
        </div>
      ` : `<div class="card empty-state"><h3>No cinema entries detected</h3><p>Add tags like <code>cinema</code>, <code>imax</code>, or <code>theater</code> to your Letterboxd diary logs, or customize Cinema tags in <strong>Settings</strong>.</p></div>`}
    `;

    if (latest.length) {
      C.renderStackedByYear('cine-by-year', cine, ['cinema']);
      C.renderCumulativeProgress('cine-cum', cine, focusYear, '#00C030');
      C.renderMonthlyStacked('cine-month', cine, focusYear, '#00C030');
      C.renderDowStacked('cine-dow', cine);
    }
  }

  /* 3. STREAM TAB */
  function renderStream(el) {
    const stream = entries.filter(e => e.venue === 'stream' || e.venue === 'plex');
    const sDates = Array.from(new Set(stream.map(e => e.date))).sort();
    const streaks = S.computeStreaks(sDates);
    const latest = [...stream].sort((a, b) => b.date.localeCompare(a.date));

    el.innerHTML = `
      <div class="kpi-strip">
        <div class="kpi-card"><span class="kpi-label">Stream / Plex Logs</span><span class="kpi-value accent-cyan">${stream.length}</span><span class="kpi-sub">💳 ${stream.filter(e => e.venue === 'stream').length} · 🌐 ${stream.filter(e => e.venue === 'plex').length}</span></div>
        <div class="kpi-card"><span class="kpi-label">Stream Days</span><span class="kpi-value">${sDates.length}</span><span class="kpi-sub">Unique dates</span></div>
        <div class="kpi-card"><span class="kpi-label">Avg Gap</span><span class="kpi-value accent-green">${streaks.avgGap.toFixed(1)}d</span><span class="kpi-sub">Between sessions</span></div>
        <div class="kpi-card"><span class="kpi-label">Longest Streak</span><span class="kpi-value accent-gold">${streaks.longest}d</span><span class="kpi-sub">Consecutive days</span></div>
      </div>

      ${latest.length ? `
        <div class="card mb-14">
          <div class="card-header"><h3 class="card-title">Recent Streams &amp; Plex Watches</h3></div>
          <div class="poster-strip">${C.buildPosterStrip(latest, 14)}</div>
        </div>
        <div class="grid-2">
          <div class="card"><div class="card-header"><h3 class="card-title">Stream &amp; Plex by Year</h3></div><div class="chart-box" id="stream-by-year"></div></div>
          <div class="card"><div class="card-header"><h3 class="card-title">${focusYear} Cumulative Progress</h3></div><div class="chart-box" id="stream-cum"></div></div>
        </div>
        <div class="card">
          <div class="card-header"><h3 class="card-title">${focusYear} Monthly Activity</h3></div>
          <div class="chart-box" id="stream-month"></div>
        </div>
      ` : `<div class="card empty-state"><h3>No streaming entries detected</h3><p>Add tags like <code>netflix</code>, <code>mubi</code>, <code>stream</code>, or <code>plex</code> to your diary logs, or customize tags in <strong>Settings</strong>.</p></div>`}
    `;

    if (latest.length) {
      C.renderStackedByYear('stream-by-year', stream, ['stream', 'plex']);
      C.renderCumulativeProgress('stream-cum', stream, focusYear, '#40BCF4');
      C.renderMonthlyStacked('stream-month', stream, focusYear, '#40BCF4');
    }
  }

  /* 4. TECHNICAL TAB */
  function renderTechnical(el) {
    const withMeta = entries.filter(e => e.tmdb && !e.tmdb.notFound && !e.tmdb.error);
    const tally = (fn) => {
      const map = {};
      withMeta.forEach(e => {
        (fn(e.tmdb) || []).forEach(k => { map[k] = (map[k] || 0) + 1; });
      });
      return Object.entries(map).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
    };

    const directors = tally(m => m.directors);
    const genres = tally(m => m.genres);
    const countries = tally(m => m.countries);
    const languages = tally(m => m.languages);
    const actors = tally(m => m.cast);

    const hasCrowd = withMeta.filter(e => e.rating != null && e.tmdb.voteAverage != null);

    el.innerHTML = `
      ${!withMeta.length ? `
        <div class="demo-banner">
          <div><strong>Want Directors, Actors, Genres &amp; Crowd Comparison?</strong> Add your free TMDB API key in <strong>Settings &amp; TMDB</strong> and click <em>Enrich Films</em>.</div>
          <button class="btn btn-cyan btn-sm" id="btn-tech-settings">Open TMDB Settings</button>
        </div>` : ''}

      <div class="grid-2">
        <div class="card"><div class="card-header"><h3 class="card-title">Most Watched Directors</h3></div><div class="chart-box lg" id="tech-dir"></div></div>
        <div class="card"><div class="card-header"><h3 class="card-title">Most Watched Genres</h3></div><div class="chart-box lg" id="tech-genre"></div></div>
      </div>
      <div class="grid-2">
        <div class="card"><div class="card-header"><h3 class="card-title">Countries</h3></div><div class="chart-box lg" id="tech-country"></div></div>
        <div class="card"><div class="card-header"><h3 class="card-title">Languages</h3></div><div class="chart-box lg" id="tech-lang"></div></div>
      </div>
      <div class="grid-2">
        <div class="card"><div class="card-header"><h3 class="card-title">Mine (★ 0–5) vs Crowd (TMDB 0–10)</h3></div><div class="chart-box lg" id="tech-crowd"></div></div>
        <div class="card"><div class="card-header"><h3 class="card-title">Most Watched Actors</h3></div><div class="chart-box lg" id="tech-cast"></div></div>
      </div>
    `;

    const btnSet = document.getElementById('btn-tech-settings');
    if (btnSet) btnSet.addEventListener('click', () => document.getElementById('btn-open-settings').click());

    if (directors.length) C.renderHorizontalBars('tech-dir', directors, '#00ff9f');
    if (genres.length) C.renderHorizontalBars('tech-genre', genres, '#40BCF4');
    if (countries.length) C.renderHorizontalBars('tech-country', countries, '#FFD700');
    if (languages.length) C.renderHorizontalBars('tech-lang', languages, '#FF8000');
    if (actors.length) C.renderHorizontalBars('tech-cast', actors, '#a371f7');
    else {
      const castEl = document.getElementById('tech-cast');
      if (castEl) castEl.innerHTML = '<div class="empty-state" style="padding:28px 14px;"><p>Add a free TMDB API key in <strong>Settings &amp; TMDB</strong> and click <em>Enrich Films</em> to populate actor statistics.</p></div>';
    }

    if (hasCrowd.length) {
      C.safePlot('tech-crowd', [{
        type: 'scatter',
        mode: 'markers',
        x: hasCrowd.map(e => e.tmdb.voteAverage / 2),
        y: hasCrowd.map(e => e.rating),
        text: hasCrowd.map(e => `${e.name} (${e.year})`),
        marker: { color: '#00e5ff', size: 7, opacity: 0.7 },
        hovertemplate: '<b>%{text}</b><br>Crowd: %{x:.2f}★<br>Mine: %{y:.1f}★<extra></extra>'
      }, {
        type: 'scatter',
        mode: 'lines',
        x: [1, 5],
        y: [1, 5],
        line: { color: '#6c757d', dash: 'dot', width: 1 },
        hoverinfo: 'skip',
        showlegend: false
      }], {
        xaxis: { title: 'TMDB Crowd (÷2)', range: [1.5, 5.2] },
        yaxis: { title: 'My Rating', range: [0.5, 5.2] },
        margin: { l: 44, r: 16, t: 10, b: 40 },
        showlegend: false
      });
    }
  }

  /* 5. TRACKING TAB */
  function renderTracking(el) {
    const watchedKeys = new Set([
      ...entries.map(e => S.filmKey(e.name, e.year)),
      ...(dataset.watched || []).map(w => S.filmKey(w.name, w.year))
    ]);

    const listCards = (dataset.lists || []).map((list, idx) => {
      const done = list.films.filter(f => watchedKeys.has(S.filmKey(f.name, f.year))).length;
      const palette = ['#00ff9f', '#40BCF4', '#FFD700', '#FF8000', '#a371f7'];
      return C.svgRingCard(list.name, done, list.films.length, palette[idx % palette.length]);
    }).join('');

    const decadeCounts = {};
    entries.forEach(e => {
      if (!e.year) return;
      const d = Math.floor(e.year / 10) * 10;
      decadeCounts[d] = (decadeCounts[d] || 0) + 1;
    });
    const decadeGoal = 25;
    const decCards = Object.keys(decadeCounts).map(Number).sort((a, b) => b - a).map(d =>
      C.svgRingCard(`${d}s Milestone`, Math.min(decadeCounts[d], decadeGoal), decadeGoal, '#00C030', `${decadeCounts[d]} logged`)
    ).join('');

    el.innerHTML = `
      <div class="card mb-14">
        <div class="card-header"><h3 class="card-title">Personal Tracking Lists (${(dataset.lists || []).length})</h3></div>
        ${listCards ? `<div class="rings-grid">${listCards}</div>` : '<div class="card-meta">No list CSV files found in your export.</div>'}
      </div>
      <div class="card">
        <div class="card-header"><h3 class="card-title">Decade Exploration Goals (${decadeGoal} films per decade)</h3></div>
        <div class="rings-grid">${decCards}</div>
      </div>
    `;
  }

  /* 6. QUEUE TAB */
  function renderQueue(el) {
    const raw = (dataset.watchlist || []).filter(w =>
      !queueSearch || w.name.toLowerCase().includes(queueSearch.toLowerCase())
    );
    const items = [...raw].sort((a, b) => {
      const dir = queueSort.dir === 'asc' ? 1 : -1;
      if (queueSort.col === 'name') return a.name.localeCompare(b.name) * dir;
      if (queueSort.col === 'year') return ((a.year || 0) - (b.year || 0)) * dir;
      return (a.date || '').localeCompare(b.date || '') * dir;
    });

    el.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Watchlist Queue (${items.length} films)</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input type="text" id="q-search" class="select-pill" placeholder="Search title…" value="${S.escapeHtml(queueSearch)}" style="min-width:170px;" />
            <button class="btn btn-cyan btn-sm" id="q-random">🎲 Pick Random</button>
            <div class="pill-group">
              <button class="pill-btn ${queueView === 'table' ? 'active' : ''}" id="q-view-table">Table</button>
              <button class="pill-btn ${queueView === 'cards' ? 'active' : ''}" id="q-view-cards">Cards</button>
            </div>
          </div>
        </div>
        <div id="q-random-result" style="margin-bottom:10px;"></div>
        ${queueView === 'table' ? `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th class="sortable" data-sort="name">Film</th>
                  <th class="sortable num" data-sort="year">Year</th>
                  <th class="sortable num" data-sort="date">Added</th>
                </tr>
              </thead>
              <tbody>
                ${items.slice(0, 150).map((w, i) => `
                  <tr>
                    <td>${i + 1}</td>
                    <td><a href="${S.escapeHtml(w.uri || '#')}" target="_blank" rel="noopener"><strong>${S.escapeHtml(w.name)}</strong></a></td>
                    <td class="num">${w.year || '—'}</td>
                    <td class="num" style="color:var(--text-dim)">${w.date || '—'}</td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        ` : `
          <div class="queue-cards">
            ${items.slice(0, 60).map(w => `
              <div class="queue-card">
                <strong style="font-size:0.9rem;">${S.escapeHtml(w.name)}</strong>
                <span style="font-size:0.78rem;color:var(--text-dim)">${w.year || '—'} · Added ${w.date || '—'}</span>
                ${w.uri ? `<a href="${S.escapeHtml(w.uri)}" target="_blank" rel="noopener" style="font-size:0.76rem;">Open on Letterboxd ↗</a>` : ''}
              </div>`).join('')}
          </div>
        `}
      </div>
    `;

    document.getElementById('q-search').addEventListener('input', e => {
      queueSearch = e.target.value;
      renderQueue(el);
    });
    document.getElementById('q-view-table').addEventListener('click', () => { queueView = 'table'; renderQueue(el); });
    document.getElementById('q-view-cards').addEventListener('click', () => { queueView = 'cards'; renderQueue(el); });
    document.getElementById('q-random').addEventListener('click', () => {
      if (!items.length) return;
      const pick = items[Math.floor(Math.random() * items.length)];
      document.getElementById('q-random-result').innerHTML = `
        <div class="demo-banner" style="margin-bottom:4px;">
          <div>🎬 Tonight's pick: <strong>${S.escapeHtml(pick.name)}</strong> (${pick.year || '—'})</div>
          ${pick.uri ? `<a class="btn btn-sm" href="${S.escapeHtml(pick.uri)}" target="_blank" rel="noopener">Open on Letterboxd</a>` : ''}
        </div>
      `;
    });
    el.querySelectorAll('[data-sort]').forEach(th => {
      th.addEventListener('click', () => {
        const col = th.dataset.sort;
        if (queueSort.col === col) queueSort.dir = queueSort.dir === 'asc' ? 'desc' : 'asc';
        else queueSort = { col, dir: 'desc' };
        renderQueue(el);
      });
    });
  }

  /* 7. LIFETIME DIARY TAB */
  function renderLifetimeDiary(el) {
    el.innerHTML = years.map(y => {
      const cnt = entries.filter(e => e.watchYear === y).length;
      return `
        <div class="card mb-14">
          <div class="card-header">
            <h3 class="card-title">${y} — ${cnt} Diary Entries</h3>
          </div>
          <div id="life-hm-${y}"></div>
        </div>
      `;
    }).join('');
    years.forEach(y => C.renderCalendarHeatmap(`life-hm-${y}`, y, entries, 'green'));
  }

  /* 8. CINEMA HISTORY TAB */
  function renderCinemaMap(el) {
    const cine = entries.filter(e => e.venue === 'cinema');
    const tagCounts = {};
    cine.forEach(e => (e.tags || []).forEach(t => { tagCounts[t] = (tagCounts[t] || 0) + 1; }));
    const sortedTags = Object.entries(tagCounts).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);

    el.innerHTML = `
      <div class="grid-asymmetric">
        <div class="card">
          <div class="card-header"><h3 class="card-title">Visits by Cinema / Tag</h3></div>
          <div class="chart-box lg" id="map-tag-bars"></div>
        </div>
        <div class="card">
          <div class="card-header"><h3 class="card-title">Tag Summary</h3></div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Tag / Venue</th><th class="num">Visits</th></tr></thead>
              <tbody>
                ${sortedTags.map(t => `<tr><td><span class="tag-chip cinema">${S.escapeHtml(t.label)}</span></td><td class="num">${t.value}</td></tr>`).join('') || '<tr><td colspan="2" style="color:var(--text-dim)">No cinema tags yet.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
    if (sortedTags.length) C.renderHorizontalBars('map-tag-bars', sortedTags, '#00C030');
  }

  /* 9. MOBILE SUMMARY TAB */
  function renderMobileSummary(el) {
    el.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Mobile Year in Review Preview</h3>
          <a class="btn btn-sm btn-cyan" href="year-in-review.html" target="_blank" rel="noopener">Open Full Page ↗</a>
        </div>
        <iframe class="yir-iframe" src="year-in-review.html#${focusYear}-all" title="Year in Review"></iframe>
      </div>
    `;
  }

  window.addEventListener('DOMContentLoaded', init);
})();
