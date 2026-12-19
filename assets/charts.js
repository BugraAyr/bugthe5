/* Shared Plotly chart, calendar heatmap & SVG ring helpers */
(function (window) {
  const { VENUE_META, formatStars, escapeHtml } = window.LbxdStore;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  const BASE_LAYOUT = {
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: 'rgba(0,0,0,0)',
    font: { family: '"Segoe UI", system-ui, -apple-system, sans-serif', color: '#adb5bd', size: 11 },
    margin: { l: 38, r: 16, t: 18, b: 32 },
    hoverlabel: { bgcolor: '#0d1117', bordercolor: '#3c4652', font: { color: '#e9ecef', size: 12 } },
    xaxis: { gridcolor: 'rgba(48,54,61,0.45)', zerolinecolor: '#30363d' },
    yaxis: { gridcolor: 'rgba(48,54,61,0.45)', zerolinecolor: '#30363d' }
  };

  const PLOT_CONFIG = { responsive: true, displayModeBar: false };

  function mergeLayout(custom) {
    return {
      ...BASE_LAYOUT,
      ...custom,
      xaxis: { ...BASE_LAYOUT.xaxis, ...(custom.xaxis || {}) },
      yaxis: { ...BASE_LAYOUT.yaxis, ...(custom.yaxis || {}) },
      margin: { ...BASE_LAYOUT.margin, ...(custom.margin || {}) }
    };
  }

  function safePlot(elId, traces, layout) {
    const el = typeof elId === 'string' ? document.getElementById(elId) : elId;
    if (!el || !window.Plotly) return;
    Plotly.newPlot(el, traces, mergeLayout(layout || {}), PLOT_CONFIG);
  }

  /* Tooltip singleton for calendar heatmaps */
  function getTooltip() {
    let tip = document.getElementById('hm-tooltip');
    if (!tip) {
      tip = document.createElement('div');
      tip.id = 'hm-tooltip';
      tip.className = 'hm-tooltip';
      document.body.appendChild(tip);
    }
    return tip;
  }

  function renderCalendarHeatmap(container, year, entries, palette = 'green') {
    const el = typeof container === 'string' ? document.getElementById(container) : container;
    if (!el) return;

    const byDate = {};
    entries.forEach(e => {
      if (e.watchYear === year) {
        if (!byDate[e.date]) byDate[e.date] = [];
        byDate[e.date].push(e);
      }
    });

    const scales = {
      green: ['#21262d', '#0e4429', '#006d32', '#26a641', '#39d353'],
      blue: ['#21262d', '#0a3069', '#0550ae', '#218bff', '#58a6ff'],
      orange: ['#21262d', '#4d2400', '#8f4400', '#d96b00', '#ff9d3b']
    };
    const colors = scales[palette] || scales.green;

    const first = new Date(year, 0, 1);
    const startDow = (first.getDay() + 6) % 7; // Mon = 0
    const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    const totalDays = isLeap ? 366 : 365;

    let monthRowHtml = '';
    let lastMonth = -1;
    const totalCells = startDow + totalDays;
    const totalWeeks = Math.ceil(totalCells / 7);
    const monthLabels = new Array(totalWeeks).fill('');

    let cellsHtml = '';
    for (let i = 0; i < startDow; i++) {
      cellsHtml += '<div class="hm-cell empty"></div>';
    }

    for (let d = 0; d < totalDays; d++) {
      const dt = new Date(year, 0, 1 + d);
      const m = dt.getMonth();
      const day = dt.getDate();
      const key = `${year}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const weekIdx = Math.floor((startDow + d) / 7);
      if (m !== lastMonth) {
        monthLabels[weekIdx] = MONTHS[m];
        lastMonth = m;
      }
      const list = byDate[key] || [];
      const count = list.length;
      const lvl = count === 0 ? 0 : count === 1 ? 1 : count === 2 ? 2 : count === 3 ? 3 : 4;
      const bg = colors[lvl];
      const filmsJson = encodeURIComponent(JSON.stringify(list.slice(0, 6).map(f => `${f.name}${f.rating ? ` (${formatStars(f.rating)})` : ''}`)));
      cellsHtml += `<div class="hm-cell" style="background:${bg}" data-date="${key}" data-count="${count}" data-films="${filmsJson}"></div>`;
    }

    monthRowHtml = monthLabels.map(lbl => `<span>${lbl}</span>`).join('');
    el.innerHTML = `
      <div class="heatmap-wrap">
        <div class="heatmap-months" style="grid-template-columns: repeat(${totalWeeks}, 11px)">${monthRowHtml}</div>
        <div class="heatmap-grid">${cellsHtml}</div>
      </div>
      <div class="hm-legend">
        <span>Less</span>
        ${colors.map(c => `<span class="hm-legend-swatch" style="background:${c}"></span>`).join('')}
        <span>More</span>
      </div>
    `;

    const tip = getTooltip();
    el.querySelectorAll('.hm-cell:not(.empty)').forEach(cell => {
      cell.addEventListener('mouseenter', e => {
        const count = parseInt(cell.dataset.count, 10);
        const date = cell.dataset.date;
        const films = JSON.parse(decodeURIComponent(cell.dataset.films || '[]'));
        if (count === 0) {
          tip.innerHTML = `<strong>${date}</strong><br><span style="color:#8b949e">No films logged</span>`;
        } else {
          tip.innerHTML = `<strong>${date}</strong> · <span style="color:#00ff9f">${count} film${count > 1 ? 's' : ''}</span><br>${films.map(f => escapeHtml(f)).join('<br>')}${count > 6 ? `<br>…+${count - 6} more` : ''}`;
        }
        tip.style.display = 'block';
        positionTip(e);
      });
      cell.addEventListener('mousemove', positionTip);
      cell.addEventListener('mouseleave', () => { tip.style.display = 'none'; });
    });

    function positionTip(e) {
      const pad = 12;
      let x = e.clientX + pad;
      let y = e.clientY + pad;
      if (x + 250 > window.innerWidth) x = e.clientX - 240;
      if (y + 120 > window.innerHeight) y = e.clientY - 100;
      tip.style.left = x + 'px';
      tip.style.top = y + 'px';
    }
  }

  function renderVenueDonut(elId, entries, title) {
    const counts = { cinema: 0, stream: 0, plex: 0, other: 0 };
    entries.forEach(e => { counts[e.venue] = (counts[e.venue] || 0) + 1; });
    const keys = Object.keys(counts).filter(k => counts[k] > 0);
    if (!keys.length) {
      safePlot(elId, [], { title: { text: 'No data', font: { size: 12, color: '#6c757d' } } });
      return;
    }
    safePlot(elId, [{
      type: 'pie',
      hole: 0.62,
      labels: keys.map(k => `${VENUE_META[k].emoji} ${VENUE_META[k].label}`),
      values: keys.map(k => counts[k]),
      marker: { colors: keys.map(k => VENUE_META[k].color), line: { color: '#1c2128', width: 2 } },
      textinfo: 'percent',
      textposition: 'inside',
      insidetextorientation: 'horizontal',
      textfont: { color: '#e9ecef', size: 10 },
      hovertemplate: '%{label}: <b>%{value}</b> (%{percent})<extra></extra>'
    }], {
      margin: { l: 16, r: 16, t: 16, b: 16 },
      showlegend: false,
      annotations: [{
        text: `<b>${entries.length}</b><br><span style="font-size:10px;color:#8b949e">${title || 'logs'}</span>`,
        showarrow: false,
        font: { size: 14, color: '#e9ecef' }
      }]
    });
  }

  function renderStackedByYear(elId, entries, venues = ['cinema', 'stream', 'plex', 'other']) {
    const years = Array.from(new Set(entries.map(e => e.watchYear))).sort((a, b) => a - b);
    const traces = venues.map(v => {
      const vals = years.map(y => entries.filter(e => e.watchYear === y && e.venue === v).length);
      return {
        type: 'bar',
        name: `${VENUE_META[v].emoji} ${VENUE_META[v].label}`,
        x: years.map(y => `'${String(y).slice(2)}`),
        y: vals,
        marker: { color: VENUE_META[v].color }
      };
    }).filter(t => t.y.some(x => x > 0));

    safePlot(elId, traces, {
      barmode: 'stack',
      margin: { l: 36, r: 12, t: 12, b: 48 },
      legend: { orientation: 'h', y: -0.28, x: 0.5, xanchor: 'center', font: { size: 10 } }
    });
  }

  function renderMonthlyDiverging(elId, entries, year) {
    const filtered = entries.filter(e => e.watchYear === year);
    const cinema = MONTHS.map((_, m) => -filtered.filter(e => e.watchMonth === m && e.venue === 'cinema').length);
    const stream = MONTHS.map((_, m) => filtered.filter(e => e.watchMonth === m && e.venue === 'stream').length);
    const plex = MONTHS.map((_, m) => filtered.filter(e => e.watchMonth === m && e.venue === 'plex').length);
    const other = MONTHS.map((_, m) => filtered.filter(e => e.watchMonth === m && e.venue === 'other').length);

    safePlot(elId, [
      { type: 'bar', name: '🍿 Cinema', x: MONTHS, y: cinema, marker: { color: VENUE_META.cinema.color }, hovertemplate: '%{x}: %{customdata}<extra>Cinema</extra>', customdata: cinema.map(Math.abs) },
      { type: 'bar', name: '💳 Stream', x: MONTHS, y: stream, marker: { color: VENUE_META.stream.color } },
      { type: 'bar', name: '🌐 Plex', x: MONTHS, y: plex, marker: { color: VENUE_META.plex.color } },
      { type: 'bar', name: '🎬 Other', x: MONTHS, y: other, marker: { color: VENUE_META.other.color } }
    ], {
      barmode: 'relative',
      margin: { l: 36, r: 12, t: 10, b: 34 },
      yaxis: { tickformat: 'd' },
      legend: { orientation: 'h', y: -0.25, x: 0.5, xanchor: 'center', font: { size: 10 } }
    });
  }

  function renderMonthlyStacked(elId, entries, year, color = '#00C030') {
    const filtered = entries.filter(e => e.watchYear === year);
    const vals = MONTHS.map((_, m) => filtered.filter(e => e.watchMonth === m).length);
    safePlot(elId, [{
      type: 'bar',
      x: MONTHS,
      y: vals,
      marker: { color, line: { width: 0 } },
      hovertemplate: '%{x}: <b>%{y}</b><extra></extra>'
    }], {
      margin: { l: 34, r: 12, t: 10, b: 30 }
    });
  }

  function renderCumulativeProgress(elId, entries, year, color = '#00ff9f') {
    const filtered = entries.filter(e => e.watchYear === year);
    const cum = [];
    let running = 0;
    for (let m = 0; m < 12; m++) {
      running += filtered.filter(e => e.watchMonth === m).length;
      cum.push(running);
    }
    safePlot(elId, [{
      type: 'scatter',
      mode: 'lines+markers',
      x: MONTHS,
      y: cum,
      line: { color, width: 2.5, shape: 'spline' },
      marker: { size: 5, color },
      fill: 'tozeroy',
      fillcolor: color === '#00ff9f' ? 'rgba(0,255,159,0.08)' : 'rgba(64,188,244,0.1)',
      hovertemplate: '%{x}: <b>%{y}</b> cumulative<extra></extra>'
    }], {
      margin: { l: 36, r: 12, t: 10, b: 30 }
    });
  }

  function renderRatingsHistogram(elId, entries, color = '#00C030') {
    const buckets = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];
    const counts = buckets.map(b => entries.filter(e => e.rating === b).length);
    safePlot(elId, [{
      type: 'bar',
      x: buckets.map(b => formatStars(b)),
      y: counts,
      marker: { color },
      hovertemplate: '%{x}: <b>%{y}</b> films<extra></extra>'
    }], {
      margin: { l: 34, r: 22, t: 10, b: 38 },
      xaxis: { tickfont: { color: '#00C030', size: 10 } }
    });
  }

  function renderReleaseYears(elId, entries, color = '#00e5ff') {
    const counts = {};
    entries.forEach(e => {
      if (e.year) counts[e.year] = (counts[e.year] || 0) + 1;
    });
    const years = Object.keys(counts).map(Number).sort((a, b) => a - b);
    safePlot(elId, [{
      type: 'bar',
      x: years,
      y: years.map(y => counts[y]),
      marker: { color },
      hovertemplate: '%{x}: <b>%{y}</b> films<extra></extra>'
    }], {
      margin: { l: 34, r: 10, t: 10, b: 30 }
    });
  }

  function renderDowStacked(elId, entries) {
    const venues = ['cinema', 'stream', 'plex', 'other'];
    const traces = venues.map(v => {
      const counts = [0, 0, 0, 0, 0, 0, 0];
      entries.filter(e => e.venue === v).forEach(e => {
        const dt = new Date(e.date + 'T00:00:00');
        const dow = (dt.getDay() + 6) % 7;
        counts[dow]++;
      });
      return {
        type: 'bar',
        name: VENUE_META[v].label,
        x: DAYS,
        y: counts,
        marker: { color: VENUE_META[v].color }
      };
    }).filter(t => t.y.some(x => x > 0));

    safePlot(elId, traces, {
      barmode: 'stack',
      margin: { l: 34, r: 10, t: 10, b: 30 },
      showlegend: false
    });
  }

  function renderLast30Days(elId, entries, refDateStr) {
    const ref = refDateStr ? new Date(refDateStr + 'T00:00:00') : new Date();
    const dates = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date(ref);
      d.setDate(d.getDate() - i);
      dates.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
    }
    const venues = ['cinema', 'stream', 'plex', 'other'];
    const traces = venues.map(v => ({
      type: 'bar',
      name: `${VENUE_META[v].emoji} ${VENUE_META[v].label}`,
      x: dates.map(d => d.slice(5)),
      y: dates.map(d => entries.filter(e => e.date === d && e.venue === v).length),
      marker: { color: VENUE_META[v].color }
    })).filter(t => t.y.some(x => x > 0));

    safePlot(elId, traces, {
      barmode: 'stack',
      margin: { l: 30, r: 10, t: 10, b: 56 },
      xaxis: { type: 'category', tickangle: -45, tickfont: { size: 9 } },
      legend: { orientation: 'h', y: -0.44, x: 0.5, xanchor: 'center', font: { size: 10 } }
    });
  }

  function renderHorizontalBars(elId, items, color = '#00e5ff') {
    const top = items.slice(0, 15).reverse();
    safePlot(elId, [{
      type: 'bar',
      orientation: 'h',
      y: top.map(i => i.label),
      x: top.map(i => i.value),
      marker: { color },
      hovertemplate: '%{y}: <b>%{x}</b><extra></extra>'
    }], {
      margin: { l: 130, r: 16, t: 10, b: 28 },
      yaxis: { automargin: true }
    });
  }

  function svgRingCard(title, done, total, color = '#00ff9f', subtitle = '') {
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    const r = 32;
    const c = 2 * Math.PI * r;
    const offset = c * (1 - pct / 100);
    return `
      <div class="ring-card">
        <div style="position:relative;width:78px;height:78px;">
          <svg class="ring-svg" viewBox="0 0 78 78">
            <circle cx="39" cy="39" r="${r}" fill="none" stroke="#252d37" stroke-width="7"></circle>
            <circle cx="39" cy="39" r="${r}" fill="none" stroke="${color}" stroke-width="7"
              stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"></circle>
          </svg>
          <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:0.92rem;color:#e9ecef;">${pct}%</div>
        </div>
        <div class="ring-label">${escapeHtml(title)}</div>
        <div class="ring-sub">${done} / ${total}${subtitle ? ` · ${escapeHtml(subtitle)}` : ''}</div>
      </div>
    `;
  }

  function buildPosterStrip(entries, limit = 16) {
    return entries.slice(0, limit).map(e => {
      const poster = e.tmdb?.poster;
      const badge = e.rewatch ? '↺' : (e.liked ? '♥' : '');
      const href = e.uri || `https://letterboxd.com/search/${encodeURIComponent(e.name)}/`;
      return `
        <a class="poster-card" href="${escapeHtml(href)}" target="_blank" rel="noopener">
          <div class="poster-art">
            ${poster ? `<img src="${escapeHtml(poster)}" alt="${escapeHtml(e.name)}" loading="lazy">` : `<div class="poster-fallback-title">${escapeHtml(e.name)}</div>`}
            ${badge ? `<span class="poster-badge">${badge}</span>` : ''}
          </div>
          <div class="poster-info">
            <span class="poster-title-sm" title="${escapeHtml(e.name)}">${escapeHtml(e.name)}</span>
            <span>${e.year || ''} · ${e.date.slice(5)}</span>
            <span class="stars">${formatStars(e.rating)}</span>
          </div>
        </a>
      `;
    }).join('');
  }

  window.LbxdCharts = {
    MONTHS,
    DAYS,
    safePlot,
    renderCalendarHeatmap,
    renderVenueDonut,
    renderStackedByYear,
    renderMonthlyDiverging,
    renderMonthlyStacked,
    renderCumulativeProgress,
    renderRatingsHistogram,
    renderReleaseYears,
    renderDowStacked,
    renderLast30Days,
    renderHorizontalBars,
    svgRingCard,
    buildPosterStrip
  };
})(window);
