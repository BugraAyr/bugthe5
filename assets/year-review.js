/* Mobile-first Year in Review Controller (year-in-review.html) */
(function () {
  const S = window.LbxdStore;
  const C = window.LbxdCharts;

  let dataset = null;
  let tmdbCache = {};
  let settings = S.getSettings();
  let entries = [];
  let years = [];
  let selectedYear = new Date().getFullYear();
  let selectedMode = 'all';

  async function init() {
    settings = S.getSettings();
    dataset = await S.loadActiveDataset();
    tmdbCache = await S.loadTmdbCache();
    entries = S.enrichEntries(dataset, tmdbCache, settings);
    years = S.getAvailableYears(entries);
    if (!years.length) years = [new Date().getFullYear()];
    selectedYear = years[0];

    readHash();

    const owner = dataset.isDemo ? 'Demo' : (settings.profileName || dataset.profileName || 'My');
    document.getElementById('yir-owner').textContent = `${owner}’s`;

    const yearSel = document.getElementById('yir-year');
    yearSel.innerHTML = years.map(y => `<option value="${y}" ${y === selectedYear ? 'selected' : ''}>${y}</option>`).join('');
    yearSel.addEventListener('change', e => {
      selectedYear = parseInt(e.target.value, 10);
      writeHash();
      render();
    });

    const modeSel = document.getElementById('yir-mode');
    modeSel.value = selectedMode;
    modeSel.addEventListener('change', e => {
      selectedMode = e.target.value;
      writeHash();
      render();
    });

    document.getElementById('yir-detail-close').addEventListener('click', () => {
      document.getElementById('yir-detail-modal').classList.remove('open');
    });
    document.getElementById('yir-detail-modal').addEventListener('click', e => {
      if (e.target.id === 'yir-detail-modal') e.currentTarget.classList.remove('open');
    });

    render();
  }

  function readHash() {
    const h = window.location.hash.replace('#', '');
    const m = h.match(/^(\d{4})-(all|cinema)$/);
    if (m) {
      const y = parseInt(m[1], 10);
      if (years.includes(y)) selectedYear = y;
      selectedMode = m[2];
    }
  }

  function writeHash() {
    window.location.hash = `${selectedYear}-${selectedMode}`;
  }

  function openDetail(title, html) {
    document.getElementById('yir-detail-title').textContent = title;
    document.getElementById('yir-detail-body').innerHTML = html;
    document.getElementById('yir-detail-modal').classList.add('open');
  }

  function estimateHours(list) {
    let mins = 0;
    list.forEach(e => {
      mins += (e.tmdb && e.tmdb.runtime) ? e.tmdb.runtime : 108;
    });
    return Math.round(mins / 60);
  }

  function render() {
    const owner = dataset.isDemo ? 'demo' : (settings.profileName || 'my').toLowerCase().replace(/\s+/g, '-');
    document.title = `${owner}-${selectedMode === 'cinema' ? 'cinema' : 'year'}-${selectedYear}`;
    document.getElementById('yir-subtitle').textContent = selectedMode === 'cinema'
      ? `A Cinema Year in Review · ${selectedYear}`
      : `A Year in Review · ${selectedYear}`;
    document.getElementById('yir-full-link').href = `index.html#${selectedMode === 'cinema' ? 'cinema' : 'stats'}`;

    const root = document.getElementById('yir-content');
    if (selectedMode === 'cinema') renderCinemaMode(root);
    else renderAllMode(root);
  }

  function renderCinemaMode(root) {
    const allCine = entries.filter(e => e.venue === 'cinema');
    const yearCine = allCine.filter(e => e.watchYear === selectedYear);
    const highlights = [...yearCine].sort((a, b) => (b.rating || 0) - (a.rating || 0) || b.date.localeCompare(a.date)).slice(0, 14);
    const uniqueDates = Array.from(new Set(yearCine.map(e => e.date))).sort();
    const streaks = S.computeStreaks(uniqueDates);
    const marathons = S.getMarathons(yearCine, 2).slice(0, 3);
    const hours = estimateHours(yearCine);

    const tagCounts = {};
    yearCine.forEach(e => (e.tags || []).forEach(t => { tagCounts[t] = (tagCounts[t] || 0) + 1; }));
    const tagList = Object.entries(tagCounts).sort((a, b) => b[1] - a[1]);

    root.innerHTML = `
      <div class="card mb-14">
        <div class="card-header"><h3 class="card-title">Cinema Highlights</h3><span class="card-meta">${yearCine.length} visits in ${selectedYear}</span></div>
        ${highlights.length ? `<div class="poster-strip">${C.buildPosterStrip(highlights, 14)}</div>` : '<div class="card-meta">No cinema logs for this year.</div>'}
      </div>

      <div class="card mb-14">
        <div class="card-header"><h3 class="card-title">${selectedYear} Cinema Calendar</h3></div>
        <div id="yir-hm"></div>
      </div>

      <div class="card mb-14">
        <div class="card-header"><h3 class="card-title">Cinema Visits by Year</h3></div>
        <div class="chart-box sm" id="yir-cine-year"></div>
      </div>

      <div class="grid-2">
        <div class="card"><div class="card-header"><h3 class="card-title">Progress — ${selectedYear}</h3></div><div class="chart-box sm" id="yir-cum"></div></div>
        <div class="card"><div class="card-header"><h3 class="card-title">${selectedYear} by Month</h3></div><div class="chart-box sm" id="yir-month"></div></div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header"><h3 class="card-title">Top 3 Marathons</h3></div>
          <div class="marathon-list">
            ${marathons.length ? marathons.map((m, i) => `
              <div class="marathon-item">
                <div class="marathon-head"><strong>${['🥇', '🥈', '🥉'][i]} ${m.count}🍿-in-1 day</strong><span style="color:var(--text-dim)">${m.date}</span></div>
                <div class="marathon-films">${m.films.map(f => `<span class="marathon-pill">${S.escapeHtml(f.name)}</span>`).join('')}</div>
              </div>`).join('') : '<div class="card-meta">No multi-film cinema days in this year.</div>'}
          </div>
        </div>
        <div class="card">
          <div class="card-header"><h3 class="card-title">${selectedYear} in Numbers</h3></div>
          <div class="yir-stats-grid">
            <button class="yir-stat-btn" id="stat-cine-visits"><div class="yir-stat-val" style="color:var(--neon)">${yearCine.length}</div><div class="yir-stat-lbl">🍿 cinema visits</div></button>
            <button class="yir-stat-btn" id="stat-cine-hours"><div class="yir-stat-val">${hours}</div><div class="yir-stat-lbl">hours watched</div></button>
            <button class="yir-stat-btn" id="stat-cine-days"><div class="yir-stat-val">${uniqueDates.length}</div><div class="yir-stat-lbl">cinema days</div></button>
            <button class="yir-stat-btn" id="stat-cine-tags"><div class="yir-stat-val" style="color:var(--cyan)">${tagList.length}</div><div class="yir-stat-lbl">tags / venues</div></button>
            <button class="yir-stat-btn" id="stat-cine-streak"><div class="yir-stat-val" style="color:var(--gold)">${streaks.longest}d</div><div class="yir-stat-lbl">🔥 longest streak</div></button>
            <button class="yir-stat-btn" id="stat-cine-rewatch"><div class="yir-stat-val">${yearCine.filter(e => e.rewatch).length}</div><div class="yir-stat-lbl">↺ rewatches</div></button>
          </div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card"><div class="card-header"><h3 class="card-title">All-time Cinema by Weekday</h3></div><div class="chart-box sm" id="yir-dow-all"></div></div>
        <div class="card"><div class="card-header"><h3 class="card-title">${selectedYear} Cinema by Weekday</h3></div><div class="chart-box sm" id="yir-dow-yr"></div></div>
      </div>
    `;

    C.renderCalendarHeatmap('yir-hm', selectedYear, yearCine, 'green');
    C.renderStackedByYear('yir-cine-year', allCine, ['cinema']);
    C.renderCumulativeProgress('yir-cum', yearCine, selectedYear, '#00C030');
    C.renderMonthlyStacked('yir-month', yearCine, selectedYear, '#00C030');
    C.renderDowStacked('yir-dow-all', allCine);
    C.renderDowStacked('yir-dow-yr', yearCine);

    document.getElementById('stat-cine-tags').addEventListener('click', () => {
      openDetail(`Cinema Tags & Venues (${selectedYear})`, tagList.length ? tagList.map(([t, c]) => `<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--border);"><span><span class="tag-chip cinema">${S.escapeHtml(t)}</span></span><strong>${c}</strong></div>`).join('') : 'No tags found.');
    });
  }

  function renderAllMode(root) {
    const yearEntries = entries.filter(e => e.watchYear === selectedYear);
    const throughYear = entries.filter(e => e.watchYear <= selectedYear);
    const highlights = [...yearEntries].sort((a, b) => (b.rating || 0) - (a.rating || 0) || b.date.localeCompare(a.date)).slice(0, 14);
    const recent = [...entries].sort((a, b) => b.date.localeCompare(a.date) || (b.loggedDate || '').localeCompare(a.loggedDate || '')).slice(0, 12);
    const uniqueDates = Array.from(new Set(yearEntries.map(e => e.date))).sort();
    const streaks = S.computeStreaks(uniqueDates);
    const byDate = S.groupByDate(yearEntries);
    const busiest = Object.values(byDate).reduce((m, arr) => Math.max(m, arr.length), 0);
    const hours = estimateHours(yearEntries);
    const dirs = new Set();
    const countries = new Set();
    yearEntries.forEach(e => {
      (e.tmdb?.directors || []).forEach(d => dirs.add(d));
      (e.tmdb?.countries || []).forEach(c => countries.add(c));
    });

    root.innerHTML = `
      <div class="card mb-14">
        <div class="card-header"><h3 class="card-title">🕒 Son İzlenenler</h3><span class="card-meta">${recent[0] ? `Son log: ${recent[0].date}` : ''}</span></div>
        <div class="poster-strip">${C.buildPosterStrip(recent, 12)}</div>
      </div>

      <div class="card mb-14">
        <div class="card-header"><h3 class="card-title">Highlights — ${selectedYear}</h3><span class="card-meta">${yearEntries.length} diary entries</span></div>
        <div class="poster-strip">${C.buildPosterStrip(highlights, 14)}</div>
      </div>

      <div class="card mb-14">
        <div class="card-header"><h3 class="card-title">${selectedYear} Diary Calendar</h3></div>
        <div id="yir-hm"></div>
      </div>

      <div class="card mb-14">
        <div class="card-header"><h3 class="card-title">Category Activity (🍿 · 💳 · 🌐)</h3></div>
        <div class="chart-box sm" id="yir-cat-year"></div>
      </div>

      <div class="grid-2">
        <div class="card"><div class="card-header"><h3 class="card-title">DOW — ${selectedYear} (${uniqueDates.length} m-days)</h3></div><div class="chart-box sm" id="yir-dow"></div></div>
        <div class="card"><div class="card-header"><h3 class="card-title">${selectedYear} (💳 ↑ · 🍿 ↓)</h3></div><div class="chart-box sm" id="yir-monthly"></div></div>
      </div>

      <div class="grid-2">
        <div style="display:flex;flex-direction:column;gap:14px;">
          <div class="card"><div class="card-header"><h3 class="card-title">Release Years — ${selectedYear}</h3></div><div class="chart-box sm" id="yir-rel"></div></div>
          <div class="card"><div class="card-header"><h3 class="card-title">Ratings — ${selectedYear}</h3></div><div class="chart-box sm" id="yir-rat"></div></div>
        </div>
        <div class="card">
          <div class="card-header"><h3 class="card-title">${selectedYear} in Numbers</h3></div>
          <div class="yir-stats-grid">
            <button class="yir-stat-btn" id="btn-all-entries"><div class="yir-stat-val" style="color:var(--neon)">${yearEntries.length}</div><div class="yir-stat-lbl">🎬 diary entries</div></button>
            <button class="yir-stat-btn"><div class="yir-stat-val">${hours}</div><div class="yir-stat-lbl">hours watched</div></button>
            <button class="yir-stat-btn"><div class="yir-stat-val">${uniqueDates.length}</div><div class="yir-stat-lbl">movie days</div></button>
            <button class="yir-stat-btn"><div class="yir-stat-val">${(yearEntries.length / 52).toFixed(1)}</div><div class="yir-stat-lbl">films a week</div></button>
            <button class="yir-stat-btn"><div class="yir-stat-val" style="color:var(--gold)">${streaks.longest}d</div><div class="yir-stat-lbl">🔥 longest streak</div></button>
            <button class="yir-stat-btn"><div class="yir-stat-val">${busiest}</div><div class="yir-stat-lbl">films busiest day</div></button>
            <button class="yir-stat-btn"><div class="yir-stat-val">${streaks.longestBreak}d</div><div class="yir-stat-lbl">longest break</div></button>
            <button class="yir-stat-btn"><div class="yir-stat-val">${yearEntries.filter(e => e.liked).length}</div><div class="yir-stat-lbl">♥ likes</div></button>
            <button class="yir-stat-btn"><div class="yir-stat-val">${yearEntries.filter(e => e.reviewed).length}</div><div class="yir-stat-lbl">reviews</div></button>
            <button class="yir-stat-btn"><div class="yir-stat-val">${yearEntries.filter(e => e.rewatch).length}</div><div class="yir-stat-lbl">↺ rewatches</div></button>
            <button class="yir-stat-btn" id="btn-all-dirs"><div class="yir-stat-val" style="color:var(--cyan)">${dirs.size || '—'}</div><div class="yir-stat-lbl">directors</div></button>
            <button class="yir-stat-btn" id="btn-all-countries"><div class="yir-stat-val" style="color:var(--lbxd-orange)">${countries.size || '—'}</div><div class="yir-stat-lbl">countries</div></button>
          </div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card"><div class="card-header"><h3 class="card-title">Through ${selectedYear}</h3></div><div class="chart-box sm" id="yir-donut-all"></div></div>
        <div class="card"><div class="card-header"><h3 class="card-title">${selectedYear} Mix</h3></div><div class="chart-box sm" id="yir-donut-yr"></div></div>
      </div>
    `;

    C.renderCalendarHeatmap('yir-hm', selectedYear, yearEntries, 'green');
    C.renderStackedByYear('yir-cat-year', entries);
    C.renderDowStacked('yir-dow', yearEntries);
    C.renderMonthlyDiverging('yir-monthly', entries, selectedYear);
    C.renderReleaseYears('yir-rel', yearEntries);
    C.renderRatingsHistogram('yir-rat', yearEntries);
    C.renderVenueDonut('yir-donut-all', throughYear, `≤${selectedYear}`);
    C.renderVenueDonut('yir-donut-yr', yearEntries, String(selectedYear));

    document.getElementById('btn-all-dirs').addEventListener('click', () => {
      const list = Array.from(dirs).sort();
      openDetail(`Directors in ${selectedYear}`, list.length ? list.map(d => `<div style="padding:3px 0;">${S.escapeHtml(d)}</div>`).join('') : 'Add a TMDB API key in Settings on the main dashboard to unlock director counts.');
    });
    document.getElementById('btn-all-countries').addEventListener('click', () => {
      const list = Array.from(countries).sort();
      openDetail(`Countries in ${selectedYear}`, list.length ? list.map(c => `<div style="padding:3px 0;">${S.escapeHtml(c)}</div>`).join('') : 'Add a TMDB API key in Settings on the main dashboard to unlock country counts.');
    });
  }

  window.addEventListener('DOMContentLoaded', init);
})();
