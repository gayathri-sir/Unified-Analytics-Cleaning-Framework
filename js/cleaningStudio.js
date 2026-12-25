/**
 * Cleaning Studio Engine
 * Provides advanced client-side data profiling, missing value imputation (mean/median/mode/custom),
 * column-scoped duplicate detection, text/type/date formatting, safe calculated columns,
 * value replacement, row filtering, outlier treatment, and natural language cleaning prompt parsing.
 */

class CleaningStudio {
  static COMPUTED_KPI_COLS = new Set(['CTR (%)', 'Conversion_Rate (%)', 'CPI ($)', 'CPC ($)']);

  static isBlank(val) {
    return val === null || val === undefined || (typeof val === 'string' && val.trim() === '');
  }

  static estimateMemoryBytes(rows) {
    if (!rows || rows.length === 0) return 0;
    const sampleSize = Math.min(rows.length, 200);
    let sampleBytes = 0;
    for (let i = 0; i < sampleSize; i++) {
      sampleBytes += JSON.stringify(rows[i]).length * 2;
    }
    return Math.round((sampleBytes / sampleSize) * rows.length);
  }

  static formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    let val = bytes;
    let idx = 0;
    while (val >= 1024 && idx < units.length - 1) {
      val /= 1024;
      idx++;
    }
    return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
  }

  static detectColumnType(rows, col) {
    let numCount = 0;
    let dateCount = 0;
    let boolCount = 0;
    let strCount = 0;
    let nonEmpty = 0;

    for (let i = 0; i < rows.length; i++) {
      const v = rows[i][col];
      if (this.isBlank(v)) continue;
      nonEmpty++;
      if (typeof v === 'boolean') {
        boolCount++;
      } else if (typeof v === 'number' && !isNaN(v)) {
        numCount++;
      } else {
        const s = String(v).trim();
        if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(s) || /^\d{1,2}[-/]\d{1,2}[-/]\d{4}$/.test(s)) {
          dateCount++;
        } else if (!isNaN(Number(s)) && s !== '') {
          numCount++;
        } else if (/^(true|false)$/i.test(s)) {
          boolCount++;
        } else {
          strCount++;
        }
      }
    }

    if (nonEmpty === 0) return { type: 'Empty', mixed: false, counts: { numCount, dateCount, boolCount, strCount } };
    const ratio = (c) => c / nonEmpty;
    const dominant =
      ratio(numCount) >= 0.8 ? 'Number' :
      ratio(dateCount) >= 0.8 ? 'Date' :
      ratio(boolCount) >= 0.8 ? 'Boolean' :
      ratio(strCount) >= 0.8 ? 'Text' : 'Mixed';

    const presentTypes = [numCount, dateCount, boolCount, strCount].filter(c => c > 0).length;
    return {
      type: dominant,
      mixed: presentTypes > 1,
      counts: { numCount, dateCount, boolCount, strCount }
    };
  }

  static profileDataset(rows) {
    if (!rows || rows.length === 0) {
      return {
        rowCount: 0,
        colCount: 0,
        columns: [],
        missingCells: 0,
        incompleteRows: 0,
        duplicates: 0,
        healthScore: 0,
        memoryBytes: 0,
        colProfiles: [],
        inconsistentColumns: []
      };
    }

    const columns = Object.keys(rows[0]);
    const coreCols = columns.filter(c => !this.COMPUTED_KPI_COLS.has(c));
    const seen = new Set();
    let duplicates = 0;
    let missingCells = 0;
    let incompleteRows = 0;

    const missingByCol = {};
    columns.forEach(c => { missingByCol[c] = 0; });

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      let hasMissing = false;
      const coreObj = {};

      for (let j = 0; j < columns.length; j++) {
        const c = columns[j];
        const v = row[c];
        if (!this.COMPUTED_KPI_COLS.has(c)) {
          coreObj[c] = v;
        }
        if (this.isBlank(v)) {
          missingByCol[c]++;
          if (!this.COMPUTED_KPI_COLS.has(c)) {
            missingCells++;
            hasMissing = true;
          }
        }
      }
      if (hasMissing) incompleteRows++;

      const key = JSON.stringify(coreObj);
      if (seen.has(key)) duplicates++;
      else seen.add(key);
    }

    const colProfiles = columns.map(col => {
      const typeInfo = this.detectColumnType(rows, col);
      const missing = missingByCol[col];
      const valid = rows.length - missing;
      const completeness = Math.round((valid / rows.length) * 100);
      return {
        name: col,
        type: typeInfo.type,
        mixed: typeInfo.mixed,
        missing,
        valid,
        completeness,
        isComputed: this.COMPUTED_KPI_COLS.has(col)
      };
    });

    const inconsistentColumns = colProfiles.filter(p => p.mixed && !p.isComputed);
    const healthScore = Math.max(0, Math.round(((rows.length - incompleteRows) / rows.length) * 100));

    return {
      rowCount: rows.length,
      colCount: columns.length,
      columns,
      coreCols,
      missingCells,
      incompleteRows,
      duplicates,
      healthScore,
      memoryBytes: this.estimateMemoryBytes(rows),
      colProfiles,
      inconsistentColumns
    };
  }

  /* -------------------------------------------------------------------
     1. Missing Value Handling
     ------------------------------------------------------------------- */

  static getColumnMode(rows, col) {
    const freq = new Map();
    let bestVal = null;
    let bestCount = 0;
    for (let i = 0; i < rows.length; i++) {
      const v = rows[i][col];
      if (this.isBlank(v)) continue;
      const key = String(v);
      const next = (freq.get(key) || 0) + 1;
      freq.set(key, next);
      if (next > bestCount) {
        bestCount = next;
        bestVal = v;
      }
    }
    return bestVal;
  }

  static getNumericStats(rows, col) {
    const vals = [];
    for (let i = 0; i < rows.length; i++) {
      const v = rows[i][col];
      if (this.isBlank(v)) continue;
      const n = parseFloat(v);
      if (!isNaN(n)) vals.push(n);
    }
    if (vals.length === 0) return { count: 0, mean: 0, median: 0, min: 0, max: 0, stdDev: 0, q1: 0, q3: 0, iqr: 0 };
    const sorted = vals.slice().sort((a, b) => a - b);
    const sum = vals.reduce((a, b) => a + b, 0);
    const mean = sum / vals.length;
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
    const variance = vals.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / vals.length;
    const stdDev = Math.sqrt(variance);
    const q1 = sorted[Math.floor(sorted.length * 0.25)];
    const q3 = sorted[Math.floor(sorted.length * 0.75)];
    return { count: vals.length, mean, median, min: sorted[0], max: sorted[sorted.length - 1], stdDev, q1, q3, iqr: q3 - q1 };
  }

  static fillMissing(rows, { strategy = 'mean', column = 'ALL', customValue = '' }) {
    if (!rows || rows.length === 0) return { affectedCells: 0, affectedCols: [] };
    const cols = column === 'ALL' ? Object.keys(rows[0]).filter(c => !this.COMPUTED_KPI_COLS.has(c)) : [column];
    let affectedCells = 0;
    const affectedCols = [];

    cols.forEach(col => {
      let colFilled = 0;
      const typeInfo = this.detectColumnType(rows, col);
      let fillVal = null;

      if (strategy === 'custom') {
        const parsed = parseFloat(customValue);
        fillVal = typeInfo.type === 'Number' && !isNaN(parsed) && customValue.trim() !== '' ? parsed : customValue;
      } else if (strategy === 'mode') {
        fillVal = this.getColumnMode(rows, col);
      } else if (strategy === 'mean' && typeInfo.type === 'Number') {
        const stats = this.getNumericStats(rows, col);
        fillVal = stats.count > 0 ? Math.round(stats.mean * 100) / 100 : 0;
      } else if (strategy === 'median' && typeInfo.type === 'Number') {
        const stats = this.getNumericStats(rows, col);
        fillVal = stats.count > 0 ? Math.round(stats.median * 100) / 100 : 0;
      } else if (strategy === 'zero') {
        fillVal = typeInfo.type === 'Number' ? 0 : 'N/A';
      }

      if (fillVal === null || fillVal === undefined) return;

      for (let i = 0; i < rows.length; i++) {
        if (this.isBlank(rows[i][col])) {
          rows[i][col] = fillVal;
          colFilled++;
          affectedCells++;
        }
      }
      if (colFilled > 0) affectedCols.push(col);
    });

    return { affectedCells, affectedCols };
  }

  static removeMissingRows(rows, column = 'ALL') {
    if (!rows || rows.length === 0) return { rows: [], removed: 0 };
    const cols = column === 'ALL' ? Object.keys(rows[0]).filter(c => !this.COMPUTED_KPI_COLS.has(c)) : [column];
    const filtered = rows.filter(row => cols.every(c => !this.isBlank(row[c])));
    return { rows: filtered, removed: rows.length - filtered.length };
  }

  /* -------------------------------------------------------------------
     2. Duplicate Handling (Full or Selected Columns)
     ------------------------------------------------------------------- */

  static findDuplicates(rows, selectedCols = []) {
    if (!rows || rows.length === 0) return { duplicateIndices: new Set(), count: 0 };
    const cols = selectedCols.length > 0
      ? selectedCols
      : Object.keys(rows[0]).filter(c => !this.COMPUTED_KPI_COLS.has(c));

    const seen = new Set();
    const duplicateIndices = new Set();

    rows.forEach((row, idx) => {
      const key = JSON.stringify(cols.map(c => row[c]));
      if (seen.has(key)) duplicateIndices.add(idx);
      else seen.add(key);
    });

    return { duplicateIndices, count: duplicateIndices.size, checkedCols: cols };
  }

  static removeDuplicatesByCols(rows, selectedCols = []) {
    const { duplicateIndices, count, checkedCols } = this.findDuplicates(rows, selectedCols);
    if (count === 0) return { rows, removed: 0, checkedCols };
    const unique = rows.filter((_, idx) => !duplicateIndices.has(idx));
    return { rows: unique, removed: count, checkedCols };
  }

  /* -------------------------------------------------------------------
     3. Data Formatting
     ------------------------------------------------------------------- */

  static trimWhitespace(rows, column = 'ALL') {
    if (!rows || rows.length === 0) return { affectedCells: 0, affectedCols: [] };
    const cols = column === 'ALL' ? Object.keys(rows[0]) : [column];
    let affectedCells = 0;
    const affectedCols = new Set();

    rows.forEach(row => {
      cols.forEach(col => {
        if (typeof row[col] === 'string') {
          const cleaned = row[col].trim().replace(/\s{2,}/g, ' ');
          if (cleaned !== row[col]) {
            row[col] = cleaned;
            affectedCells++;
            affectedCols.add(col);
          }
        }
      });
    });

    return { affectedCells, affectedCols: Array.from(affectedCols) };
  }

  static standardizeText(rows, column, caseMode = 'title') {
    if (!rows || rows.length === 0 || !column) return { affectedCells: 0 };
    let affectedCells = 0;
    const toTitle = (s) => s.toLowerCase().replace(/\b\w/g, ch => ch.toUpperCase());

    rows.forEach(row => {
      if (typeof row[column] === 'string' && row[column].trim() !== '') {
        let next = row[column].trim();
        if (caseMode === 'title') next = toTitle(next);
        else if (caseMode === 'upper') next = next.toUpperCase();
        else if (caseMode === 'lower') next = next.toLowerCase();
        if (next !== row[column]) {
          row[column] = next;
          affectedCells++;
        }
      }
    });
    return { affectedCells };
  }

  static convertColumnType(rows, column, targetType) {
    if (!rows || rows.length === 0 || !column) return { affectedCells: 0, failedCells: 0 };
    let affectedCells = 0;
    let failedCells = 0;

    rows.forEach(row => {
      const val = row[column];
      if (this.isBlank(val)) return;

      if (targetType === 'number') {
        const cleaned = typeof val === 'string' ? val.replace(/[$,%\s,]/g, '') : val;
        const n = Number(cleaned);
        if (!isNaN(n)) {
          if (row[column] !== n) affectedCells++;
          row[column] = n;
        } else {
          failedCells++;
        }
      } else if (targetType === 'string') {
        const s = String(val);
        if (row[column] !== s) affectedCells++;
        row[column] = s;
      } else if (targetType === 'date') {
        const d = new Date(val);
        if (!isNaN(d.getTime())) {
          const iso = d.toISOString().split('T')[0];
          if (row[column] !== iso) affectedCells++;
          row[column] = iso;
        } else {
          failedCells++;
        }
      }
    });

    return { affectedCells, failedCells };
  }

  static normalizeDates(rows, column) {
    return this.convertColumnType(rows, column, 'date');
  }

  static renameColumn(rows, oldName, newName) {
    const cleanNew = (newName || '').trim();
    if (!rows || rows.length === 0 || !oldName || !cleanNew || oldName === cleanNew) {
      return { success: false, reason: 'Please choose an existing column and provide a different new name.' };
    }
    if (Object.prototype.hasOwnProperty.call(rows[0], cleanNew)) {
      return { success: false, reason: `Column "${cleanNew}" already exists.` };
    }
    rows.forEach(row => {
      row[cleanNew] = row[oldName];
      delete row[oldName];
    });
    return { success: true, oldName, newName: cleanNew };
  }

  /* -------------------------------------------------------------------
     4. Data Transformation (Safe Formula, Replace, Filter)
     ------------------------------------------------------------------- */

  static evaluateSimpleExpression(expr, colAVal, colBVal) {
    const a = parseFloat(colAVal);
    const b = parseFloat(colBVal);
    if (isNaN(a) || isNaN(b)) return 0;
    switch (expr) {
      case 'add': return parseFloat((a + b).toFixed(4));
      case 'sub': return parseFloat((a - b).toFixed(4));
      case 'mul': return parseFloat((a * b).toFixed(4));
      case 'div': return b !== 0 ? parseFloat((a / b).toFixed(4)) : 0;
      case 'pct': return b !== 0 ? parseFloat(((a / b) * 100).toFixed(2)) : 0;
      default: return 0;
    }
  }

  static createCalculatedColumn(rows, { newName, colA, operator, colB }) {
    const name = (newName || '').trim();
    if (!rows || rows.length === 0 || !name || !colA || !colB) {
      return { success: false, reason: 'Specify a column name, two columns, and an operation.' };
    }
    rows.forEach(row => {
      row[name] = this.evaluateSimpleExpression(operator, row[colA], row[colB]);
    });
    return { success: true, name, affectedRows: rows.length };
  }

  static replaceValues(rows, { column, findValue, replaceWith }) {
    if (!rows || rows.length === 0 || !column) return { affectedCells: 0 };
    const needle = String(findValue);
    let affectedCells = 0;

    rows.forEach(row => {
      const current = row[column];
      if (current !== null && current !== undefined && String(current).toLowerCase() === needle.toLowerCase()) {
        const typeInfo = this.detectColumnType(rows, column);
        const asNum = parseFloat(replaceWith);
        row[column] = typeInfo.type === 'Number' && !isNaN(asNum) && String(replaceWith).trim() !== ''
          ? asNum
          : replaceWith;
        affectedCells++;
      }
    });
    return { affectedCells };
  }

  static filterRows(rows, { column, operator, value }) {
    if (!rows || rows.length === 0 || !column) return { rows, removed: 0 };
    const before = rows.length;
    const filtered = rows.filter(row => {
      const cell = row[column];
      const cellStr = cell === null || cell === undefined ? '' : String(cell).toLowerCase();
      const valStr = String(value ?? '').toLowerCase();
      const cellNum = parseFloat(cell);
      const valNum = parseFloat(value);

      switch (operator) {
        case 'equals': return cellStr === valStr;
        case 'not_equals': return cellStr !== valStr;
        case 'contains': return cellStr.includes(valStr);
        case 'gt': return !isNaN(cellNum) && !isNaN(valNum) && cellNum > valNum;
        case 'gte': return !isNaN(cellNum) && !isNaN(valNum) && cellNum >= valNum;
        case 'lt': return !isNaN(cellNum) && !isNaN(valNum) && cellNum < valNum;
        case 'lte': return !isNaN(cellNum) && !isNaN(valNum) && cellNum <= valNum;
        default: return true;
      }
    });
    return { rows: filtered, removed: before - filtered.length };
  }

  /* -------------------------------------------------------------------
     5. Outlier Handling (IQR & Z-Score)
     ------------------------------------------------------------------- */

  static detectOutliersForColumn(rows, col, method = 'iqr') {
    const stats = this.getNumericStats(rows, col);
    if (stats.count === 0) return { indices: [], count: 0, lower: 0, upper: 0, stats };

    const lower = method === 'zscore' ? stats.mean - 2.5 * stats.stdDev : stats.q1 - 1.5 * stats.iqr;
    const upper = method === 'zscore' ? stats.mean + 2.5 * stats.stdDev : stats.q3 + 1.5 * stats.iqr;

    const indices = [];
    for (let i = 0; i < rows.length; i++) {
      const n = parseFloat(rows[i][col]);
      if (!isNaN(n) && (n < lower || n > upper)) {
        indices.push({ index: i, value: n });
      }
    }
    return { indices, count: indices.length, lower, upper, stats };
  }

  static treatOutliers(rows, col, action = 'cap', method = 'iqr') {
    const detection = this.detectOutliersForColumn(rows, col, method);
    if (detection.count === 0) return { rows, affected: 0, lower: detection.lower, upper: detection.upper };

    if (action === 'remove') {
      const badSet = new Set(detection.indices.map(x => x.index));
      const kept = rows.filter((_, i) => !badSet.has(i));
      return { rows: kept, affected: badSet.size, lower: detection.lower, upper: detection.upper };
    }

    if (action === 'cap') {
      let affected = 0;
      detection.indices.forEach(({ index, value }) => {
        if (value < detection.lower) rows[index][col] = Math.round(detection.lower * 100) / 100;
        else if (value > detection.upper) rows[index][col] = Math.round(detection.upper * 100) / 100;
        affected++;
      });
      return { rows, affected, lower: detection.lower, upper: detection.upper };
    }

    return { rows, affected: 0, lower: detection.lower, upper: detection.upper };
  }

  /* -------------------------------------------------------------------
     Natural Language Cleaning Prompt Parser (Column-Aware!)
     ------------------------------------------------------------------- */

  static findMatchingColumns(text, columns) {
    const lower = text.toLowerCase();
    return columns.filter(col => {
      const colLower = col.toLowerCase().replace(/[()_$%]/g, ' ').trim();
      const parts = colLower.split(/\s+|_/).filter(p => p.length >= 3);
      return lower.includes(col.toLowerCase()) || parts.some(p => new RegExp(`\\b${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lower));
    });
  }

  static parseNaturalLanguagePrompt(promptText, rows) {
    const raw = (promptText || '').trim();
    if (!raw || !rows || rows.length === 0) {
      return { understood: false, message: 'Please enter a cleaning instruction after uploading a dataset.', plan: [] };
    }

    const text = raw.toLowerCase();
    const columns = Object.keys(rows[0]).filter(c => !this.COMPUTED_KPI_COLS.has(c));
    const matchedCols = this.findMatchingColumns(text, columns);
    const plan = [];

    // 1. Duplicate removal
    if (/duplicate|dedup|repeated|double row/.test(text)) {
      const dupCheck = this.findDuplicates(rows, matchedCols.length && /by |on |column/.test(text) ? matchedCols : []);
      plan.push({
        type: 'REMOVE_DUPLICATES',
        label: 'Remove duplicate rows',
        description: `Drop ${dupCheck.count.toLocaleString()} exact duplicate row(s).`,
        affectedEstimate: dupCheck.count,
        destructive: dupCheck.count > 0,
        columns: dupCheck.checkedCols
      });
    }

    // 2. Missing / blank handling
    if (/missing|blank|null|empty|nan/.test(text)) {
      const targetCol = matchedCols.length === 1 ? matchedCols[0] : 'ALL';
      if (/remove|drop|delete/.test(text) && !/fill|replace|impute/.test(text)) {
        const res = this.removeMissingRows(rows, targetCol);
        plan.push({
          type: 'REMOVE_MISSING_ROWS',
          label: `Remove rows with missing values (${targetCol === 'ALL' ? 'all columns' : targetCol})`,
          description: `Delete ${res.removed.toLocaleString()} row(s) containing blank or null values.`,
          affectedEstimate: res.removed,
          destructive: res.removed > 0,
          column: targetCol
        });
      } else {
        const strategy =
          /median/.test(text) ? 'median' :
          /mode|frequent|common/.test(text) ? 'mode' :
          /zero|\b0\b/.test(text) ? 'zero' : 'mean';
        plan.push({
          type: 'FILL_MISSING',
          label: `Fill missing values using ${strategy} (${targetCol === 'ALL' ? 'all columns' : targetCol})`,
          description: `Impute blank cells using the ${strategy} value without deleting rows.`,
          affectedEstimate: this.profileDataset(rows).missingCells,
          destructive: false,
          strategy,
          column: targetCol
        });
      }
    }

    // 3. Trim / unnecessary spaces
    if (/space|whitespace|trim/.test(text)) {
      const targetCol = matchedCols.length === 1 ? matchedCols[0] : 'ALL';
      plan.push({
        type: 'TRIM_SPACES',
        label: `Trim extra spaces (${targetCol === 'ALL' ? 'all text columns' : targetCol})`,
        description: 'Remove leading, trailing, and repeated internal spaces.',
        affectedEstimate: null,
        destructive: false,
        column: targetCol
      });
    }

    // 4. Standardize text case
    if (/standardiz|capitaliz|title case|uppercase|upper case|lowercase|lower case/.test(text)) {
      const caseMode =
        /upper/.test(text) ? 'upper' :
        /lower/.test(text) ? 'lower' : 'title';
      const targetCols = matchedCols.length > 0
        ? matchedCols
        : columns.filter(c => this.detectColumnType(rows, c).type === 'Text');
      targetCols.forEach(col => {
        plan.push({
          type: 'STANDARDIZE_TEXT',
          label: `Standardize text in "${col}" (${caseMode} case)`,
          description: `Convert text values in ${col} to consistent ${caseMode} case.`,
          affectedEstimate: null,
          destructive: false,
          column: col,
          caseMode
        });
      });
    }

    // 5. Normalize date format
    if (/date format|normalize date|fix date|standardize date/.test(text)) {
      const dateCols = matchedCols.length > 0
        ? matchedCols
        : columns.filter(c => /date|time|day/i.test(c) || this.detectColumnType(rows, c).type === 'Date');
      if (dateCols.length > 0) {
        dateCols.forEach(col => {
          plan.push({
            type: 'NORMALIZE_DATES',
            label: `Normalize date format in "${col}" (YYYY-MM-DD)`,
            description: `Convert recognizable date strings in ${col} to ISO YYYY-MM-DD format.`,
            affectedEstimate: null,
            destructive: false,
            column: col
          });
        });
      }
    }

    // 6. Outliers / anomalies
    if (/outlier|anomal|spike|extreme/.test(text)) {
      const targetCols = matchedCols.filter(c => this.detectColumnType(rows, c).type === 'Number');
      if (/cap|winsor/.test(text) && targetCols.length > 0) {
        targetCols.forEach(col => {
          const det = this.detectOutliersForColumn(rows, col, 'iqr');
          plan.push({
            type: 'CAP_OUTLIERS',
            label: `Cap extreme outliers in "${col}" (IQR bounds)`,
            description: `Cap ${det.count.toLocaleString()} value(s) outside [${det.lower.toFixed(2)}, ${det.upper.toFixed(2)}].`,
            affectedEstimate: det.count,
            destructive: false,
            column: col
          });
        });
      } else if (/remove|drop|delete/.test(text) && targetCols.length > 0) {
        targetCols.forEach(col => {
          const det = this.detectOutliersForColumn(rows, col, 'iqr');
          plan.push({
            type: 'REMOVE_OUTLIERS',
            label: `Remove outlier rows in "${col}" (IQR)`,
            description: `Delete ${det.count.toLocaleString()} row(s) with extreme values in ${col}.`,
            affectedEstimate: det.count,
            destructive: det.count > 0,
            column: col
          });
        });
      } else {
        plan.push({
          type: 'DETECT_ANOMALIES',
          label: 'Detect & highlight statistical anomalies',
          description: 'Run Z-Score and IQR anomaly detection across spend, CTR, CPI, and conversions.',
          affectedEstimate: null,
          destructive: false
        });
      }
    }

    // 7. Generic "clean data" catch-all
    if (plan.length === 0 && /\bclean\b/.test(text)) {
      const prof = this.profileDataset(rows);
      plan.push(
        {
          type: 'REMOVE_DUPLICATES',
          label: 'Remove duplicate rows',
          description: `Drop ${prof.duplicates.toLocaleString()} exact duplicate row(s).`,
          affectedEstimate: prof.duplicates,
          destructive: prof.duplicates > 0,
          columns: []
        },
        {
          type: 'FILL_MISSING',
          label: 'Fill missing values using mean',
          description: `Impute ${prof.missingCells.toLocaleString()} missing cell(s) using column mean/mode.`,
          affectedEstimate: prof.missingCells,
          destructive: false,
          strategy: 'mean',
          column: 'ALL'
        },
        {
          type: 'TRIM_SPACES',
          label: 'Trim unnecessary spaces',
          description: 'Clean leading, trailing, and repeated spaces in text columns.',
          affectedEstimate: null,
          destructive: false,
          column: 'ALL'
        }
      );
    }

    if (plan.length === 0) {
      return {
        understood: false,
        message: `I couldn't map "${raw}" to a supported cleaning action for columns (${columns.join(', ')}). Try mentioning actions like "remove duplicates", "fill missing values with median", "trim spaces", "standardize names", "normalize dates", or "highlight anomalies".`,
        plan: []
      };
    }

    return {
      understood: true,
      hasDestructive: plan.some(step => step.destructive),
      plan
    };
  }
}

window.CleaningStudio = CleaningStudio;
