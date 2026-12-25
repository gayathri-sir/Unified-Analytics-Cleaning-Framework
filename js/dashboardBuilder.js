/**
 * Power BI-Style Dashboard Builder Engine
 * Supports 15 visualization types (Chart.js + custom HTML/SVG Box Plot, Heatmap, Treemap, KPI Card, Table),
 * natural language dashboard generation based on actual dataset columns, automatic chart suggestions,
 * dashboard customization (add, remove, reorder, resize, edit title), preview mode, and PNG export.
 */

class DashboardBuilder {
  constructor() {
    this.widgets = [];
    this.chartInstances = {};
    this.nextId = 1;
  }

  static CHART_TYPES = [
    { id: 'bar', label: 'Bar Chart', needsY: true, needsAgg: true, groupable: false },
    { id: 'horizontal_bar', label: 'Horizontal Bar Chart', needsY: true, needsAgg: true, groupable: false },
    { id: 'line', label: 'Line Chart', needsY: true, needsAgg: true, groupable: false },
    { id: 'area', label: 'Area Chart', needsY: true, needsAgg: true, groupable: false },
    { id: 'pie', label: 'Pie Chart', needsY: true, needsAgg: true, groupable: false },
    { id: 'donut', label: 'Donut Chart', needsY: true, needsAgg: true, groupable: false },
    { id: 'scatter', label: 'Scatter Plot', needsY: true, needsAgg: false, groupable: false },
    { id: 'histogram', label: 'Histogram', needsY: false, needsAgg: false, groupable: false },
    { id: 'box_plot', label: 'Box Plot', needsY: true, needsAgg: false, groupable: false },
    { id: 'heatmap', label: 'Heatmap', needsY: true, needsAgg: true, groupable: true },
    { id: 'stacked_bar', label: 'Stacked Bar Chart', needsY: true, needsAgg: true, groupable: true },
    { id: 'grouped_bar', label: 'Grouped Bar Chart', needsY: true, needsAgg: true, groupable: true },
    { id: 'treemap', label: 'Treemap', needsY: true, needsAgg: true, groupable: false },
    { id: 'kpi', label: 'KPI Card', needsY: true, needsAgg: true, groupable: false },
    { id: 'table', label: 'Table Visualization', needsY: false, needsAgg: false, groupable: false }
  ];

  getColors() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    return {
      navy: '#172554',
      blue: '#2563EB',
      teal: '#14B8A6',
      success: '#16A34A',
      warning: '#F59E0B',
      error: '#DC2626',
      slate: '#64748B',
      palette: ['#2563EB', '#14B8A6', '#172554', '#16A34A', '#F59E0B', '#DC2626', '#4F46E5', '#0EA5E9'],
      text: isDark ? '#94A3B8' : '#64748B',
      title: isDark ? '#E2E8F0' : '#0F172A',
      grid: isDark ? 'rgba(148,163,184,0.14)' : '#E2E8F0',
      tooltipBg: isDark ? '#0F172A' : '#172554',
      cardBorder: isDark ? '#111A2E' : '#FFFFFF'
    };
  }

  destroyAll() {
    Object.keys(this.chartInstances).forEach(id => {
      if (this.chartInstances[id]) {
        this.chartInstances[id].destroy();
      }
    });
    this.chartInstances = {};
  }

  addWidget(config) {
    const widget = {
      id: `widget_${this.nextId++}`,
      title: config.title || 'Untitled Visualization',
      type: config.type || 'bar',
      xCol: config.xCol || '',
      yCol: config.yCol || '',
      groupCol: config.groupCol || '',
      agg: config.agg || 'sum',
      filterCol: config.filterCol || '',
      filterVal: config.filterVal || '',
      width: config.width || (config.type === 'kpi' ? 'quarter' : 'half')
    };
    this.widgets.push(widget);
    return widget;
  }

  removeWidget(id) {
    this.widgets = this.widgets.filter(w => w.id !== id);
  }

  moveWidget(id, dir) {
    const idx = this.widgets.findIndex(w => w.id === id);
    if (idx === -1) return;
    const swapIdx = idx + dir;
    if (swapIdx < 0 || swapIdx >= this.widgets.length) return;
    const tmp = this.widgets[idx];
    this.widgets[idx] = this.widgets[swapIdx];
    this.widgets[swapIdx] = tmp;
  }

  toggleWidth(id) {
    const w = this.widgets.find(x => x.id === id);
    if (!w) return;
    w.width = w.width === 'full' ? 'half' : 'full';
  }

  renameWidget(id, newTitle) {
    const w = this.widgets.find(x => x.id === id);
    if (w && newTitle.trim()) w.title = newTitle.trim();
  }

  aggregateValues(arr, agg) {
    if (!arr || arr.length === 0) return 0;
    const nums = arr.map(v => parseFloat(v)).filter(n => !isNaN(n));
    if (agg === 'count') return arr.length;
    if (nums.length === 0) return 0;
    switch (agg) {
      case 'sum': return nums.reduce((a, b) => a + b, 0);
      case 'avg': return nums.reduce((a, b) => a + b, 0) / nums.length;
      case 'min': return Math.min(...nums);
      case 'max': return Math.max(...nums);
      default: return nums.reduce((a, b) => a + b, 0);
    }
  }

  applyWidgetFilter(rows, widget) {
    if (!widget.filterCol || !widget.filterVal) return rows;
    const needle = widget.filterVal.toLowerCase();
    return rows.filter(r => String(r[widget.filterCol] ?? '').toLowerCase() === needle);
  }

  groupAggregate(rows, xCol, yCol, agg) {
    const map = new Map();
    rows.forEach(r => {
      const k = r[xCol] === null || r[xCol] === undefined || r[xCol] === '' ? '(Blank)' : String(r[xCol]);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(yCol ? r[yCol] : 1);
    });
    const labels = Array.from(map.keys());
    const looksLikeDate = labels.length > 0 && labels.every(l => /^\d{4}-\d{2}-\d{2}/.test(l));
    if (looksLikeDate) labels.sort();

    const limitedLabels = labels.slice(0, 40);
    const values = limitedLabels.map(l => parseFloat(this.aggregateValues(map.get(l), agg).toFixed(2)));
    return { labels: limitedLabels, values };
  }

  suggestCharts(rows) {
    if (!rows || rows.length === 0) return [];
    const cols = Object.keys(rows[0]);
    const numericCols = cols.filter(c => CleaningStudio.detectColumnType(rows, c).type === 'Number');
    const catCols = cols.filter(c => CleaningStudio.detectColumnType(rows, c).type === 'Text');
    const dateCols = cols.filter(c => /date|time|day/i.test(c) || CleaningStudio.detectColumnType(rows, c).type === 'Date');

    const suggestions = [];
    if (dateCols[0] && numericCols[0]) {
      suggestions.push({ title: `${numericCols[0]} Trend Over Time`, type: 'line', xCol: dateCols[0], yCol: numericCols[0], agg: 'sum', width: 'full' });
    }
    if (catCols[0] && numericCols[0]) {
      suggestions.push({ title: `${numericCols[0]} by ${catCols[0]}`, type: 'bar', xCol: catCols[0], yCol: numericCols[0], agg: 'sum', width: 'half' });
      suggestions.push({ title: `${catCols[0]} Share (${numericCols[0]})`, type: 'donut', xCol: catCols[0], yCol: numericCols[0], agg: 'sum', width: 'half' });
    }
    if (numericCols.length >= 2) {
      suggestions.push({ title: `${numericCols[0]} vs ${numericCols[1]}`, type: 'scatter', xCol: numericCols[0], yCol: numericCols[1], agg: 'sum', width: 'half' });
    }
    return suggestions;
  }

  /* -------------------------------------------------------------------
     Natural Language Dashboard Builder (Real Column Checks!)
     ------------------------------------------------------------------- */

  generateFromPrompt(promptText, rows) {
    const raw = (promptText || '').trim();
    if (!rows || rows.length === 0) {
      return { ok: false, message: 'Select or upload a dataset first.', missingMetrics: [] };
    }
    const text = raw.toLowerCase();
    const cols = Object.keys(rows[0]);
    const numCols = cols.filter(c => CleaningStudio.detectColumnType(rows, c).type === 'Number');
    const catCols = cols.filter(c => CleaningStudio.detectColumnType(rows, c).type === 'Text');
    const dateCols = cols.filter(c => /date|time|day/i.test(c) || CleaningStudio.detectColumnType(rows, c).type === 'Date');

    const findCol = (patterns) => cols.find(c => patterns.some(p => p.test(c.toLowerCase()))) || null;

    // Detect requested metrics that don't exist so we never invent fake data
    const requestedConcepts = [
      { key: 'profit', label: 'Profit', match: /profit|margin/, col: findCol([/profit/, /margin/]) },
      { key: 'revenue', label: 'Revenue / Sales', match: /revenue|sales|income/, col: findCol([/revenue/, /sales/, /income/]) },
      { key: 'orders', label: 'Orders', match: /order/, col: findCol([/order/]) },
      { key: 'region', label: 'Region', match: /region|country|state|city/, col: findCol([/region/, /country/, /state/, /city/]) },
      { key: 'product', label: 'Product', match: /product|item|sku/, col: findCol([/product/, /item/, /sku/]) },
      { key: 'cost', label: 'Cost / Spend', match: /cost|spend|expense/, col: findCol([/cost/, /spend/, /expense/]) },
      { key: 'installs', label: 'Installs', match: /install|download/, col: findCol([/install/, /download/]) },
      { key: 'clicks', label: 'Clicks', match: /click/, col: findCol([/click/]) },
      { key: 'conversions', label: 'Conversions', match: /conversion|conv/, col: findCol([/conversion/, /conv/]) },
      { key: 'ctr', label: 'CTR (%)', match: /\bctr\b|click-through/, col: findCol([/ctr/]) },
      { key: 'cpi', label: 'CPI ($)', match: /\bcpi\b|cost per install/, col: findCol([/cpi/]) },
      { key: 'channel', label: 'Channel', match: /channel|platform|source/, col: findCol([/channel/, /platform/, /source/]) }
    ];

    const missingMetrics = [];
    const matchedNumCols = [];
    const matchedCatCols = [];

    requestedConcepts.forEach(c => {
      if (c.match.test(text)) {
        if (c.col) {
          if (numCols.includes(c.col) && !matchedNumCols.includes(c.col)) matchedNumCols.push(c.col);
          if (catCols.includes(c.col) && !matchedCatCols.includes(c.col)) matchedCatCols.push(c.col);
        } else {
          missingMetrics.push(c.label);
        }
      }
    });

    // Also match literal column names directly
    cols.forEach(col => {
      if (text.includes(col.toLowerCase())) {
        if (numCols.includes(col) && !matchedNumCols.includes(col)) matchedNumCols.push(col);
        if (catCols.includes(col) && !matchedCatCols.includes(col)) matchedCatCols.push(col);
      }
    });

    const primaryNum = matchedNumCols[0] || numCols[0];
    const secondaryNum = matchedNumCols[1] || numCols[1];
    const primaryCat = matchedCatCols[0] || catCols[0];
    const primaryDate = dateCols[0];

    const created = [];
    // Add KPI cards for up to 3 matched numeric metrics
    const kpiMetrics = (matchedNumCols.length > 0 ? matchedNumCols : numCols).slice(0, 3);
    kpiMetrics.forEach(m => {
      const agg = /ctr|rate|cpi|cpc|avg|average/.test(m.toLowerCase()) ? 'avg' : 'sum';
      created.push(this.addWidget({
        title: `${agg === 'avg' ? 'Avg' : 'Total'} ${m}`,
        type: 'kpi',
        yCol: m,
        agg,
        width: 'third'
      }));
    });

    if (primaryDate && primaryNum) {
      created.push(this.addWidget({
        title: `${primaryNum} Trend Over Time`,
        type: 'area',
        xCol: primaryDate,
        yCol: primaryNum,
        agg: /rate|ctr|cpi/.test(primaryNum.toLowerCase()) ? 'avg' : 'sum',
        width: 'full'
      }));
    }

    if (primaryCat && primaryNum) {
      created.push(this.addWidget({
        title: `${primaryNum} by ${primaryCat}`,
        type: 'bar',
        xCol: primaryCat,
        yCol: primaryNum,
        agg: /rate|ctr|cpi/.test(primaryNum.toLowerCase()) ? 'avg' : 'sum',
        width: 'half'
      }));

      created.push(this.addWidget({
        title: `${primaryCat} Distribution`,
        type: 'donut',
        xCol: primaryCat,
        yCol: primaryNum,
        agg: 'sum',
        width: 'half'
      }));
    }

    if (primaryCat && secondaryNum) {
      created.push(this.addWidget({
        title: `${secondaryNum} Comparison (${primaryCat})`,
        type: 'horizontal_bar',
        xCol: primaryCat,
        yCol: secondaryNum,
        agg: /rate|ctr|cpi/.test(secondaryNum.toLowerCase()) ? 'avg' : 'sum',
        width: 'half'
      }));
    }

    if (created.length === 0) {
      return {
        ok: false,
        message: 'Could not find enough numeric or categorical columns in the dataset to generate a dashboard.',
        missingMetrics
      };
    }

    let note = `Generated ${created.length} visualization(s) using your actual dataset columns.`;
    if (missingMetrics.length > 0) {
      note += ` Note: Could not include [${missingMetrics.join(', ')}] because matching columns were not found in this dataset.`;
    }

    return { ok: true, count: created.length, message: note, missingMetrics };
  }

  /* -------------------------------------------------------------------
     Render Individual Widget into Container
     ------------------------------------------------------------------- */

  renderWidgetInto(container, widget, rows, options = {}) {
    const { editable = true, onRemove, onMove, onResize, onEditTitle } = options;
    const filteredRows = this.applyWidgetFilter(rows, widget);
    const colors = this.getColors();

    const card = document.createElement('div');
    card.className = `card builder-widget widget-${widget.width}`;
    card.setAttribute('data-widget-id', widget.id);

    const meta = DashboardBuilder.CHART_TYPES.find(t => t.id === widget.type);
    const subLabel = widget.type === 'kpi'
      ? `${widget.agg.toUpperCase()} of ${widget.yCol}`
      : widget.type === 'table'
        ? `Showing up to 15 of ${filteredRows.length.toLocaleString()} rows`
        : `${meta ? meta.label : widget.type}${widget.xCol ? ` • ${widget.xCol}` : ''}${widget.yCol ? ` vs ${widget.yCol}` : ''}`;

    const controlsHtml = editable ? `
      <div class="widget-controls">
        <button class="widget-btn" data-action="left" title="Move Earlier">↑</button>
        <button class="widget-btn" data-action="right" title="Move Later">↓</button>
        <button class="widget-btn" data-action="resize" title="Toggle Width">${widget.width === 'full' ? '½' : '⤢'}</button>
        <button class="widget-btn" data-action="edit" title="Edit Title">✎</button>
        <button class="widget-btn widget-btn-danger" data-action="remove" title="Remove">×</button>
      </div>
    ` : '';

    card.innerHTML = `
      <div class="widget-header">
        <div class="widget-title-wrap">
          <div class="widget-title">${this.escapeHtml(widget.title)}</div>
          <div class="widget-subtitle">${this.escapeHtml(subLabel)}</div>
        </div>
        ${controlsHtml}
      </div>
      <div class="widget-body" id="body_${widget.id}_${editable ? 'edit' : 'prev'}"></div>
    `;

    if (editable) {
      card.querySelector('[data-action="left"]')?.addEventListener('click', () => onMove && onMove(widget.id, -1));
      card.querySelector('[data-action="right"]')?.addEventListener('click', () => onMove && onMove(widget.id, 1));
      card.querySelector('[data-action="resize"]')?.addEventListener('click', () => onResize && onResize(widget.id));
      card.querySelector('[data-action="remove"]')?.addEventListener('click', () => onRemove && onRemove(widget.id));
      card.querySelector('[data-action="edit"]')?.addEventListener('click', () => {
        const next = window.prompt('Enter new chart title:', widget.title);
        if (next && next.trim() && onEditTitle) onEditTitle(widget.id, next.trim());
      });
    }

    container.appendChild(card);
    const body = card.querySelector('.widget-body');
    const canvasKey = `cv_${widget.id}_${editable ? 'edit' : 'prev'}`;

    if (filteredRows.length === 0) {
      body.innerHTML = `<div class="empty-state-compact"><p>No matching rows for this visualization.</p></div>`;
      return;
    }

    if (widget.type === 'kpi') {
      const val = this.aggregateValues(filteredRows.map(r => r[widget.yCol]), widget.agg);
      const isCurrency = /cost|spend|price|revenue|sales|profit|cpi|cpc/i.test(widget.yCol);
      const isPct = /%|ctr|rate/i.test(widget.yCol);
      const formatted = isCurrency
        ? `$${val.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
        : isPct
          ? `${val.toFixed(2)}%`
          : val.toLocaleString(undefined, { maximumFractionDigits: 2 });
      body.innerHTML = `
        <div class="builder-kpi-value">${formatted}</div>
        <div class="builder-kpi-meta">${filteredRows.length.toLocaleString()} records &bull; ${widget.agg.toUpperCase()}</div>
      `;
      return;
    }

    if (widget.type === 'table') {
      const cols = Object.keys(filteredRows[0]).slice(0, 8);
      const rowsHtml = filteredRows.slice(0, 15).map(r => `
        <tr>${cols.map(c => `<td>${r[c] === null || r[c] === undefined || r[c] === '' ? '<span class="badge-blank">Blank</span>' : this.escapeHtml(String(typeof r[c] === 'number' ? r[c].toLocaleString() : r[c]))}</td>`).join('')}</tr>
      `).join('');
      body.innerHTML = `
        <div class="table-wrapper table-wrapper-compact">
          <table class="data-table">
            <thead><tr>${cols.map(c => `<th>${this.escapeHtml(c)}</th>`).join('')}</tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      `;
      return;
    }

    if (widget.type === 'treemap') {
      const { labels, values } = this.groupAggregate(filteredRows, widget.xCol, widget.yCol, widget.agg);
      const total = values.reduce((a, b) => a + Math.max(0, b), 0) || 1;
      const items = labels.map((l, i) => ({ label: l, val: Math.max(0, values[i]) }))
        .sort((a, b) => b.val - a.val).slice(0, 12);
      body.innerHTML = `<div class="treemap-grid">${items.map((it, idx) => {
        const pct = Math.max(8, (it.val / total) * 100);
        const bg = colors.palette[idx % colors.palette.length];
        return `<div class="treemap-cell" style="flex-grow: ${Math.max(1, Math.round(pct))}; background: ${bg};" title="${this.escapeHtml(it.label)}: ${it.val.toLocaleString()}">
          <span class="treemap-label">${this.escapeHtml(it.label)}</span>
          <span class="treemap-value">${it.val.toLocaleString()}</span>
        </div>`;
      }).join('')}</div>`;
      return;
    }

    if (widget.type === 'heatmap') {
      const xVals = Array.from(new Set(filteredRows.map(r => String(r[widget.xCol] ?? '(Blank)')))).slice(0, 8);
      const gCol = widget.groupCol || widget.xCol;
      const yVals = Array.from(new Set(filteredRows.map(r => String(r[gCol] ?? '(Blank)')))).slice(0, 8);
      const matrix = new Map();
      let maxVal = 0;

      yVals.forEach(yv => {
        xVals.forEach(xv => {
          const subset = filteredRows.filter(r => String(r[widget.xCol] ?? '(Blank)') === xv && String(r[gCol] ?? '(Blank)') === yv);
          const v = subset.length > 0 ? this.aggregateValues(subset.map(r => r[widget.yCol]), widget.agg) : 0;
          matrix.set(`${yv}__${xv}`, v);
          if (v > maxVal) maxVal = v;
        });
      });

      const header = `<tr><th></th>${xVals.map(x => `<th>${this.escapeHtml(x)}</th>`).join('')}</tr>`;
      const bodyRows = yVals.map(y => `<tr><th>${this.escapeHtml(y)}</th>${xVals.map(x => {
        const v = matrix.get(`${y}__${x}`) || 0;
        const alpha = maxVal > 0 ? Math.max(0.08, v / maxVal) : 0.05;
        const textCol = alpha > 0.55 ? '#FFFFFF' : colors.title;
        return `<td style="background: rgba(37,99,235,${alpha.toFixed(2)}); color: ${textCol}; text-align:center;" title="${this.escapeHtml(y)} / ${this.escapeHtml(x)}: ${v.toLocaleString()}">${v ? v.toLocaleString(undefined, { maximumFractionDigits: 1 }) : '-'}</td>`;
      }).join('')}</tr>`).join('');
      body.innerHTML = `<div class="table-wrapper table-wrapper-compact"><table class="heatmap-table"><thead>${header}</thead><tbody>${bodyRows}</tbody></table></div>`;
      return;
    }

    if (widget.type === 'box_plot') {
      const catCol = widget.xCol;
      const cats = catCol
        ? Array.from(new Set(filteredRows.map(r => String(r[catCol] ?? '(Blank)')))).slice(0, 8)
        : ['All Data'];
      const summaries = cats.map(c => {
        const sub = catCol ? filteredRows.filter(r => String(r[catCol] ?? '(Blank)') === c) : filteredRows;
        const stats = CleaningStudio.getNumericStats(sub, widget.yCol);
        return { label: c, ...stats };
      });
      const globalMin = Math.min(...summaries.map(s => s.min));
      const globalMax = Math.max(...summaries.map(s => s.max));
      const span = globalMax - globalMin || 1;
      const pct = (v) => ((v - globalMin) / span) * 100;

      body.innerHTML = `<div class="boxplot-list">${summaries.map(s => `
        <div class="boxplot-row">
          <div class="boxplot-label" title="${this.escapeHtml(s.label)}">${this.escapeHtml(s.label)}</div>
          <div class="boxplot-track">
            <div class="boxplot-whisker" style="left:${pct(s.min)}%; width:${Math.max(1, pct(s.max) - pct(s.min))}%;"></div>
            <div class="boxplot-box" style="left:${pct(s.q1)}%; width:${Math.max(2, pct(s.q3) - pct(s.q1))}%;" title="Q1: ${s.q1.toFixed(2)} • Median: ${s.median.toFixed(2)} • Q3: ${s.q3.toFixed(2)}"></div>
            <div class="boxplot-median" style="left:${pct(s.median)}%;"></div>
          </div>
          <div class="boxplot-range">${s.min.toFixed(0)} – ${s.max.toFixed(0)}</div>
        </div>
      `).join('')}</div>`;
      return;
    }

    // Chart.js Rendered Types
    body.innerHTML = `<div class="chart-container chart-container-md"><canvas id="${canvasKey}"></canvas></div>`;
    const canvas = document.getElementById(canvasKey);
    if (!canvas) return;

    const baseOpts = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { labels: { color: colors.title, usePointStyle: true, boxWidth: 8, font: { family: 'Inter', size: 11, weight: '600' } } },
        tooltip: { backgroundColor: colors.tooltipBg, cornerRadius: 8, padding: 10, bodyFont: { family: 'JetBrains Mono', size: 11 } }
      }
    };

    if (widget.type === 'scatter') {
      const pts = filteredRows.slice(0, 600).map(r => ({
        x: parseFloat(r[widget.xCol]) || 0,
        y: parseFloat(r[widget.yCol]) || 0
      }));
      this.chartInstances[canvasKey] = new Chart(canvas, {
        type: 'scatter',
        data: { datasets: [{ label: `${widget.xCol} vs ${widget.yCol}`, data: pts, backgroundColor: 'rgba(37,99,235,0.6)', pointRadius: 4 }] },
        options: {
          ...baseOpts,
          scales: {
            x: { title: { display: true, text: widget.xCol, color: colors.text }, ticks: { color: colors.text }, grid: { color: colors.grid } },
            y: { title: { display: true, text: widget.yCol, color: colors.text }, ticks: { color: colors.text }, grid: { color: colors.grid } }
          }
        }
      });
      return;
    }

    if (widget.type === 'histogram') {
      const nums = filteredRows.map(r => parseFloat(r[widget.xCol])).filter(n => !isNaN(n));
      if (nums.length === 0) return;
      const min = Math.min(...nums);
      const max = Math.max(...nums);
      const binCount = 12;
      const step = (max - min) / binCount || 1;
      const counts = new Array(binCount).fill(0);
      nums.forEach(n => {
        const b = Math.min(binCount - 1, Math.floor((n - min) / step));
        counts[b]++;
      });
      const labels = counts.map((_, i) => `${(min + i * step).toFixed(0)}–${(min + (i + 1) * step).toFixed(0)}`);
      this.chartInstances[canvasKey] = new Chart(canvas, {
        type: 'bar',
        data: { labels, datasets: [{ label: `Frequency (${widget.xCol})`, data: counts, backgroundColor: colors.teal, borderRadius: 3 }] },
        options: {
          ...baseOpts,
          scales: {
            x: { ticks: { color: colors.text, maxRotation: 35 }, grid: { display: false } },
            y: { title: { display: true, text: 'Count', color: colors.text }, ticks: { color: colors.text }, grid: { color: colors.grid } }
          }
        }
      });
      return;
    }

    if (widget.type === 'stacked_bar' || widget.type === 'grouped_bar') {
      const gCol = widget.groupCol || widget.xCol;
      const xVals = Array.from(new Set(filteredRows.map(r => String(r[widget.xCol] ?? '(Blank)')))).slice(0, 12);
      const gVals = Array.from(new Set(filteredRows.map(r => String(r[gCol] ?? '(Blank)')))).slice(0, 6);
      const datasets = gVals.map((gv, i) => ({
        label: gv,
        data: xVals.map(xv => {
          const sub = filteredRows.filter(r => String(r[widget.xCol] ?? '(Blank)') === xv && String(r[gCol] ?? '(Blank)') === gv);
          return parseFloat(this.aggregateValues(sub.map(r => r[widget.yCol]), widget.agg).toFixed(2));
        }),
        backgroundColor: colors.palette[i % colors.palette.length],
        borderRadius: 4
      }));
      this.chartInstances[canvasKey] = new Chart(canvas, {
        type: 'bar',
        data: { labels: xVals, datasets },
        options: {
          ...baseOpts,
          scales: {
            x: { stacked: widget.type === 'stacked_bar', ticks: { color: colors.text }, grid: { display: false } },
            y: { stacked: widget.type === 'stacked_bar', ticks: { color: colors.text }, grid: { color: colors.grid } }
          }
        }
      });
      return;
    }

    const { labels, values } = this.groupAggregate(filteredRows, widget.xCol, widget.yCol, widget.agg);
    if (widget.type === 'pie' || widget.type === 'donut') {
      this.chartInstances[canvasKey] = new Chart(canvas, {
        type: widget.type === 'donut' ? 'doughnut' : 'pie',
        data: {
          labels,
          datasets: [{ data: values, backgroundColor: colors.palette, borderColor: colors.cardBorder, borderWidth: 2 }]
        },
        options: { ...baseOpts, cutout: widget.type === 'donut' ? '58%' : 0 }
      });
      return;
    }

    const isLine = widget.type === 'line' || widget.type === 'area';
    const isHoriz = widget.type === 'horizontal_bar';
    this.chartInstances[canvasKey] = new Chart(canvas, {
      type: isLine ? 'line' : 'bar',
      data: {
        labels,
        datasets: [{
          label: `${widget.agg.toUpperCase()} ${widget.yCol}`,
          data: values,
          borderColor: colors.blue,
          backgroundColor: widget.type === 'area' ? 'rgba(37,99,235,0.14)' : colors.blue,
          fill: widget.type === 'area',
          tension: 0.32,
          borderRadius: isLine ? 0 : 4,
          pointRadius: isLine ? 2 : 0
        }]
      },
      options: {
        ...baseOpts,
        indexAxis: isHoriz ? 'y' : 'x',
        scales: {
          x: { ticks: { color: colors.text, maxTicksLimit: 10 }, grid: { display: isHoriz, color: colors.grid } },
          y: { ticks: { color: colors.text }, grid: { display: !isHoriz, color: colors.grid } }
        }
      }
    });
  }

  /* -------------------------------------------------------------------
     Export All Rendered Dashboard Charts to a High-Res PNG
     ------------------------------------------------------------------- */

  exportDashboardPng(title, kpis, scopeSelector) {
    const canvases = Array.from(document.querySelectorAll(`${scopeSelector} canvas`));
    if (canvases.length === 0) return false;

    const width = 1400;
    const cols = 2;
    const pad = 28;
    const headerH = 120;
    const cellW = Math.floor((width - pad * (cols + 1)) / cols);
    const cellH = 340;
    const rowsCount = Math.ceil(canvases.length / cols);
    const height = headerH + pad + rowsCount * (cellH + pad);

    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const ctx = out.getContext('2d');

    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#172554';
    ctx.fillRect(0, 0, width, headerH);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 26px Inter, sans-serif';
    ctx.fillText(title || 'Vantage Analytics Dashboard', pad, 44);

    ctx.fillStyle = '#CBD5E1';
    ctx.font = '14px Inter, sans-serif';
    ctx.fillText(`Generated ${new Date().toLocaleString()}  •  ${kpis}`, pad, 76);

    canvases.forEach((cv, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const x = pad + c * (cellW + pad);
      const y = headerH + pad + r * (cellH + pad);

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x, y, cellW, cellH);
      ctx.strokeStyle = '#E2E8F0';
      ctx.strokeRect(x, y, cellW, cellH);

      try {
        ctx.drawImage(cv, x + 16, y + 16, cellW - 32, cellH - 32);
      } catch (err) {
        // Skip tainted canvases safely
      }
    });

    const link = document.createElement('a');
    link.download = `vantage_dashboard_${new Date().toISOString().split('T')[0]}.png`;
    link.href = out.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  }

  escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }
}

window.DashboardBuilder = DashboardBuilder;
