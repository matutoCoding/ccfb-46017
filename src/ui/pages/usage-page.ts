/** 用量核算页：按款式 + 当前尺码展开衣片，逐色线给出针数/线长/克重/整团数 */
import { appStore } from '../../core/store';
import { expandGarment, getActiveSize } from '../../core/style';
import { computeUsage } from '../../core/usage';
import { tag, clear } from '../dom';
import { navigate } from '../router';

export function renderUsagePage(container: HTMLElement, styleId?: string): void {
  const state = appStore.getState();
  const style =
    state.styles.find((s) => s.id === styleId) ??
    state.styles.find((s) => s.id === state.activeStyleId) ??
    state.styles[0];
  if (!style) {
    clear(container);
    container.append(tag('div', { class: 'empty' }, [
      tag('p', { text: '暂无款式' }),
      tag('button', { class: 'btn primary', text: '去款式页', onclick: () => navigate('styles') }),
    ]));
    return;
  }

  const patternMap = new Map(state.patterns.map((p) => [p.id, p]));
  const panels = expandGarment(style, patternMap);
  const report = computeUsage(style, panels, state.yarns);
  const size = getActiveSize(style);

  clear(container);
  const head = tag('div', { class: 'page-head' }, [
    tag('h2', { text: `用量核算 · ${style.name}` }),
    tag('p', { class: 'muted', text: `尺码 ${size.label}（胸围 ${size.bustCm}cm）· 密度 ${style.gauge.stitchesPer10cm}针/${style.gauge.rowsPer10cm}行 · 已含 10% 损耗` }),
  ]);

  const summary = tag('div', { class: 'summary-cards' }, [
    metric('总针圈数', report.totalStitches.toLocaleString(), '针'),
    metric('总用线长度', report.totalLengthM.toFixed(1), '米'),
    metric('总重量', report.totalWeightG.toFixed(0), '克'),
    metric('建议购线', String(report.totalSkeins), '团'),
  ]);

  const table = tag('table', { class: 'usage-table' }, [
    tag('thead', {}, [
      tag('tr', {}, [
        tag('th', { text: '色线' }),
        tag('th', { text: '颜色' }),
        tag('th', { text: '针数' }),
        tag('th', { text: '线长(米)' }),
        tag('th', { text: '重量(克)' }),
        tag('th', { text: '每团(米)' }),
        tag('th', { text: '需购团数' }),
        tag('th', { text: '零头(米)' }),
      ]),
    ]),
    tag('tbody', {},
      report.items.map((item) => {
        const yarn = state.yarns.find((y) => y.id === item.yarnId);
        const dot = tag('span', { class: 'color-dot' });
        dot.style.background = item.color;
        return tag('tr', {}, [
          tag('td', { text: item.yarnName }),
          tag('td', {}, [dot]),
          tag('td', { text: item.stitchCount.toLocaleString() }),
          tag('td', { text: item.lengthM.toFixed(2) }),
          tag('td', { text: item.weightG.toFixed(1) }),
          tag('td', { text: yarn ? String(yarn.metersPerSkein) : '—' }),
          tag('td', {}, [tag('span', { class: 'skein-badge', text: `${item.skeins} 团` })]),
          tag('td', { class: 'muted', text: item.leftoverM.toFixed(2) }),
        ]);
      }),
    ),
  ]);

  const perPanel = tag('div', { class: 'panel' }, [
    tag('h4', { text: '分衣片针数' }),
    tag('div', { class: 'panel-stats' }, panels.map((p) => {
      const count = p.cells.filter((c) => c.stitch !== 0).length;
      const names: Record<string, string> = { front: '前片', back: '后片', leftSleeve: '左袖', rightSleeve: '右袖' };
      return tag('div', { class: 'panel-stat' }, [
        tag('strong', { text: names[p.panel] ?? p.panel }),
        tag('span', { text: `${count.toLocaleString()} 针 · ${p.rows} 行` }),
      ]);
    })),
  ]);

  const formula = tag('div', { class: 'panel muted sm' }, [
    tag('h4', { text: '核算口径' }),
    tag('p', { text: '单针线长由密度推出针距，按椭圆针圈周长 × 针法系数（麻花 1.18、提花 1.06 等）计算；长度 × 1.1 损耗后，除以线密度得克重，除以每团米数向上取整得团数。' }),
  ]);

  const actions = tag('div', { class: 'toolbar' }, [
    tag('button', { class: 'btn', text: '← 返回三维预览', onclick: () => navigate(`preview/${style.id}`) }),
    tag('button', { class: 'btn ghost', text: '导出核算表(CSV)', onclick: () => exportCsv(style.name, report) }),
  ]);

  container.append(head, summary, tag('div', { class: 'table-wrap panel' }, [table]), perPanel, formula, actions);
}

function metric(label: string, value: string, unit: string): HTMLElement {
  return tag('div', { class: 'metric-card' }, [
    tag('span', { class: 'metric-value' }, [document.createTextNode(value), tag('small', { text: ` ${unit}` })]),
    tag('span', { class: 'metric-label', text: label }),
  ]);
}

function exportCsv(styleName: string, report: ReturnType<typeof computeUsage>): void {
  const rows = [
    ['色线', '颜色', '针数', '线长(米)', '重量(克)', '团数', '零头(米)'],
    ...report.items.map((i) => [i.yarnName, i.color, String(i.stitchCount), String(i.lengthM), String(i.weightG), String(i.skeins), String(i.leftoverM)]),
    [],
    ['合计', '', String(report.totalStitches), String(report.totalLengthM), String(report.totalWeightG), String(report.totalSkeins), ''],
  ];
  const csv = '﻿' + rows.map((r) => r.join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${styleName}-用量核算.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
