/**
 * Chart Manager for Dashboard Visualizations
 * Powered by Chart.js for responsive trends, dual-axis graphs, and channel breakdowns.
 * Styled to match the Vantage Analytics Enterprise SaaS palette.
 */

class ChartManager {
  constructor() {
    this.activeChart = null;
    this.charts = {};
    this.currentType = 'installs_trend';
  }

  getThemeColors() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    return {
      text: isDark ? '#94A3B8' : '#64748B',
      title: isDark ? '#CBD5E1' : '#334155',
      grid: isDark ? 'rgba(148, 163, 184, 0.12)' : '#E2E8F0',
      tooltipBg: isDark ? '#0F172A' : '#172554',
      cardBorder: isDark ? '#111A2E' : '#FFFFFF',
      navy: '#172554',
      blue: '#2563EB',
      blueFill: isDark ? 'rgba(37, 99, 235, 0.18)' : 'rgba(37, 99, 235, 0.08)',
      teal: '#14B8A6',
      tealFill: isDark ? 'rgba(20, 184, 166, 0.18)' : 'rgba(20, 184, 166, 0.1)',
      success: '#16A34A',
      warning: '#F59E0B',
      error: '#DC2626'
    };
  }

  aggregateByDate(dataset, schema) {
    const { dateCol, installsCol, conversionsCol, costCol } = schema;
    const dateMap = new Map();

    dataset.forEach(row => {
      const d = row[dateCol] || 'N/A';
      if (!dateMap.has(d)) {
        dateMap.set(d, { installs: 0, conv: 0, cost: 0, count: 0 });
      }
      const item = dateMap.get(d);
      item.installs += parseFloat(row[installsCol]) || 0;
      item.conv += parseFloat(row[conversionsCol]) || 0;
      item.cost += parseFloat(row[costCol]) || 0;
      item.count++;
    });

    const sortedDates = Array.from(dateMap.keys()).sort();
    return {
      labels: sortedDates,
      installsData: sortedDates.map(d => dateMap.get(d).installs),
      convData: sortedDates.map(d => dateMap.get(d).conv),
      costData: sortedDates.map(d => dateMap.get(d).cost),
      cpiData: sortedDates.map(d => {
        const item = dateMap.get(d);
        return item.installs > 0 ? parseFloat((item.cost / item.installs).toFixed(2)) : 0;
      })
    };
  }

  aggregateByChannel(dataset, schema) {
    const { channelCol, installsCol } = schema;
    const channelMap = new Map();
    dataset.forEach(row => {
      const ch = row[channelCol] || 'Other';
      const inst = parseFloat(row[installsCol]) || 0;
      channelMap.set(ch, (channelMap.get(ch) || 0) + inst);
    });
    return {
      labels: Array.from(channelMap.keys()),
      values: Array.from(channelMap.values())
    };
  }

  destroyChart(canvasId) {
    if (this.charts[canvasId]) {
      this.charts[canvasId].destroy();
      delete this.charts[canvasId];
    }
  }

  renderChart(canvasId, dataset, schema, type = 'installs_trend') {
    this.currentType = type;
    const ctx = document.getElementById(canvasId);
    if (!ctx) return;

    this.destroyChart(canvasId);
    if (!dataset || dataset.length === 0) return;

    const colors = this.getThemeColors();
    const baseFont = { family: 'Inter, system-ui, sans-serif', size: 11 };

    let chartInstance = null;

    if (type === 'installs_trend') {
      const { labels, installsData, convData } = this.aggregateByDate(dataset, schema);

      chartInstance = new Chart(ctx, {
        type: 'line',
        data: {
          labels,
          datasets: [
            {
              label: 'Installs',
              data: installsData,
              borderColor: colors.blue,
              backgroundColor: colors.blueFill,
              fill: true,
              tension: 0.35,
              borderWidth: 2,
              pointRadius: 0,
              pointHoverRadius: 5,
              yAxisID: 'y'
            },
            {
              label: 'Conversions',
              data: convData,
              borderColor: colors.teal,
              backgroundColor: colors.tealFill,
              fill: true,
              tension: 0.35,
              borderWidth: 2,
              pointRadius: 0,
              pointHoverRadius: 5,
              yAxisID: 'y1'
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: {
              position: 'top',
              align: 'end',
              labels: { color: colors.title, usePointStyle: true, boxWidth: 8, font: { family: 'Inter', size: 12, weight: '600' } }
            },
            tooltip: {
              backgroundColor: colors.tooltipBg,
              cornerRadius: 8,
              padding: 10,
              titleFont: { family: 'Inter', weight: '600' },
              bodyFont: { family: 'JetBrains Mono', size: 11 }
            }
          },
          scales: {
            x: {
              ticks: { color: colors.text, font: baseFont, maxTicksLimit: 10 },
              grid: { display: false }
            },
            y: {
              type: 'linear',
              display: true,
              position: 'left',
              title: { display: true, text: 'Installs', color: colors.text, font: baseFont },
              ticks: { color: colors.text, font: baseFont },
              grid: { color: colors.grid }
            },
            y1: {
              type: 'linear',
              display: true,
              position: 'right',
              title: { display: true, text: 'Conversions', color: colors.text, font: baseFont },
              ticks: { color: colors.text, font: baseFont },
              grid: { drawOnChartArea: false }
            }
          }
        }
      });
    } else if (type === 'cost_cpi') {
      const { labels, costData, cpiData } = this.aggregateByDate(dataset, schema);

      chartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
          labels,
          datasets: [
            {
              label: 'Total Cost ($)',
              data: costData,
              backgroundColor: 'rgba(37, 99, 235, 0.72)',
              hoverBackgroundColor: colors.blue,
              borderRadius: 4,
              yAxisID: 'y'
            },
            {
              type: 'line',
              label: 'CPI ($)',
              data: cpiData,
              borderColor: colors.warning,
              backgroundColor: colors.warning,
              borderWidth: 2.25,
              tension: 0.3,
              pointRadius: 0,
              pointHoverRadius: 5,
              yAxisID: 'y1'
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: {
              position: 'top',
              align: 'end',
              labels: { color: colors.title, usePointStyle: true, boxWidth: 8, font: { family: 'Inter', size: 12, weight: '600' } }
            },
            tooltip: {
              backgroundColor: colors.tooltipBg,
              cornerRadius: 8,
              padding: 10,
              bodyFont: { family: 'JetBrains Mono', size: 11 }
            }
          },
          scales: {
            x: { ticks: { color: colors.text, font: baseFont, maxTicksLimit: 10 }, grid: { display: false } },
            y: {
              type: 'linear',
              position: 'left',
              title: { display: true, text: 'Cost ($)', color: colors.text, font: baseFont },
              ticks: { color: colors.text, font: baseFont },
              grid: { color: colors.grid }
            },
            y1: {
              type: 'linear',
              position: 'right',
              title: { display: true, text: 'CPI ($)', color: colors.text, font: baseFont },
              ticks: { color: colors.text, font: baseFont },
              grid: { drawOnChartArea: false }
            }
          }
        }
      });
    } else if (type === 'channel_breakdown') {
      const { labels, values } = this.aggregateByChannel(dataset, schema);

      chartInstance = new Chart(ctx, {
        type: 'doughnut',
        data: {
          labels,
          datasets: [{
            data: values,
            backgroundColor: [colors.navy, colors.blue, colors.teal, colors.success, colors.warning, '#64748B'],
            borderColor: colors.cardBorder,
            borderWidth: 2
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '64%',
          plugins: {
            legend: {
              position: 'right',
              labels: { color: colors.title, usePointStyle: true, boxWidth: 10, padding: 14, font: { family: 'Inter', size: 12, weight: '500' } }
            },
            tooltip: {
              backgroundColor: colors.tooltipBg,
              cornerRadius: 8,
              padding: 10,
              bodyFont: { family: 'JetBrains Mono', size: 11 }
            }
          }
        }
      });
    }

    if (chartInstance) {
      this.charts[canvasId] = chartInstance;
      if (canvasId === 'mainAnalyticsChart') {
        this.activeChart = chartInstance;
      }
    }
  }

  renderChannelComparisonChart(canvasId, dataset, schema) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return;
    this.destroyChart(canvasId);
    if (!dataset || dataset.length === 0) return;

    const { channelCol, installsCol, costCol } = schema;
    if (!channelCol) return;

    const map = new Map();
    dataset.forEach(row => {
      const ch = row[channelCol] || 'Other';
      if (!map.has(ch)) map.set(ch, { spend: 0, installs: 0 });
      const item = map.get(ch);
      item.spend += parseFloat(row[costCol]) || 0;
      item.installs += parseFloat(row[installsCol]) || 0;
    });

    const labels = Array.from(map.keys());
    const spendData = labels.map(ch => Math.round(map.get(ch).spend));
    const installsData = labels.map(ch => Math.round(map.get(ch).installs));
    const colors = this.getThemeColors();
    const baseFont = { family: 'Inter, system-ui, sans-serif', size: 11 };

    this.charts[canvasId] = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Total Spend (USD)',
            data: spendData,
            backgroundColor: colors.navy,
            borderRadius: 5,
            yAxisID: 'y'
          },
          {
            label: 'Total Installs',
            data: installsData,
            backgroundColor: colors.teal,
            borderRadius: 5,
            yAxisID: 'y1'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            position: 'top',
            align: 'end',
            labels: { color: colors.title, usePointStyle: true, boxWidth: 8, font: { family: 'Inter', size: 12, weight: '600' } }
          },
          tooltip: {
            backgroundColor: colors.tooltipBg,
            cornerRadius: 8,
            padding: 10,
            bodyFont: { family: 'JetBrains Mono', size: 11 }
          }
        },
        scales: {
          x: { ticks: { color: colors.text, font: baseFont }, grid: { display: false } },
          y: {
            type: 'linear',
            position: 'left',
            title: { display: true, text: 'Spend ($)', color: colors.text, font: baseFont },
            ticks: { color: colors.text, font: baseFont },
            grid: { color: colors.grid }
          },
          y1: {
            type: 'linear',
            position: 'right',
            title: { display: true, text: 'Installs', color: colors.text, font: baseFont },
            ticks: { color: colors.text, font: baseFont },
            grid: { drawOnChartArea: false }
          }
        }
      }
    });
  }

  renderChannelEfficiencyChart(canvasId, dataset, schema) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return;
    this.destroyChart(canvasId);
    if (!dataset || dataset.length === 0) return;

    const { channelCol, impressionsCol, clicksCol, conversionsCol } = schema;
    if (!channelCol) return;

    const map = new Map();
    dataset.forEach(row => {
      const ch = row[channelCol] || 'Other';
      if (!map.has(ch)) map.set(ch, { impr: 0, clicks: 0, conv: 0 });
      const item = map.get(ch);
      item.impr += parseFloat(row[impressionsCol]) || 0;
      item.clicks += parseFloat(row[clicksCol]) || 0;
      item.conv += parseFloat(row[conversionsCol]) || 0;
    });

    const labels = Array.from(map.keys());
    const ctrData = labels.map(ch => {
      const i = map.get(ch);
      return i.impr > 0 ? parseFloat(((i.clicks / i.impr) * 100).toFixed(2)) : 0;
    });
    const crData = labels.map(ch => {
      const i = map.get(ch);
      return i.clicks > 0 ? parseFloat(((i.conv / i.clicks) * 100).toFixed(2)) : 0;
    });
    const colors = this.getThemeColors();
    const baseFont = { family: 'Inter, system-ui, sans-serif', size: 11 };

    this.charts[canvasId] = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'CTR (%)',
            data: ctrData,
            backgroundColor: colors.blue,
            borderRadius: 5
          },
          {
            label: 'Conversion Rate (%)',
            data: crData,
            backgroundColor: colors.success,
            borderRadius: 5
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            position: 'top',
            align: 'end',
            labels: { color: colors.title, usePointStyle: true, boxWidth: 8, font: { family: 'Inter', size: 12, weight: '600' } }
          },
          tooltip: {
            backgroundColor: colors.tooltipBg,
            cornerRadius: 8,
            padding: 10,
            bodyFont: { family: 'JetBrains Mono', size: 11 },
            callbacks: {
              label: (item) => `${item.dataset.label}: ${item.parsed.y}%`
            }
          }
        },
        scales: {
          x: { ticks: { color: colors.text, font: baseFont }, grid: { display: false } },
          y: {
            title: { display: true, text: 'Rate (%)', color: colors.text, font: baseFont },
            ticks: { color: colors.text, font: baseFont, callback: (v) => `${v}%` },
            grid: { color: colors.grid }
          }
        }
      }
    });
  }

  renderCleaningComparisonChart(canvasId, beforeStats, afterStats) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return;
    this.destroyChart(canvasId);
    if (!beforeStats || !afterStats) return;

    const colors = this.getThemeColors();
    const baseFont = { family: 'Inter, system-ui, sans-serif', size: 11 };

    this.charts[canvasId] = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: ['Duplicate Rows', 'Incomplete Rows', 'Missing Cells'],
        datasets: [
          {
            label: 'Before Cleaning',
            data: [beforeStats.duplicates, beforeStats.incompleteRows, beforeStats.missingCells],
            backgroundColor: colors.warning,
            borderRadius: 5
          },
          {
            label: 'After Cleaning',
            data: [afterStats.duplicates, afterStats.incompleteRows, afterStats.missingCells],
            backgroundColor: colors.teal,
            borderRadius: 5
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            position: 'top',
            align: 'end',
            labels: { color: colors.title, usePointStyle: true, boxWidth: 8, font: { family: 'Inter', size: 12, weight: '600' } }
          },
          tooltip: {
            backgroundColor: colors.tooltipBg,
            cornerRadius: 8,
            padding: 10,
            bodyFont: { family: 'JetBrains Mono', size: 11 }
          }
        },
        scales: {
          x: { ticks: { color: colors.text, font: baseFont }, grid: { display: false } },
          y: {
            beginAtZero: true,
            title: { display: true, text: 'Count', color: colors.text, font: baseFont },
            ticks: { color: colors.text, font: baseFont },
            grid: { color: colors.grid }
          }
        }
      }
    });
  }
}

window.ChartManager = ChartManager;
