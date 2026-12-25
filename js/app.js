/**
 * Vantage Analytics Studio v3.0 – Unified 4-Page Application Controller
 * Pages:
 *   1. Data Cleaning (default landing page)
 *   2. Power BI Analytics (with 15-chart builder, NL prompt & separate dataset option)
 *   3. Change History & Data Quality (real chronological log, undo/restore, anomalies & stats)
 *   4. Export Center (preview before download for Datasets, Dashboards, and Reports)
 */

class App {
  constructor() {
    this.dataEngine = new DataEngine();
    this.chartManager = new ChartManager();
    this.dashboardBuilder = new DashboardBuilder();
    this.macroEngine = new MacroEngine(this);

    // Separate Session Datasets (Start Completely Clean & Fresh)
    this.originalData = [];
    this.originalFileName = '';
    this.originalFileSize = '-';
    this.dashboardNewData = [];
    this.dashboardNewName = '';
    this.dashboardSource = 'cleaned'; // 'cleaned' | 'new'

    // Cleaning History, Undo Stack & Pending NL Plan
    this.changeHistory = [];
    this.undoStack = [];
    this.historyFilter = 'all';
    this.pendingNlPlan = null;
    this.beforeProfile = null;
    this.missingHandledTotal = 0;
    this.duplicatesRemovedTotal = 0;
    this.transformationsTotal = 0;
    this.hasAppliedCleaning = false;

    // Anomaly State
    this.anomalyResults = { anomalies: [], flaggedIndices: new Set() };
    this.anomalySeverityFilter = 'all';

    // Analytics Slicers & Cleaned Preview Pagination
    this.analyticsChannel = 'ALL';
    this.analyticsStartDate = '';
    this.analyticsEndDate = '';
    this.cleanedPage = 1;
    this.cleanedRowsPerPage = 25;
    this.cleanedSearch = '';

    // Navigation
    this.validPages = ['cleaning', 'analytics', 'quality', 'export'];
    this.currentPageId = 'cleaning';

    this.restoreThemeIcon();
    this.populateManualChartTypes();
    this.bindEvents();
    this.refreshAllViews();

    const hashPage = window.location.hash.replace('#', '');
    this.navigateTo(this.validPages.includes(hashPage) ? hashPage : 'cleaning', false);
  }

  $ = (id) => document.getElementById(id);

  /* ===================================================================
     Event Binding
     =================================================================== */

  bindEvents() {
    // Sidebar & in-page navigation
    document.querySelectorAll('.nav-item[data-page]').forEach(btn => {
      btn.addEventListener('click', () => this.navigateTo(btn.getAttribute('data-page')));
    });
    document.querySelectorAll('[data-nav-target]').forEach(btn => {
      btn.addEventListener('click', () => this.navigateTo(btn.getAttribute('data-nav-target')));
    });
    window.addEventListener('hashchange', () => {
      const h = window.location.hash.replace('#', '');
      if (this.validPages.includes(h) && h !== this.currentPageId) this.navigateTo(h, false);
    });

    // Mobile drawer
    this.$('mobileMenuBtn')?.addEventListener('click', () => {
      this.$('appSidebar')?.classList.add('open');
      this.$('sidebarOverlay')?.classList.add('open');
    });
    const closeDrawer = () => {
      this.$('appSidebar')?.classList.remove('open');
      this.$('sidebarOverlay')?.classList.remove('open');
    };
    this.$('closeSidebarBtn')?.addEventListener('click', closeDrawer);
    this.$('sidebarOverlay')?.addEventListener('click', closeDrawer);

    // Top bar & theme & new project
    this.$('presetDatasetSelect')?.addEventListener('change', (e) => {
      if (e.target.value) this.loadPreset(e.target.value);
    });
    this.$('themeToggleBtn')?.addEventListener('click', () => this.toggleTheme());
    this.$('startNewProjectBtn')?.addEventListener('click', () => {
      this.navigateTo('cleaning');
      this.$('cleaningFileInput')?.click();
    });

    // Page 1: Upload
    const dz = this.$('cleaningDropzone');
    const fi = this.$('cleaningFileInput');
    this.$('cleaningBrowseBtn')?.addEventListener('click', (e) => { e.stopPropagation(); fi?.click(); });
    dz?.addEventListener('click', (e) => { if (!e.target.closest('button')) fi?.click(); });
    dz?.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
    dz?.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz?.addEventListener('drop', (e) => {
      e.preventDefault();
      dz.classList.remove('dragover');
      if (e.dataTransfer.files.length) this.handleDatasetUpload(e.dataTransfer.files[0], 'primary');
    });
    fi?.addEventListener('change', (e) => {
      if (e.target.files.length) {
        this.handleDatasetUpload(e.target.files[0], 'primary');
        e.target.value = '';
      }
    });

    this.$('btnStartCleaning')?.addEventListener('click', () => {
      this.$('nlCleaningSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    // Undo / Restore Original (Page 1 & Page 3)
    this.$('btnUndoCleaning')?.addEventListener('click', () => this.undoLastChange());
    this.$('btnQualityUndo')?.addEventListener('click', () => this.undoLastChange());
    this.$('btnRestoreOriginal')?.addEventListener('click', () => this.restoreOriginal());
    this.$('btnQualityRestore')?.addEventListener('click', () => this.restoreOriginal());

    // Natural Language Cleaning Prompt
    document.querySelectorAll('.nl-example-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        this.$('nlCleaningInput').value = chip.getAttribute('data-prompt');
        this.previewNlCleaningPlan();
      });
    });
    this.$('btnPreviewNlPlan')?.addEventListener('click', () => this.previewNlCleaningPlan());
    this.$('btnApplyNlCleaning')?.addEventListener('click', () => this.applyNlCleaningDirectly());
    this.$('btnConfirmNlPlan')?.addEventListener('click', () => this.executePendingNlPlan());
    this.$('btnCancelNlPlan')?.addEventListener('click', () => {
      this.pendingNlPlan = null;
      this.$('nlPlanBox').hidden = true;
    });

    // Accordion 1: Missing Values
    this.$('missStrategySelect')?.addEventListener('change', (e) => {
      this.$('missCustomWrap').hidden = e.target.value !== 'custom';
    });
    this.$('btnExecMissing')?.addEventListener('click', () => this.runMissingValueOperation());

    // Accordion 2: Duplicates
    this.$('btnIdentifyDuplicates')?.addEventListener('click', () => this.identifyDuplicatesUI());
    this.$('btnRemoveDuplicates')?.addEventListener('click', () => this.removeDuplicatesUI());

    // Accordion 3: Formatting
    this.$('btnTrimSpaces')?.addEventListener('click', () => this.runTrimSpaces());
    this.$('btnStandardizeCase')?.addEventListener('click', () => this.runStandardizeCase());
    this.$('btnConvertType')?.addEventListener('click', () => this.runConvertType());
    this.$('btnRenameCol')?.addEventListener('click', () => this.runRenameCol());

    // Accordion 4: Transformations
    this.$('btnCreateCalcCol')?.addEventListener('click', () => this.runCreateCalcCol());
    this.$('btnReplaceValues')?.addEventListener('click', () => this.runReplaceValues());
    this.$('btnFilterRows')?.addEventListener('click', () => this.runFilterRows());

    // Accordion 5: Outliers & Anomalies
    this.$('btnDetectOutliersCol')?.addEventListener('click', () => this.runOutlierCol('detect'));
    this.$('btnCapOutliersCol')?.addEventListener('click', () => this.runOutlierCol('cap'));
    this.$('btnRemoveOutliersCol')?.addEventListener('click', () => this.runOutlierCol('remove'));
    this.$('btnRunAnomalies')?.addEventListener('click', () => this.runAnomalyScan(true));
    this.$('qualityRunAnomalyBtn')?.addEventListener('click', () => this.runAnomalyScan(true));

    // Cleaned Preview Search & Pagination
    this.$('cleanedSearchInput')?.addEventListener('input', (e) => {
      this.cleanedSearch = e.target.value.toLowerCase();
      this.cleanedPage = 1;
      this.renderCleanedPreviewTable();
    });
    this.$('btnCleanedPrev')?.addEventListener('click', () => {
      if (this.cleanedPage > 1) { this.cleanedPage--; this.renderCleanedPreviewTable(); }
    });
    this.$('btnCleanedNext')?.addEventListener('click', () => {
      this.cleanedPage++;
      this.renderCleanedPreviewTable();
    });

    // Page 2: Source Switcher & Separate Dashboard Upload
    this.$('btnUseCleanedSource')?.addEventListener('click', () => this.switchDashboardSource('cleaned'));
    this.$('btnUseNewSource')?.addEventListener('click', () => this.switchDashboardSource('new'));
    this.$('btnUploadDashboardDataset')?.addEventListener('click', () => this.$('dashboardFileInput')?.click());
    this.$('dashboardFileInput')?.addEventListener('change', (e) => {
      if (e.target.files.length) {
        this.handleDatasetUpload(e.target.files[0], 'dashboard');
        e.target.value = '';
      }
    });

    // Page 2: NL Dashboard Builder & Controls
    this.$('btnGenerateNlDashboard')?.addEventListener('click', () => this.runNlDashboardBuilder());
    this.$('btnRegenerateDashboard')?.addEventListener('click', () => this.regenerateDashboard());
    this.$('btnPreviewDashboard')?.addEventListener('click', () => this.openDashboardPreview());
    this.$('btnSaveDashboard')?.addEventListener('click', () => this.saveDashboardWidgets());
    this.$('btnClearCustomWidgets')?.addEventListener('click', () => {
      this.dashboardBuilder.widgets = [];
      this.renderCustomDashboard();
      this.notify('Cleared custom dashboard charts.', 'info');
    });

    // Page 2: Interactive Slicers & Main Chart Tabs
    this.$('analyticsChannelFilter')?.addEventListener('change', (e) => {
      this.analyticsChannel = e.target.value;
      this.renderPowerBIDashboard();
    });
    this.$('analyticsStartDate')?.addEventListener('change', (e) => {
      this.analyticsStartDate = e.target.value;
      this.renderPowerBIDashboard();
    });
    this.$('analyticsEndDate')?.addEventListener('change', (e) => {
      this.analyticsEndDate = e.target.value;
      this.renderPowerBIDashboard();
    });
    this.$('analyticsResetFiltersBtn')?.addEventListener('click', () => {
      this.analyticsChannel = 'ALL';
      this.analyticsStartDate = '';
      this.analyticsEndDate = '';
      this.renderPowerBIDashboard();
    });
    document.querySelectorAll('.chart-tab').forEach(tab => {
      tab.addEventListener('click', (e) => {
        document.querySelectorAll('.chart-tab').forEach(t => t.classList.remove('active'));
        e.currentTarget.classList.add('active');
        this.switchMainChart(e.currentTarget.getAttribute('data-chart'));
      });
    });

    // Page 2: Manual Chart Creator
    this.$('manualChartType')?.addEventListener('change', () => this.updateManualChartFormFields());
    this.$('btnAddManualChart')?.addEventListener('click', () => this.addManualChartFromForm());
    this.$('btnLoadSuggestedCharts')?.addEventListener('click', () => this.loadSuggestedCharts());

    // Page 3: Filters
    document.querySelectorAll('#historyFilterGroup .filter-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('#historyFilterGroup .filter-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        this.historyFilter = chip.getAttribute('data-hfilter');
        this.renderChangeHistoryTable();
      });
    });
    document.querySelectorAll('#anomalyFilterGroup .filter-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('#anomalyFilterGroup .filter-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        this.anomalySeverityFilter = chip.getAttribute('data-severity');
        this.renderAnomalyFeed();
      });
    });

    // Page 4: Export Center
    this.$('exportDatasetSelect')?.addEventListener('change', () => this.renderExportPreview());
    this.$('expDownloadCsvBtn')?.addEventListener('click', () => this.exportSelectedDataset('csv'));
    this.$('expDownloadXlsxBtn')?.addEventListener('click', () => this.exportSelectedDataset('xlsx'));
    this.$('expDownloadJsonBtn')?.addEventListener('click', () => this.exportSelectedDataset('json'));
    this.$('expPreviewDashBtn')?.addEventListener('click', () => this.openDashboardPreview());
    this.$('expDashPngBtn')?.addEventListener('click', () => this.exportDashboardPngUI('#page-analytics'));
    this.$('expDashPdfBtn')?.addEventListener('click', () => { this.navigateTo('analytics'); setTimeout(() => window.print(), 250); });
    this.$('btnGenerateReportPreview')?.addEventListener('click', () => this.renderReportPreview());
    this.$('reportTypeSelect')?.addEventListener('change', () => this.renderReportPreview());
    this.$('btnDownloadReportHtml')?.addEventListener('click', () => this.downloadReportHtml());
    this.$('btnPrintReportPdf')?.addEventListener('click', () => window.print());

    // Dashboard Preview Modal Actions
    this.$('closeDashPrevBtn')?.addEventListener('click', () => this.$('dashboardPreviewModal')?.classList.remove('open'));
    this.$('dashboardPreviewModal')?.addEventListener('click', (e) => {
      if (e.target === this.$('dashboardPreviewModal')) this.$('dashboardPreviewModal').classList.remove('open');
    });
    this.$('modalRegenDashBtn')?.addEventListener('click', () => {
      this.regenerateDashboard();
      this.openDashboardPreview();
    });
    this.$('modalSaveDashBtn')?.addEventListener('click', () => this.saveDashboardWidgets());
    this.$('modalExportPngBtn')?.addEventListener('click', () => this.exportDashboardPngUI('#dashboardPreviewContent'));
    this.$('modalExportPdfBtn')?.addEventListener('click', () => window.print());
  }

  /* ===================================================================
     Navigation & Shared Session
     =================================================================== */

  navigateTo(pageId, updateHash = true) {
    if (!this.validPages.includes(pageId)) return;
    this.currentPageId = pageId;

    document.querySelectorAll('.page-view').forEach(v => v.classList.toggle('active', v.id === `page-${pageId}`));
    document.querySelectorAll('.nav-item[data-page]').forEach(b => b.classList.toggle('active', b.getAttribute('data-page') === pageId));

    const titles = {
      cleaning: 'Data Cleaning',
      analytics: 'Power BI Analytics',
      quality: 'Change History & Data Quality',
      export: 'Export Center'
    };
    if (this.$('topbarPageTitle')) this.$('topbarPageTitle').textContent = titles[pageId] || 'Vantage Analytics';
    if (updateHash) window.location.hash = pageId;

    this.$('appSidebar')?.classList.remove('open');
    this.$('sidebarOverlay')?.classList.remove('open');

    this.updateWorkflowBar();
    requestAnimationFrame(() => {
      if (pageId === 'cleaning') this.renderCleaningResults();
      else if (pageId === 'analytics') {
        this.renderPowerBIDashboard();
        this.renderCustomDashboard();
      } else if (pageId === 'quality') {
        this.renderQualityPage();
      } else if (pageId === 'export') {
        this.renderExportPreview();
        this.renderReportPreview();
      }
      if (window.lucide) lucide.createIcons();
    });
  }

  updateWorkflowBar() {
    const hasData = this.dataEngine.cleanedData.length > 0;
    document.querySelectorAll('.wf-step[data-wf-step]').forEach(el => {
      const s = el.getAttribute('data-wf-step');
      el.classList.remove('active', 'completed');
      if (!hasData && s === 'upload') el.classList.add('active');
      else if (hasData && s === this.currentPageId) el.classList.add('active');
      else if (s === 'upload' && hasData) el.classList.add('completed');
      else if (s === 'cleaning' && this.hasAppliedCleaning) el.classList.add('completed');
      else if (s === 'analytics' && this.dashboardBuilder.widgets.length > 0) el.classList.add('completed');
      else if (s === 'quality' && this.changeHistory.length > 0) el.classList.add('completed');
    });

    const status = this.$('workflowStatusText');
    if (status) {
      status.textContent = !hasData
        ? 'Upload a dataset to begin'
        : this.hasAppliedCleaning
          ? `${this.changeHistory.length} cleaning action(s) applied`
          : 'Dataset loaded — ready to clean';
    }
  }

  /* ===================================================================
     Dataset Loading & Multi-Format Validation (CSV/XLS/XLSX/JSON/TSV/TXT)
     =================================================================== */

  loadPreset(presetId, silent = false) {
    const map = {
      marketing_10k: { count: 10000, name: 'App Marketing Campaign (10k Rows)' },
      marketing_25k: { count: 25000, name: 'Multi-Channel Benchmark (25k Rows)' },
      marketing_50k: { count: 50000, name: 'High-Volume Enterprise (50k Rows)' }
    };
    const meta = map[presetId] || map.marketing_10k;
    const rows = SampleDataGenerator.generateMarketingData(meta.count);
    this.initializePrimaryDataset(rows, meta.name, 'In-memory sample', silent);
  }

  initializePrimaryDataset(rows, fileName, fileSize, silent = false) {
    this.originalData = JSON.parse(JSON.stringify(rows));
    this.originalFileName = fileName;
    this.originalFileSize = fileSize;
    this.changeHistory = [];
    this.undoStack = [];
    this.missingHandledTotal = 0;
    this.duplicatesRemovedTotal = 0;
    this.transformationsTotal = 0;
    this.hasAppliedCleaning = false;
    this.anomalyResults = { anomalies: [], flaggedIndices: new Set() };
    this.analyticsChannel = 'ALL';
    this.analyticsStartDate = '';
    this.analyticsEndDate = '';
    this.cleanedPage = 1;

    this.dataEngine.loadData(rows);
    this.beforeProfile = CleaningStudio.profileDataset(this.originalData);
    this.updateFileMetaUI(fileName, fileSize, 'Loaded & previewed');
    this.refreshAllViews();

    if (!silent) {
      this.notify(`Loaded "${fileName}" (${rows.length.toLocaleString()} rows). Preview updated below.`, 'success');
      this.$('datasetOverviewSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  updateFileMetaUI(name, size, status) {
    if (this.$('metaFileName')) this.$('metaFileName').textContent = name;
    if (this.$('metaFileSize')) this.$('metaFileSize').textContent = size;
    if (this.$('metaUploadStatus')) this.$('metaUploadStatus').textContent = status;
    if (this.$('uploadStatusBadge')) {
      this.$('uploadStatusBadge').textContent = status;
      this.$('uploadStatusBadge').className = 'status-badge status-badge-success';
    }
  }

  handleDatasetUpload(file, target = 'primary') {
    const ext = file.name.split('.').pop().toLowerCase();
    const supported = ['csv', 'xls', 'xlsx', 'json', 'tsv', 'txt'];
    if (!supported.includes(ext)) {
      this.notify(`Unsupported file format (.${ext}). Please upload CSV, XLS, XLSX, JSON, TSV, or TXT.`, 'error');
      return;
    }

    const sizeText = CleaningStudio.formatBytes(file.size);
    this.showLoading(`Reading ${file.name}...`);

    const onParsed = (rows) => {
      this.hideLoading();
      if (!Array.isArray(rows) || rows.length === 0) {
        this.notify(`No tabular rows found in "${file.name}".`, 'error');
        return;
      }
      if (target === 'primary') {
        this.initializePrimaryDataset(rows, file.name, sizeText, false);
        this.navigateTo('cleaning');
      } else {
        this.dashboardNewData = JSON.parse(JSON.stringify(rows));
        this.dashboardNewName = file.name;
        this.dashboardSource = 'new';
        this.analyticsChannel = 'ALL';
        this.analyticsStartDate = '';
        this.analyticsEndDate = '';
        this.notify(`Loaded separate dashboard dataset "${file.name}" (${rows.length.toLocaleString()} rows). Your cleaned dataset on Page 1 is untouched.`, 'success');
        this.renderSourceCards();
        this.populateManualChartColumns();
        this.renderPowerBIDashboard();
        this.renderCustomDashboard();
      }
    };

    if (ext === 'csv' || ext === 'tsv' || ext === 'txt') {
      Papa.parse(file, {
        header: true,
        dynamicTyping: true,
        skipEmptyLines: true,
        complete: (res) => onParsed(res.data),
        error: () => { this.hideLoading(); this.notify(`Failed to parse ${file.name}.`, 'error'); }
      });
    } else if (ext === 'json') {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const parsed = JSON.parse(e.target.result);
          onParsed(Array.isArray(parsed) ? parsed : [parsed]);
        } catch {
          this.hideLoading();
          this.notify('Invalid JSON file structure.', 'error');
        }
      };
      reader.readAsText(file);
    } else {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
          const ws = wb.Sheets[wb.SheetNames[0]];
          onParsed(XLSX.utils.sheet_to_json(ws, { defval: null }));
        } catch {
          this.hideLoading();
          this.notify(`Could not read Excel workbook "${file.name}".`, 'error');
        }
      };
      reader.readAsArrayBuffer(file);
    }
  }

  /* ===================================================================
     Undo Stack & History Recording (Real Entries Only)
     =================================================================== */

  pushUndoSnapshot() {
    this.undoStack.push({
      data: JSON.parse(JSON.stringify(this.dataEngine.cleanedData)),
      missingHandled: this.missingHandledTotal,
      dupsRemoved: this.duplicatesRemovedTotal,
      transforms: this.transformationsTotal
    });
    if (this.undoStack.length > 15) this.undoStack.shift();
  }

  recordHistory({ category, operation, details, cols, affected, beforeAfter, status = 'Completed' }) {
    this.hasAppliedCleaning = true;
    this.changeHistory.unshift({
      time: new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      category,
      operation,
      details,
      cols: Array.isArray(cols) ? (cols.length ? cols.join(', ') : 'All') : (cols || 'All'),
      affected: typeof affected === 'number' ? affected.toLocaleString() : String(affected),
      beforeAfter: beforeAfter || '-',
      status
    });
    this.updateUndoButtons();
  }

  updateUndoButtons() {
    const canUndo = this.undoStack.length > 0;
    if (this.$('btnUndoCleaning')) this.$('btnUndoCleaning').disabled = !canUndo;
    if (this.$('btnQualityUndo')) this.$('btnQualityUndo').disabled = !canUndo;
  }

  undoLastChange() {
    if (this.undoStack.length === 0) return;
    const prev = this.undoStack.pop();
    this.dataEngine.cleanedData = prev.data;
    this.dataEngine.detectSchema();
    this.dataEngine.calculateMetrics();
    this.dataEngine.updateHealthScore();
    this.missingHandledTotal = prev.missingHandled;
    this.duplicatesRemovedTotal = prev.dupsRemoved;
    this.transformationsTotal = prev.transforms;
    this.changeHistory.shift();
    this.hasAppliedCleaning = this.changeHistory.length > 0;
    this.notify('Reverted the last cleaning operation.', 'info');
    this.refreshAllViews();
  }

  restoreOriginal() {
    if (this.originalData.length === 0) return;
    this.initializePrimaryDataset(JSON.parse(JSON.stringify(this.originalData)), this.originalFileName, this.originalFileSize, true);
    this.notify(`Original dataset restored (${this.originalData.length.toLocaleString()} rows).`, 'info');
  }

  /* ===================================================================
     Page 1: Natural Language Cleaning Prompt
     =================================================================== */

  previewNlCleaningPlan() {
    const text = this.$('nlCleaningInput').value.trim();
    const result = CleaningStudio.parseNaturalLanguagePrompt(text, this.dataEngine.cleanedData);
    const box = this.$('nlPlanBox');
    box.hidden = false;

    if (!result.understood) {
      this.pendingNlPlan = null;
      this.$('nlPlanTitle').textContent = 'Need Clarification';
      this.$('nlPlanWarning').hidden = true;
      this.$('nlPlanMessage').textContent = result.message;
      this.$('nlPlanList').innerHTML = '';
      this.$('btnConfirmNlPlan').hidden = true;
      return;
    }

    this.pendingNlPlan = result.plan;
    this.$('nlPlanTitle').textContent = `Planned Operations (${result.plan.length})`;
    this.$('nlPlanWarning').hidden = !result.hasDestructive;
    this.$('nlPlanMessage').textContent = result.hasDestructive
      ? 'Review carefully — some steps remove rows. Click "Confirm & Apply Cleaning" to proceed.'
      : 'Ready to run non-destructive improvements on your dataset.';
    this.$('nlPlanList').innerHTML = result.plan.map(s => `
      <li>
        <div><strong>${this.esc(s.label)}</strong><div style="color:var(--text-secondary);font-size:0.75rem;">${this.esc(s.description)}</div></div>
        <span class="status-badge ${s.destructive ? 'status-badge-warning' : 'status-badge-neutral'}">${s.destructive ? 'Removes rows' : 'Updates cells'}</span>
      </li>
    `).join('');
    this.$('btnConfirmNlPlan').hidden = false;
  }

  applyNlCleaningDirectly() {
    this.previewNlCleaningPlan();
    if (!this.pendingNlPlan) return;
    if (this.pendingNlPlan.some(s => s.destructive)) {
      this.notify('Please review the destructive steps shown below and click "Confirm & Apply Cleaning".', 'warning');
      return;
    }
    this.executePendingNlPlan();
  }

  executePendingNlPlan() {
    if (!this.pendingNlPlan || this.pendingNlPlan.length === 0) return;
    const plan = this.pendingNlPlan;
    this.pendingNlPlan = null;
    this.$('nlPlanBox').hidden = true;

    this.showLoading('Applying natural language cleaning plan...');
    setTimeout(() => {
      this.pushUndoSnapshot();
      const summaryParts = [];

      plan.forEach(step => {
        const beforeRows = this.dataEngine.cleanedData.length;
        if (step.type === 'REMOVE_DUPLICATES') {
          const res = CleaningStudio.removeDuplicatesByCols(this.dataEngine.cleanedData, step.columns || []);
          this.dataEngine.cleanedData = res.rows;
          this.duplicatesRemovedTotal += res.removed;
          this.recordHistory({
            category: 'duplicate', operation: 'Duplicate Removal',
            details: `${res.removed.toLocaleString()} duplicate row(s) removed`,
            cols: res.checkedCols, affected: res.removed,
            beforeAfter: `${beforeRows} → ${res.rows.length} rows`
          });
          summaryParts.push(`${res.removed} duplicates removed`);
        } else if (step.type === 'REMOVE_MISSING_ROWS') {
          const res = CleaningStudio.removeMissingRows(this.dataEngine.cleanedData, step.column);
          this.dataEngine.cleanedData = res.rows;
          this.missingHandledTotal += res.removed;
          this.recordHistory({
            category: 'missing', operation: 'Remove Missing Rows',
            details: `${res.removed.toLocaleString()} incomplete row(s) removed`,
            cols: step.column, affected: res.removed,
            beforeAfter: `${beforeRows} → ${res.rows.length} rows`
          });
          summaryParts.push(`${res.removed} blank rows removed`);
        } else if (step.type === 'FILL_MISSING') {
          const res = CleaningStudio.fillMissing(this.dataEngine.cleanedData, { strategy: step.strategy, column: step.column });
          this.missingHandledTotal += res.affectedCells;
          this.recordHistory({
            category: 'missing', operation: `Fill Missing (${step.strategy})`,
            details: `${res.affectedCells.toLocaleString()} cell(s) filled`,
            cols: res.affectedCols.length ? res.affectedCols : step.column,
            affected: res.affectedCells, beforeAfter: `${res.affectedCells} blanks fixed`
          });
          summaryParts.push(`${res.affectedCells} missing cells filled`);
        } else if (step.type === 'TRIM_SPACES') {
          const res = CleaningStudio.trimWhitespace(this.dataEngine.cleanedData, step.column);
          this.recordHistory({
            category: 'format', operation: 'Trim Spaces',
            details: `${res.affectedCells.toLocaleString()} cell(s) trimmed`,
            cols: res.affectedCols.length ? res.affectedCols : step.column,
            affected: res.affectedCells, beforeAfter: 'Extra whitespace removed'
          });
          summaryParts.push(`${res.affectedCells} trimmed`);
        } else if (step.type === 'STANDARDIZE_TEXT') {
          const res = CleaningStudio.standardizeText(this.dataEngine.cleanedData, step.column, step.caseMode);
          this.recordHistory({
            category: 'format', operation: `Standardize Text (${step.caseMode})`,
            details: `${res.affectedCells.toLocaleString()} value(s) updated in ${step.column}`,
            cols: step.column, affected: res.affectedCells, beforeAfter: `Converted to ${step.caseMode} case`
          });
          summaryParts.push(`${step.column} standardized`);
        } else if (step.type === 'NORMALIZE_DATES') {
          const res = CleaningStudio.normalizeDates(this.dataEngine.cleanedData, step.column);
          this.recordHistory({
            category: 'format', operation: 'Normalize Dates',
            details: `${res.affectedCells.toLocaleString()} date(s) formatted as YYYY-MM-DD`,
            cols: step.column, affected: res.affectedCells, beforeAfter: `${res.failedCells} invalid`
          });
          summaryParts.push(`${step.column} dates normalized`);
        } else if (step.type === 'CAP_OUTLIERS' || step.type === 'REMOVE_OUTLIERS') {
          const action = step.type === 'CAP_OUTLIERS' ? 'cap' : 'remove';
          const res = CleaningStudio.treatOutliers(this.dataEngine.cleanedData, step.column, action, 'iqr');
          this.dataEngine.cleanedData = res.rows;
          this.transformationsTotal++;
          this.recordHistory({
            category: 'outlier', operation: action === 'cap' ? 'Cap Outliers' : 'Remove Outliers',
            details: `${res.affected.toLocaleString()} outlier(s) ${action === 'cap' ? 'capped' : 'removed'} in ${step.column}`,
            cols: step.column, affected: res.affected,
            beforeAfter: `Bounds [${res.lower.toFixed(1)}, ${res.upper.toFixed(1)}]`
          });
          summaryParts.push(`${res.affected} outliers ${action === 'cap' ? 'capped' : 'removed'}`);
        } else if (step.type === 'DETECT_ANOMALIES') {
          this.runAnomalyScan(false);
          summaryParts.push(`${this.anomalyResults.anomalies.length} anomalies flagged`);
        }
      });

      this.dataEngine.detectSchema();
      this.dataEngine.calculateMetrics();
      this.dataEngine.updateHealthScore();
      this.hideLoading();
      this.refreshAllViews();
      this.showCleaningSuccess(`Completed: ${summaryParts.join(' • ')}.`);
    }, 100);
  }

  /* ===================================================================
     Page 1: Manual Accordion Cleaning Operations
     =================================================================== */

  runMissingValueOperation() {
    const col = this.$('missColSelect').value;
    const strategy = this.$('missStrategySelect').value;
    const customValue = this.$('missCustomInput').value;

    if (strategy === 'custom' && customValue.trim() === '') {
      this.notify('Enter a custom replacement value first.', 'warning');
      return;
    }

    this.pushUndoSnapshot();
    const beforeRows = this.dataEngine.cleanedData.length;
    if (strategy === 'remove') {
      const res = CleaningStudio.removeMissingRows(this.dataEngine.cleanedData, col);
      this.dataEngine.cleanedData = res.rows;
      this.missingHandledTotal += res.removed;
      this.recordHistory({
        category: 'missing', operation: 'Remove Missing Rows',
        details: `${res.removed.toLocaleString()} row(s) with blanks removed`,
        cols: col, affected: res.removed, beforeAfter: `${beforeRows} → ${res.rows.length} rows`
      });
      this.showCleaningSuccess(`Removed ${res.removed.toLocaleString()} row(s) containing missing values.`);
    } else {
      const res = CleaningStudio.fillMissing(this.dataEngine.cleanedData, { strategy, column: col, customValue });
      this.missingHandledTotal += res.affectedCells;
      this.recordHistory({
        category: 'missing', operation: `Fill Missing (${strategy})`,
        details: `${res.affectedCells.toLocaleString()} missing cell(s) filled`,
        cols: res.affectedCols.length ? res.affectedCols : col,
        affected: res.affectedCells, beforeAfter: `${res.affectedCells} cells imputed`
      });
      this.showCleaningSuccess(`Filled ${res.affectedCells.toLocaleString()} missing cell(s) using ${strategy}.`);
    }
    this.dataEngine.calculateMetrics();
    this.dataEngine.updateHealthScore();
    this.refreshAllViews();
  }

  getSelectedDupColumns() {
    return Array.from(document.querySelectorAll('#dupColsCheckboxes input:checked')).map(el => el.value);
  }

  identifyDuplicatesUI() {
    const cols = this.getSelectedDupColumns();
    const res = CleaningStudio.findDuplicates(this.dataEngine.cleanedData, cols);
    this.$('dupIdentifyResult').textContent = `Found ${res.count.toLocaleString()} duplicate row(s) checking ${res.checkedCols.length} column(s).`;
  }

  removeDuplicatesUI() {
    const cols = this.getSelectedDupColumns();
    const beforeRows = this.dataEngine.cleanedData.length;
    this.pushUndoSnapshot();
    const res = CleaningStudio.removeDuplicatesByCols(this.dataEngine.cleanedData, cols);
    this.dataEngine.cleanedData = res.rows;
    this.duplicatesRemovedTotal += res.removed;
    this.recordHistory({
      category: 'duplicate', operation: 'Duplicate Removal',
      details: `${res.removed.toLocaleString()} duplicate row(s) removed`,
      cols: res.checkedCols, affected: res.removed, beforeAfter: `${beforeRows} → ${res.rows.length} rows`
    });
    this.dataEngine.updateHealthScore();
    this.refreshAllViews();
    this.showCleaningSuccess(`Removed ${res.removed.toLocaleString()} duplicate row(s).`);
  }

  runTrimSpaces() {
    const col = this.$('trimColSelect').value;
    this.pushUndoSnapshot();
    const res = CleaningStudio.trimWhitespace(this.dataEngine.cleanedData, col);
    this.recordHistory({
      category: 'format', operation: 'Trim Whitespace',
      details: `${res.affectedCells.toLocaleString()} cell(s) cleaned`,
      cols: res.affectedCols.length ? res.affectedCols : col, affected: res.affectedCells, beforeAfter: 'Extra spaces trimmed'
    });
    this.refreshAllViews();
    this.showCleaningSuccess(`Trimmed extra spaces in ${res.affectedCells.toLocaleString()} cell(s).`);
  }

  runStandardizeCase() {
    const col = this.$('caseColSelect').value;
    const mode = this.$('caseModeSelect').value;
    this.pushUndoSnapshot();
    const res = CleaningStudio.standardizeText(this.dataEngine.cleanedData, col, mode);
    this.recordHistory({
      category: 'format', operation: `Standardize Text (${mode})`,
      details: `${res.affectedCells.toLocaleString()} cell(s) formatted`,
      cols: col, affected: res.affectedCells, beforeAfter: `${mode} case applied`
    });
    this.refreshAllViews();
    this.showCleaningSuccess(`Standardized ${res.affectedCells.toLocaleString()} value(s) in "${col}".`);
  }

  runConvertType() {
    const col = this.$('typeColSelect').value;
    const target = this.$('typeTargetSelect').value;
    this.pushUndoSnapshot();
    const res = CleaningStudio.convertColumnType(this.dataEngine.cleanedData, col, target);
    this.recordHistory({
      category: 'format', operation: `Convert Type → ${target}`,
      details: `${res.affectedCells.toLocaleString()} converted (${res.failedCells} skipped)`,
      cols: col, affected: res.affectedCells, beforeAfter: `Target: ${target}`
    });
    this.dataEngine.detectSchema();
    this.dataEngine.calculateMetrics();
    this.refreshAllViews();
    this.showCleaningSuccess(`Converted "${col}" (${res.affectedCells.toLocaleString()} updated, ${res.failedCells} could not convert).`);
  }

  runRenameCol() {
    const oldName = this.$('renameColSelect').value;
    const newName = this.$('renameNewInput').value.trim();
    this.pushUndoSnapshot();
    const res = CleaningStudio.renameColumn(this.dataEngine.cleanedData, oldName, newName);
    if (!res.success) {
      this.undoStack.pop();
      this.notify(res.reason, 'warning');
      return;
    }
    this.$('renameNewInput').value = '';
    this.transformationsTotal++;
    this.recordHistory({
      category: 'format', operation: 'Rename Column',
      details: `"${res.oldName}" → "${res.newName}"`,
      cols: res.newName, affected: 1, beforeAfter: `${res.oldName} → ${res.newName}`
    });
    this.dataEngine.detectSchema();
    this.refreshAllViews();
    this.showCleaningSuccess(`Renamed column "${res.oldName}" to "${res.newName}".`);
  }

  runCreateCalcCol() {
    const newName = this.$('calcNewName').value.trim();
    const colA = this.$('calcColA').value;
    const operator = this.$('calcOp').value;
    const colB = this.$('calcColB').value;
    this.pushUndoSnapshot();
    const res = CleaningStudio.createCalculatedColumn(this.dataEngine.cleanedData, { newName, colA, operator, colB });
    if (!res.success) {
      this.undoStack.pop();
      this.notify(res.reason, 'warning');
      return;
    }
    this.$('calcNewName').value = '';
    this.transformationsTotal++;
    this.recordHistory({
      category: 'transform', operation: 'Calculated Column',
      details: `Created "${res.name}" from ${colA} ${operator} ${colB}`,
      cols: res.name, affected: res.affectedRows, beforeAfter: '+1 column'
    });
    this.refreshAllViews();
    this.showCleaningSuccess(`Created calculated column "${res.name}" across ${res.affectedRows.toLocaleString()} rows.`);
  }

  runReplaceValues() {
    const column = this.$('replaceColSelect').value;
    const findValue = this.$('replaceFindInput').value;
    const replaceWith = this.$('replaceWithInput').value;
    if (!findValue) {
      this.notify('Enter a value to find.', 'warning');
      return;
    }
    this.pushUndoSnapshot();
    const res = CleaningStudio.replaceValues(this.dataEngine.cleanedData, { column, findValue, replaceWith });
    this.transformationsTotal++;
    this.recordHistory({
      category: 'transform', operation: 'Replace Values',
      details: `Replaced "${findValue}" with "${replaceWith}" in ${res.affectedCells.toLocaleString()} cell(s)`,
      cols: column, affected: res.affectedCells, beforeAfter: `"${findValue}" → "${replaceWith}"`
    });
    this.dataEngine.calculateMetrics();
    this.refreshAllViews();
    this.showCleaningSuccess(`Replaced ${res.affectedCells.toLocaleString()} matching value(s) in "${column}".`);
  }

  runFilterRows() {
    const column = this.$('filterColSelect').value;
    const operator = this.$('filterOpSelect').value;
    const value = this.$('filterValInput').value;
    const beforeRows = this.dataEngine.cleanedData.length;
    this.pushUndoSnapshot();
    const res = CleaningStudio.filterRows(this.dataEngine.cleanedData, { column, operator, value });
    this.dataEngine.cleanedData = res.rows;
    this.transformationsTotal++;
    this.recordHistory({
      category: 'transform', operation: 'Filter Rows',
      details: `Kept rows where ${column} ${operator} "${value}" (${res.removed.toLocaleString()} dropped)`,
      cols: column, affected: res.removed, beforeAfter: `${beforeRows} → ${res.rows.length} rows`
    });
    this.refreshAllViews();
    this.showCleaningSuccess(`Filtered dataset: kept ${res.rows.length.toLocaleString()} row(s), removed ${res.removed.toLocaleString()}.`);
  }

  runOutlierCol(mode) {
    const col = this.$('outlierColSelect').value;
    const method = this.$('outlierMethodSelect').value;
    const box = this.$('outlierResultBox');
    box.hidden = false;

    if (!col) { box.textContent = 'Select a numeric column first.'; return; }

    if (mode === 'detect') {
      const det = CleaningStudio.detectOutliersForColumn(this.dataEngine.cleanedData, col, method);
      const samples = det.indices.slice(0, 6).map(x => x.value.toLocaleString()).join(', ');
      box.textContent = `Detected ${det.count.toLocaleString()} outlier(s) in "${col}" using ${method.toUpperCase()} (normal range: ${det.lower.toFixed(2)} to ${det.upper.toFixed(2)}).${samples ? ` Sample values: ${samples}.` : ''}`;
      return;
    }

    this.pushUndoSnapshot();
    const beforeRows = this.dataEngine.cleanedData.length;
    const res = CleaningStudio.treatOutliers(this.dataEngine.cleanedData, col, mode, method);
    this.dataEngine.cleanedData = res.rows;
    this.transformationsTotal++;
    this.recordHistory({
      category: 'outlier', operation: mode === 'cap' ? 'Cap Outliers' : 'Remove Outliers',
      details: `${res.affected.toLocaleString()} outlier(s) ${mode === 'cap' ? 'capped' : 'removed'} in ${col} (${method.toUpperCase()})`,
      cols: col, affected: res.affected,
      beforeAfter: mode === 'cap' ? `Bounds [${res.lower.toFixed(1)}, ${res.upper.toFixed(1)}]` : `${beforeRows} → ${res.rows.length} rows`
    });
    this.dataEngine.calculateMetrics();
    this.refreshAllViews();
    box.textContent = `${mode === 'cap' ? 'Capped' : 'Removed'} ${res.affected.toLocaleString()} outlier value(s) in "${col}".`;
    this.showCleaningSuccess(`${mode === 'cap' ? 'Capped' : 'Removed'} ${res.affected.toLocaleString()} outlier(s) in "${col}".`);
  }

  runAnomalyScan(showBanner = true) {
    this.anomalyResults = AnomalyEngine.detectAnomalies(this.dataEngine.cleanedData, this.dataEngine.schema);
    if (this.$('accBadgeOutliers')) {
      this.$('accBadgeOutliers').textContent = `${this.anomalyResults.anomalies.length.toLocaleString()} anomalies`;
    }
    this.renderAnomalyFeed();
    if (showBanner) {
      this.notify(`Found ${this.anomalyResults.anomalies.length.toLocaleString()} statistical anomalies.`, 'warning');
    }
  }

  showCleaningSuccess(message) {
    const banner = this.$('cleaningSuccessBanner');
    if (banner) {
      banner.hidden = false;
      this.$('cleaningSuccessText').textContent = message;
    }
    this.notify(message, 'success');
    this.$('cleaningResultsSection')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  /* ===================================================================
     Page 1 Renderers: Overview, Dropdowns, Results & Preview Table
     =================================================================== */

  populateCleaningSelectors() {
    const data = this.dataEngine.cleanedData;
    const cols = data.length ? Object.keys(data[0]) : [];
    const numCols = cols.filter(c => CleaningStudio.detectColumnType(data, c).type === 'Number');
    const textCols = cols.filter(c => CleaningStudio.detectColumnType(data, c).type === 'Text');

    const fillSel = (id, list, includeAll = false, allLabel = 'All Columns') => {
      const el = this.$(id);
      if (!el) return;
      const cur = el.value;
      el.innerHTML = (includeAll ? `<option value="ALL">${allLabel}</option>` : '') +
        list.map(c => `<option value="${this.esc(c)}">${this.esc(c)}</option>`).join('');
      if (list.includes(cur) || (includeAll && cur === 'ALL')) el.value = cur;
    };

    fillSel('missColSelect', cols, true, 'All Columns');
    fillSel('trimColSelect', textCols.length ? textCols : cols, true, 'All Text Columns');
    fillSel('caseColSelect', textCols.length ? textCols : cols);
    fillSel('typeColSelect', cols);
    fillSel('renameColSelect', cols);
    fillSel('calcColA', numCols.length ? numCols : cols);
    fillSel('calcColB', numCols.length ? numCols : cols);
    fillSel('replaceColSelect', cols);
    fillSel('filterColSelect', cols);
    fillSel('outlierColSelect', numCols);

    const dupWrap = this.$('dupColsCheckboxes');
    if (dupWrap) {
      dupWrap.innerHTML = cols.filter(c => !CleaningStudio.COMPUTED_KPI_COLS.has(c)).map(c => `
        <label class="checkbox-pill"><input type="checkbox" value="${this.esc(c)}"> ${this.esc(c)}</label>
      `).join('');
    }
  }

  renderOverviewAndPreview() {
    const prof = CleaningStudio.profileDataset(this.dataEngine.cleanedData);

    // Sidebar session info
    const hasData = prof.rowCount > 0;
    if (this.$('sidebarActiveDataset')) this.$('sidebarActiveDataset').textContent = hasData ? this.originalFileName : 'No dataset uploaded';
    if (this.$('sidebarDatasetMeta')) this.$('sidebarDatasetMeta').textContent = `${prof.rowCount.toLocaleString()} rows • ${prof.colCount} cols`;
    if (this.$('sidebarHealthBadge')) this.$('sidebarHealthBadge').textContent = hasData ? `${prof.healthScore}%` : '—';
    if (this.$('sidebarCleanState')) {
      this.$('sidebarCleanState').textContent = !hasData
        ? 'Status: Waiting for file'
        : this.hasAppliedCleaning
          ? `Cleaned (${this.changeHistory.length} steps)`
          : 'Ready to clean';
    }

    // Overview KPIs
    if (this.$('ovTotalRows')) this.$('ovTotalRows').textContent = prof.rowCount.toLocaleString();
    if (this.$('ovTotalCols')) this.$('ovTotalCols').textContent = prof.colCount.toLocaleString();
    if (this.$('ovMissingVals')) this.$('ovMissingVals').textContent = prof.missingCells.toLocaleString();
    if (this.$('ovDuplicates')) this.$('ovDuplicates').textContent = prof.duplicates.toLocaleString();
    if (this.$('ovMemoryUsage')) this.$('ovMemoryUsage').textContent = CleaningStudio.formatBytes(prof.memoryBytes);

    const typeCounts = {};
    prof.colProfiles.forEach(p => { typeCounts[p.type] = (typeCounts[p.type] || 0) + 1; });
    if (this.$('ovDataTypes')) {
      this.$('ovDataTypes').textContent = Object.entries(typeCounts).map(([t, n]) => `${n} ${t}`).join(', ') || '-';
    }

    if (this.$('accBadgeMissing')) this.$('accBadgeMissing').textContent = `${prof.missingCells.toLocaleString()} missing`;
    if (this.$('accBadgeDuplicates')) this.$('accBadgeDuplicates').textContent = `${prof.duplicates.toLocaleString()} duplicates`;

    // 8-row preview table
    this.renderSimpleTable('ovPreviewHeadRow', 'ovPreviewBody', this.dataEngine.cleanedData.slice(0, 8));
  }

  renderCleaningResults() {
    const before = this.beforeProfile || CleaningStudio.profileDataset(this.originalData);
    const after = CleaningStudio.profileDataset(this.dataEngine.cleanedData);

    if (this.$('resRowsFlow')) this.$('resRowsFlow').textContent = `${before.rowCount.toLocaleString()} → ${after.rowCount.toLocaleString()}`;
    if (this.$('resColsFlow')) this.$('resColsFlow').textContent = `${before.colCount} → ${after.colCount}`;
    if (this.$('resMissingHandled')) this.$('resMissingHandled').textContent = this.missingHandledTotal.toLocaleString();
    if (this.$('resDupRemoved')) this.$('resDupRemoved').textContent = this.duplicatesRemovedTotal.toLocaleString();
    if (this.$('resTransformCount')) this.$('resTransformCount').textContent = this.transformationsTotal.toLocaleString();
    if (this.$('resRemainingIssues')) this.$('resRemainingIssues').textContent = (after.missingCells + after.duplicates).toLocaleString();

    if (this.$('resultsStatusBadge')) {
      this.$('resultsStatusBadge').textContent = this.hasAppliedCleaning ? `${this.changeHistory.length} change(s) applied` : 'No cleaning applied yet';
      this.$('resultsStatusBadge').className = 'status-badge ' + (this.hasAppliedCleaning ? 'status-badge-success' : 'status-badge-neutral');
    }

    const deltaBadge = (b, a, lowerBetter = false) => {
      const diff = a - b;
      if (diff === 0) return '<span class="delta-badge delta-neutral">0</span>';
      const good = lowerBetter ? diff < 0 : diff > 0;
      return `<span class="delta-badge ${good ? 'delta-positive' : 'delta-negative'}">${diff > 0 ? '+' : ''}${diff.toLocaleString()}</span>`;
    };

    if (this.$('cleaningComparisonBody')) {
      this.$('cleaningComparisonBody').innerHTML = [
        ['Total Rows', before.rowCount.toLocaleString(), after.rowCount.toLocaleString(), deltaBadge(before.rowCount, after.rowCount, false)],
        ['Total Columns', before.colCount, after.colCount, deltaBadge(before.colCount, after.colCount, false)],
        ['Duplicate Rows', before.duplicates.toLocaleString(), after.duplicates.toLocaleString(), deltaBadge(before.duplicates, after.duplicates, true)],
        ['Missing Cells', before.missingCells.toLocaleString(), after.missingCells.toLocaleString(), deltaBadge(before.missingCells, after.missingCells, true)],
        ['Data Health Score', `${before.healthScore}%`, `${after.healthScore}%`, deltaBadge(before.healthScore, after.healthScore, false)]
      ].map(([m, b, a, d]) => `<tr><td><strong>${m}</strong></td><td>${b}</td><td>${a}</td><td>${d}</td></tr>`).join('');
    }

    this.chartManager.renderCleaningComparisonChart('cleaningComparisonChart', before, after);
    this.renderCleanedPreviewTable();
  }

  renderCleanedPreviewTable() {
    let rows = this.dataEngine.cleanedData;
    if (this.cleanedSearch) {
      rows = rows.filter(r => Object.values(r).some(v => String(v ?? '').toLowerCase().includes(this.cleanedSearch)));
    }
    const maxPage = Math.ceil(rows.length / this.cleanedRowsPerPage) || 1;
    if (this.cleanedPage > maxPage) this.cleanedPage = maxPage;
    const start = (this.cleanedPage - 1) * this.cleanedRowsPerPage;
    const pageRows = rows.slice(start, start + this.cleanedRowsPerPage);

    this.renderSimpleTable('cleanedPreviewHeadRow', 'cleanedPreviewBody', pageRows);
    if (this.$('cleanedPageNum')) this.$('cleanedPageNum').textContent = String(this.cleanedPage);
    if (this.$('cleanedPaginationInfo')) {
      this.$('cleanedPaginationInfo').textContent = `Page ${this.cleanedPage} of ${maxPage.toLocaleString()} (${rows.length.toLocaleString()} rows)`;
    }
    if (this.$('btnCleanedPrev')) this.$('btnCleanedPrev').disabled = this.cleanedPage <= 1;
    if (this.$('btnCleanedNext')) this.$('btnCleanedNext').disabled = this.cleanedPage >= maxPage;
  }

  /* ===================================================================
     Page 2: Power BI Analytics & 15-Chart Dashboard Builder
     =================================================================== */

  getActiveAnalyticsDataset() {
    return this.dashboardSource === 'new' && this.dashboardNewData.length > 0
      ? this.dashboardNewData
      : this.dataEngine.cleanedData;
  }

  getActiveAnalyticsName() {
    return this.dashboardSource === 'new' && this.dashboardNewName
      ? this.dashboardNewName
      : this.originalFileName;
  }

  getFilteredAnalyticsSlice() {
    let rows = this.getActiveAnalyticsDataset();
    if (rows.length === 0) return [];
    const { channelCol, dateCol } = this.detectSchemaQuick(rows);

    if (this.analyticsChannel !== 'ALL' && channelCol) {
      rows = rows.filter(r => String(r[channelCol]) === this.analyticsChannel);
    }
    if (dateCol && (this.analyticsStartDate || this.analyticsEndDate)) {
      rows = rows.filter(r => {
        const d = String(r[dateCol] ?? '').slice(0, 10);
        if (this.analyticsStartDate && d < this.analyticsStartDate) return false;
        if (this.analyticsEndDate && d > this.analyticsEndDate) return false;
        return true;
      });
    }
    return rows;
  }

  detectSchemaQuick(rows) {
    if (!rows || rows.length === 0) return {};
    const keys = Object.keys(rows[0]);
    const find = (regs) => keys.find(k => regs.some(r => r.test(k.toLowerCase()))) || null;
    return {
      dateCol: find([/date/, /time/, /day/]),
      channelCol: find([/channel/, /platform/, /source/, /medium/]),
      impressionsCol: find([/impression/, /impr/, /views/]),
      clicksCol: find([/click/, /taps/]),
      installsCol: find([/install/, /download/]),
      conversionsCol: find([/conversion/, /conv/, /purchase/, /order/]),
      costCol: find([/cost/, /spend/, /price/, /expense/])
    };
  }

  switchDashboardSource(src) {
    if (src === 'new' && this.dashboardNewData.length === 0) {
      this.$('dashboardFileInput')?.click();
      return;
    }
    this.dashboardSource = src;
    this.analyticsChannel = 'ALL';
    this.analyticsStartDate = '';
    this.analyticsEndDate = '';
    this.renderSourceCards();
    this.populateManualChartColumns();
    this.renderPowerBIDashboard();
    this.renderCustomDashboard();
  }

  renderSourceCards() {
    const isCleaned = this.dashboardSource === 'cleaned';
    const hasCleaned = this.dataEngine.cleanedData.length > 0;
    this.$('sourceCleanedCard')?.classList.toggle('active', isCleaned && hasCleaned);
    this.$('sourceNewCard')?.classList.toggle('active', !isCleaned);
    this.$('sourceCleanedBadge').textContent = !hasCleaned ? 'Waiting for data' : (isCleaned ? 'Active Source' : 'Available');
    this.$('sourceCleanedBadge').className = 'status-badge ' + (isCleaned && hasCleaned ? 'status-badge-success' : 'status-badge-neutral');
    this.$('sourceCleanedMeta').textContent = hasCleaned
      ? `${this.originalFileName} • ${this.dataEngine.cleanedData.length.toLocaleString()} rows`
      : 'No dataset uploaded yet • 0 rows';

    this.$('sourceNewBadge').textContent = !isCleaned ? 'Active Source' : (this.dashboardNewData.length ? 'Ready to switch' : 'Separate dataset');
    this.$('sourceNewBadge').className = 'status-badge ' + (!isCleaned ? 'status-badge-success' : 'status-badge-neutral');
    this.$('sourceNewMeta').textContent = this.dashboardNewData.length
      ? `${this.dashboardNewName} • ${this.dashboardNewData.length.toLocaleString()} rows`
      : 'No separate dashboard file uploaded yet';
    if (this.$('btnUseNewSource')) this.$('btnUseNewSource').hidden = this.dashboardNewData.length === 0 || !isCleaned;
  }

  renderPowerBIDashboard() {
    this.renderSourceCards();
    const base = this.getActiveAnalyticsDataset();
    const schema = this.detectSchemaQuick(base);

    // Populate channel slicer
    const chSel = this.$('analyticsChannelFilter');
    if (chSel && schema.channelCol) {
      const chs = Array.from(new Set(base.map(r => r[schema.channelCol]).filter(v => !CleaningStudio.isBlank(v)))).map(String);
      chSel.innerHTML = `<option value="ALL">All Channels</option>` + chs.map(c => `<option value="${this.esc(c)}">${this.esc(c)}</option>`).join('');
      chSel.value = chs.includes(this.analyticsChannel) ? this.analyticsChannel : 'ALL';
    }
    if (this.$('analyticsStartDate')) this.$('analyticsStartDate').value = this.analyticsStartDate;
    if (this.$('analyticsEndDate')) this.$('analyticsEndDate').value = this.analyticsEndDate;

    const sliced = this.getFilteredAnalyticsSlice();
    if (this.$('analyticsSliceCount')) {
      this.$('analyticsSliceCount').textContent = sliced.length === base.length
        ? `Showing all ${base.length.toLocaleString()} records`
        : `Filtering ${sliced.length.toLocaleString()} of ${base.length.toLocaleString()} records`;
    }

    // KPI calculation (reuse dataEngine logic!)
    const prevSchema = this.dataEngine.schema;
    this.dataEngine.schema = schema;
    const kpis = this.dataEngine.getKPIAggregates(sliced);
    this.dataEngine.schema = prevSchema;

    if (this.$('biCtrVal')) this.$('biCtrVal').textContent = `${kpis.avgCTR}%`;
    if (this.$('biCrVal')) this.$('biCrVal').textContent = `${kpis.avgCR}%`;
    if (this.$('biCpiVal')) this.$('biCpiVal').textContent = `$${kpis.avgCPI.toFixed(2)}`;
    if (this.$('biInstallsVal')) this.$('biInstallsVal').textContent = Math.round(kpis.totalInstalls).toLocaleString();
    if (this.$('biSpendVal')) this.$('biSpendVal').textContent = `$${Math.round(kpis.totalSpend).toLocaleString()}`;

    this.switchMainChart(this.chartManager.currentType, sliced, schema);
    this.chartManager.renderChannelComparisonChart('channelComparisonChart', sliced, schema);
    this.chartManager.renderChannelEfficiencyChart('channelEfficiencyChart', sliced, schema);
  }

  switchMainChart(type, overrideRows = null, overrideSchema = null) {
    const rows = overrideRows || this.getFilteredAnalyticsSlice();
    const schema = overrideSchema || this.detectSchemaQuick(rows);
    const titles = {
      installs_trend: 'Installs & Conversions Trend',
      cost_cpi: 'Total Spend vs. Cost Per Install (CPI)',
      channel_breakdown: 'Installs Share by Channel'
    };
    if (this.$('mainChartTitle')) this.$('mainChartTitle').textContent = titles[type] || titles.installs_trend;
    this.chartManager.renderChart('mainAnalyticsChart', rows, schema, type);
  }

  populateManualChartTypes() {
    const sel = this.$('manualChartType');
    if (!sel) return;
    sel.innerHTML = DashboardBuilder.CHART_TYPES.map(t => `<option value="${t.id}">${t.label}</option>`).join('');
    this.updateManualChartFormFields();
  }

  populateManualChartColumns() {
    const rows = this.getActiveAnalyticsDataset();
    const cols = rows.length ? Object.keys(rows[0]) : [];
    const fill = (id, withEmpty = false) => {
      const el = this.$(id);
      if (!el) return;
      el.innerHTML = (withEmpty ? `<option value="">None</option>` : '') +
        cols.map(c => `<option value="${this.esc(c)}">${this.esc(c)}</option>`).join('');
    };
    fill('manualXCol');
    fill('manualYCol');
    fill('manualGroupCol');
    fill('manualFilterCol', true);
  }

  updateManualChartFormFields() {
    const typeId = this.$('manualChartType')?.value || 'bar';
    const meta = DashboardBuilder.CHART_TYPES.find(t => t.id === typeId) || DashboardBuilder.CHART_TYPES[0];
    if (this.$('manualXWrap')) this.$('manualXWrap').hidden = typeId === 'kpi' || typeId === 'table';
    if (this.$('manualYWrap')) this.$('manualYWrap').hidden = !meta.needsY;
    if (this.$('manualAggWrap')) this.$('manualAggWrap').hidden = !meta.needsAgg;
    if (this.$('manualGroupWrap')) this.$('manualGroupWrap').hidden = !meta.groupable;
  }

  addManualChartFromForm() {
    const type = this.$('manualChartType').value;
    const xCol = this.$('manualXCol').value;
    const yCol = this.$('manualYCol').value;
    const groupCol = this.$('manualGroupCol').value;
    const agg = this.$('manualAgg').value;
    const filterCol = this.$('manualFilterCol').value;
    const filterVal = this.$('manualFilterVal').value.trim();
    const customTitle = this.$('manualChartTitle').value.trim();
    const meta = DashboardBuilder.CHART_TYPES.find(t => t.id === type);

    const title = customTitle || `${meta ? meta.label : type}${yCol && meta?.needsY ? `: ${yCol}` : ''}${xCol && type !== 'kpi' ? ` by ${xCol}` : ''}`;
    this.dashboardBuilder.addWidget({ title, type, xCol, yCol, groupCol, agg, filterCol, filterVal });
    this.$('manualChartTitle').value = '';
    this.renderCustomDashboard();
    this.notify(`Added "${title}" to your custom dashboard.`, 'success');
  }

  loadSuggestedCharts() {
    const rows = this.getActiveAnalyticsDataset();
    const suggestions = this.dashboardBuilder.suggestCharts(rows);
    if (suggestions.length === 0) {
      this.notify('Could not auto-suggest charts for this dataset.', 'warning');
      return;
    }
    suggestions.forEach(s => this.dashboardBuilder.addWidget(s));
    this.renderCustomDashboard();
    this.notify(`Added ${suggestions.length} suggested charts based on your dataset columns.`, 'success');
  }

  runNlDashboardBuilder() {
    const prompt = this.$('nlDashboardInput').value.trim();
    const rows = this.getActiveAnalyticsDataset();
    const res = this.dashboardBuilder.generateFromPrompt(prompt, rows);
    const fb = this.$('nlDashboardFeedback');
    fb.hidden = false;
    fb.textContent = res.message;
    if (res.ok) {
      this.renderCustomDashboard();
      this.notify(res.message, 'success');
    } else {
      this.notify(res.message, 'warning');
    }
  }

  regenerateDashboard() {
    this.dashboardBuilder.widgets = [];
    this.loadSuggestedCharts();
  }

  saveDashboardWidgets() {
    try {
      localStorage.setItem('vantage_saved_dashboard', JSON.stringify(this.dashboardBuilder.widgets));
      this.notify(`Saved ${this.dashboardBuilder.widgets.length} dashboard widget(s) to browser storage.`, 'success');
    } catch {
      this.notify('Could not save dashboard to browser storage.', 'warning');
    }
  }

  loadSavedDashboardWidgets() {
    try {
      const saved = JSON.parse(localStorage.getItem('vantage_saved_dashboard') || '[]');
      if (Array.isArray(saved) && saved.length > 0) {
        this.dashboardBuilder.widgets = saved;
      }
    } catch {
      // Ignore invalid local storage
    }
  }

  renderCustomDashboard() {
    const grid = this.$('customDashboardGrid');
    if (!grid) return;
    this.dashboardBuilder.destroyAll();
    grid.innerHTML = '';

    const widgets = this.dashboardBuilder.widgets;
    if (this.$('customWidgetCount')) {
      this.$('customWidgetCount').textContent = `${widgets.length} visualization${widgets.length === 1 ? '' : 's'}`;
    }

    if (widgets.length === 0) {
      grid.innerHTML = `<div class="empty-state"><i data-lucide="layout-grid"></i><h3>No custom charts added yet</h3><p>Use the Natural Language Dashboard Builder or "Create Charts Manually" above to add visuals.</p></div>`;
      if (window.lucide) lucide.createIcons();
      return;
    }

    const rows = this.getFilteredAnalyticsSlice();
    widgets.forEach(w => {
      this.dashboardBuilder.renderWidgetInto(grid, w, rows, {
        editable: true,
        onRemove: (id) => { this.dashboardBuilder.removeWidget(id); this.renderCustomDashboard(); },
        onMove: (id, d) => { this.dashboardBuilder.moveWidget(id, d); this.renderCustomDashboard(); },
        onResize: (id) => { this.dashboardBuilder.toggleWidth(id); this.renderCustomDashboard(); },
        onEditTitle: (id, t) => { this.dashboardBuilder.renameWidget(id, t); this.renderCustomDashboard(); }
      });
    });
    if (window.lucide) lucide.createIcons();
  }

  openDashboardPreview() {
    const modal = this.$('dashboardPreviewModal');
    const target = this.$('dashboardPreviewContent');
    if (!modal || !target) return;
    target.innerHTML = '';

    const rows = this.getFilteredAnalyticsSlice();
    if (this.dashboardBuilder.widgets.length === 0) {
      target.innerHTML = `<div class="empty-state"><h3>Your custom dashboard is empty</h3><p>Add charts manually or generate a dashboard with Natural Language first — then preview it here before downloading.</p></div>`;
    } else {
      this.dashboardBuilder.widgets.forEach(w => {
        this.dashboardBuilder.renderWidgetInto(target, w, rows, { editable: false });
      });
    }
    modal.classList.add('open');
    if (window.lucide) lucide.createIcons();
  }

  /* ===================================================================
     Page 3: Change History & Data Quality Report
     =================================================================== */

  renderQualityPage() {
    this.renderChangeHistoryTable();
    const prof = CleaningStudio.profileDataset(this.dataEngine.cleanedData);

    if (this.$('dqCompleteness')) this.$('dqCompleteness').textContent = `${prof.healthScore}%`;
    if (this.$('dqMissing')) this.$('dqMissing').textContent = prof.missingCells.toLocaleString();
    if (this.$('dqDuplicates')) this.$('dqDuplicates').textContent = prof.duplicates.toLocaleString();
    if (this.$('dqMixedTypes')) this.$('dqMixedTypes').textContent = prof.inconsistentColumns.length.toLocaleString();

    if (this.$('dqColAuditBody')) {
      this.$('dqColAuditBody').innerHTML = prof.colProfiles.map(p => `
        <tr>
          <td><strong>${this.esc(p.name)}</strong></td>
          <td><span class="badge-cell badge-channel">${p.type}${p.mixed ? ' (Mixed)' : ''}</span></td>
          <td class="${p.missing > 0 ? 'text-warning' : ''}">${p.missing.toLocaleString()}</td>
          <td><span class="status-badge ${p.missing === 0 && !p.mixed ? 'status-badge-success' : 'status-badge-warning'}">${p.completeness}%</span></td>
        </tr>
      `).join('');
    }

    // Missing value distribution chart
    const ctx = this.$('dqMissingChart');
    if (ctx) {
      this.chartManager.destroyChart('dqMissingChart');
      const labels = prof.colProfiles.map(p => p.name);
      const vals = prof.colProfiles.map(p => p.missing);
      const colors = this.chartManager.getThemeColors();
      this.chartManager.charts['dqMissingChart'] = new Chart(ctx, {
        type: 'bar',
        data: { labels, datasets: [{ label: 'Missing Cells', data: vals, backgroundColor: colors.warning, borderRadius: 4 }] },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: colors.text, font: { size: 10 } }, grid: { display: false } },
            y: { beginAtZero: true, ticks: { color: colors.text }, grid: { color: colors.grid } }
          }
        }
      });
    }

    this.renderAnomalyFeed();
    this.renderDescriptiveStats();
  }

  renderChangeHistoryTable() {
    const badge = this.$('sidebarHistoryBadge');
    if (badge) {
      badge.textContent = String(this.changeHistory.length);
      badge.hidden = this.changeHistory.length === 0;
    }

    const body = this.$('changeHistoryBody');
    if (!body) return;
    const filtered = this.historyFilter === 'all'
      ? this.changeHistory
      : this.changeHistory.filter(h => h.category === this.historyFilter);

    if (filtered.length === 0) {
      body.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:1.75rem; color: var(--text-secondary);">No cleaning operations recorded${this.historyFilter === 'all' ? ' yet' : ' for this category'}.</td></tr>`;
      return;
    }

    body.innerHTML = filtered.map(h => `
      <tr>
        <td>${this.esc(h.time)}</td>
        <td><strong>${this.esc(h.operation)}</strong></td>
        <td>${this.esc(h.details)}</td>
        <td>${this.esc(h.cols)}</td>
        <td>${this.esc(h.affected)}</td>
        <td>${this.esc(h.beforeAfter)}</td>
        <td><span class="status-badge status-badge-success">${this.esc(h.status)}</span></td>
      </tr>
    `).join('');
  }

  renderAnomalyFeed() {
    const list = this.$('anomalyFeedList');
    if (!list) return;
    const filtered = this.anomalySeverityFilter === 'all'
      ? this.anomalyResults.anomalies
      : this.anomalyResults.anomalies.filter(a => a.severity === this.anomalySeverityFilter);

    if (filtered.length === 0) {
      list.innerHTML = `<div class="empty-state-compact"><i data-lucide="shield-check"></i><p>${this.anomalyResults.anomalies.length === 0 ? 'Click "Run Anomaly Scan" to detect statistical outliers.' : 'No anomalies match this severity filter.'}</p></div>`;
      if (window.lucide) lucide.createIcons();
      return;
    }

    list.innerHTML = filtered.slice(0, 40).map(a => `
      <div class="anomaly-card ${this.esc(a.severity)}">
        <div class="anomaly-card-header">
          <span class="anomaly-metric"><i data-lucide="alert-triangle"></i> ${this.esc(a.type)}</span>
          <span class="anomaly-date">${this.esc(String(a.date))}</span>
        </div>
        <div class="anomaly-desc">${this.esc(a.description)}</div>
        <div class="anomaly-meta-row">
          <span class="badge-cell badge-channel">${this.esc(String(a.channel))}</span>
          <span>${this.esc(a.metric)}: <strong>${this.esc(String(a.value))}</strong></span>
        </div>
      </div>
    `).join('');
    if (window.lucide) lucide.createIcons();
  }

  renderDescriptiveStats() {
    const body = this.$('descriptiveStatsBody');
    if (!body) return;
    const data = this.dataEngine.cleanedData;
    if (!data.length) {
      body.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:1.5rem;">No dataset loaded.</td></tr>`;
      return;
    }
    const cols = Object.keys(data[0]);
    const rowsHtml = [];
    cols.forEach(col => {
      if (CleaningStudio.detectColumnType(data, col).type !== 'Number') return;
      const s = CleaningStudio.getNumericStats(data, col);
      rowsHtml.push(`<tr>
        <td><strong>${this.esc(col)}</strong></td>
        <td>${s.count.toLocaleString()}</td>
        <td>${s.min.toLocaleString(undefined, { maximumFractionDigits: 2 })}</td>
        <td>${s.mean.toLocaleString(undefined, { maximumFractionDigits: 2 })}</td>
        <td>${s.median.toLocaleString(undefined, { maximumFractionDigits: 2 })}</td>
        <td>${s.max.toLocaleString(undefined, { maximumFractionDigits: 2 })}</td>
        <td>${s.stdDev.toLocaleString(undefined, { maximumFractionDigits: 2 })}</td>
      </tr>`);
    });
    body.innerHTML = rowsHtml.join('') || `<tr><td colspan="7" style="text-align:center; padding:1.5rem;">No numeric columns found.</td></tr>`;
  }

  /* ===================================================================
     Page 4: Export Center (Preview Before Download!)
     =================================================================== */

  getExportDatasetInfo() {
    const choice = this.$('exportDatasetSelect')?.value || 'cleaned';
    if (choice === 'original') return { rows: this.originalData, prefix: 'original_dataset' };
    if (choice === 'dashboard') return { rows: this.dashboardNewData, prefix: 'dashboard_dataset' };
    return { rows: this.dataEngine.cleanedData, prefix: 'cleaned_dataset' };
  }

  renderExportPreview() {
    const stamp = new Date().toISOString().split('T')[0];
    const info = this.getExportDatasetInfo();
    const expCols = info.rows.length ? Object.keys(info.rows[0]).length : 0;
    if (this.$('exportDatasetMeta')) this.$('exportDatasetMeta').textContent = `${info.rows.length.toLocaleString()} rows • ${expCols} cols`;
    if (this.$('exportFilenamePreview')) this.$('exportFilenamePreview').textContent = info.rows.length ? `${info.prefix}_${stamp}.csv` : 'no_dataset_loaded.csv';
    this.renderSimpleTable('exportPreviewHeadRow', 'exportPreviewBody', info.rows.slice(0, 12));
  }

  exportSelectedDataset(format) {
    const { rows, prefix } = this.getExportDatasetInfo();
    if (!rows || rows.length === 0) {
      this.notify('The selected dataset has no rows to export.', 'warning');
      return;
    }
    const stamp = new Date().toISOString().split('T')[0];
    const filename = `${prefix}_${stamp}.${format}`;

    if (format === 'csv') {
      this.triggerDownload(new Blob([Papa.unparse(rows)], { type: 'text/csv;charset=utf-8;' }), filename);
    } else if (format === 'json') {
      this.triggerDownload(new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json;charset=utf-8;' }), filename);
    } else if (format === 'xlsx') {
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Dataset');
      XLSX.writeFile(wb, filename);
    }
    this.notify(`Download started: ${filename} (${rows.length.toLocaleString()} rows).`, 'success');
  }

  exportDashboardPngUI(scopeSelector) {
    const kpiSummary = `CTR ${this.$('biCtrVal')?.textContent || '-'}  •  CR ${this.$('biCrVal')?.textContent || '-'}  •  CPI ${this.$('biCpiVal')?.textContent || '-'}  •  Installs ${this.$('biInstallsVal')?.textContent || '-'}`;
    const ok = this.dashboardBuilder.exportDashboardPng(`Vantage Analytics – ${this.getActiveAnalyticsName()}`, kpiSummary, scopeSelector);
    this.notify(ok ? 'Dashboard exported as PNG image.' : 'Open Power BI Analytics or Preview Dashboard with at least one chart first.', ok ? 'success' : 'warning');
  }

  buildReportHtml() {
    const type = this.$('reportTypeSelect')?.value || 'cleaning';
    const before = this.beforeProfile || CleaningStudio.profileDataset(this.originalData);
    const after = CleaningStudio.profileDataset(this.dataEngine.cleanedData);
    const kpis = this.dataEngine.getKPIAggregates(this.dataEngine.cleanedData);

    const header = `<h3>Vantage Analytics — ${type.toUpperCase()} REPORT</h3><p>Dataset: <strong>${this.esc(this.originalFileName || 'No dataset uploaded')}</strong> &bull; Generated: ${new Date().toLocaleString()}</p>`;

    if (type === 'cleaning') {
      return `${header}<h4>Before vs. After Summary</h4><table><tr><th>Metric</th><th>Before</th><th>After</th></tr>
        <tr><td>Total Rows</td><td>${before.rowCount.toLocaleString()}</td><td>${after.rowCount.toLocaleString()}</td></tr>
        <tr><td>Total Columns</td><td>${before.colCount}</td><td>${after.colCount}</td></tr>
        <tr><td>Missing Cells</td><td>${before.missingCells.toLocaleString()}</td><td>${after.missingCells.toLocaleString()}</td></tr>
        <tr><td>Duplicate Rows</td><td>${before.duplicates.toLocaleString()}</td><td>${after.duplicates.toLocaleString()}</td></tr>
        <tr><td>Data Health Score</td><td>${before.healthScore}%</td><td>${after.healthScore}%</td></tr></table>
        <h4>Operations Applied (${this.changeHistory.length})</h4>${this.changeHistory.length ? `<table><tr><th>Time</th><th>Operation</th><th>Details</th></tr>${this.changeHistory.map(h => `<tr><td>${this.esc(h.time)}</td><td>${this.esc(h.operation)}</td><td>${this.esc(h.details)}</td></tr>`).join('')}</table>` : '<p>No cleaning actions executed yet.</p>'}`;
    }

    if (type === 'quality') {
      return `${header}<h4>Column Quality Audit</h4><table><tr><th>Column</th><th>Type</th><th>Missing</th><th>Completeness</th></tr>${after.colProfiles.map(p => `<tr><td>${this.esc(p.name)}</td><td>${p.type}</td><td>${p.missing.toLocaleString()}</td><td>${p.completeness}%</td></tr>`).join('')}</table>
        <h4>Anomalies Flagged</h4><p>${this.anomalyResults.anomalies.length.toLocaleString()} statistical anomalies detected.</p>`;
    }

    return `${header}<h4>KPI Analysis Summary</h4><table><tr><th>Metric</th><th>Value</th></tr>
      <tr><td>Click-Through Rate (CTR)</td><td>${kpis.avgCTR}%</td></tr>
      <tr><td>Conversion Rate (CR)</td><td>${kpis.avgCR}%</td></tr>
      <tr><td>Cost Per Install (CPI)</td><td>$${kpis.avgCPI.toFixed(2)}</td></tr>
      <tr><td>Total Installs</td><td>${Math.round(kpis.totalInstalls).toLocaleString()}</td></tr>
      <tr><td>Total Spend</td><td>$${Math.round(kpis.totalSpend).toLocaleString()}</td></tr></table>
      <h4>Custom Dashboard Widgets</h4><p>${this.dashboardBuilder.widgets.length} custom chart(s) configured.</p>`;
  }

  renderReportPreview() {
    const box = this.$('reportPreviewBox');
    if (box) box.innerHTML = this.buildReportHtml();
  }

  downloadReportHtml() {
    const type = this.$('reportTypeSelect')?.value || 'cleaning';
    const doc = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Vantage Report</title><style>body{font-family:Inter,Arial,sans-serif;padding:32px;color:#0F172A;}table{width:100%;border-collapse:collapse;margin:12px 0;}th,td{border:1px solid #CBD5E1;padding:8px 10px;text-align:left;}th{background:#F1F5F9;}</style></head><body>${this.buildReportHtml()}</body></html>`;
    const filename = `vantage_${type}_report_${new Date().toISOString().split('T')[0]}.html`;
    this.triggerDownload(new Blob([doc], { type: 'text/html;charset=utf-8;' }), filename);
    this.notify(`Report downloaded: ${filename}.`, 'success');
  }

  /* ===================================================================
     Shared Utilities
     =================================================================== */

  refreshAllViews() {
    this.populateCleaningSelectors();
    this.populateManualChartColumns();
    this.renderOverviewAndPreview();
    this.renderCleaningResults();
    this.renderChangeHistoryTable();
    this.renderExportPreview();
    this.renderReportPreview();
    this.updateWorkflowBar();
    this.updateUndoButtons();

    if (this.currentPageId === 'analytics') {
      this.renderPowerBIDashboard();
      this.renderCustomDashboard();
    } else if (this.currentPageId === 'quality') {
      this.renderQualityPage();
    }
    if (window.lucide) lucide.createIcons();
  }

  renderSimpleTable(headId, bodyId, rows) {
    const head = this.$(headId);
    const body = this.$(bodyId);
    if (!head || !body) return;
    if (!rows || rows.length === 0) {
      head.innerHTML = '';
      body.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:1.5rem;color:var(--text-secondary);">No records to display.</td></tr>`;
      return;
    }
    const cols = Object.keys(rows[0]);
    head.innerHTML = cols.map(c => `<th>${this.esc(c)}</th>`).join('');
    body.innerHTML = rows.map(r => `<tr>${cols.map(c => {
      const v = r[c];
      if (CleaningStudio.isBlank(v)) return `<td><span class="badge-blank">Blank</span></td>`;
      return `<td>${typeof v === 'number' ? v.toLocaleString() : this.esc(String(v))}</td>`;
    }).join('')}</tr>`).join('');
  }

  triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  showLoading(text) {
    if (this.$('loadingText')) this.$('loadingText').textContent = text;
    this.$('loadingOverlay')?.classList.add('open');
  }

  hideLoading() {
    this.$('loadingOverlay')?.classList.remove('open');
  }

  restoreThemeIcon() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    this.$('themeToggleIcon')?.setAttribute('data-lucide', isDark ? 'sun' : 'moon');
  }

  toggleTheme() {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    this.restoreThemeIcon();
    this.renderCleaningResults();
    if (this.currentPageId === 'analytics') {
      this.renderPowerBIDashboard();
      this.renderCustomDashboard();
    } else if (this.currentPageId === 'quality') {
      this.renderQualityPage();
    }
    if (window.lucide) lucide.createIcons();
  }

  notify(msg, type = 'success') {
    console.log('[Vantage]', msg);
    const wrap = this.$('toastContainer');
    if (!wrap) return;
    const icon = type === 'error' ? 'alert-circle' : type === 'warning' ? 'alert-triangle' : type === 'info' ? 'info' : 'check-circle-2';
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.innerHTML = `<i data-lucide="${icon}"></i><span>${this.esc(msg)}</span>`;
    wrap.appendChild(el);
    if (window.lucide) lucide.createIcons();
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(() => el.remove(), 250);
    }, 3400);
  }

  esc(s) {
    return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.app = new App();
});
