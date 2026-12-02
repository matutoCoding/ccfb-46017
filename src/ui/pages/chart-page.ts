/**
 * 针织图页：由花型自动生成标准符号针织图。
 * - 每行标注针数，每 5 格主网格线，行号从下往上
 * - 图例说明五种针法
 * - 与编辑器同源：监听 cell-patch 局部重绘；点击格子可切换下针/上针并反向同步
 */
import { appStore } from '../../core/store';
import { getCell, setBasicStitch } from '../../core/pattern';
import { persistPatternSoon } from '../../core/data-service';
import { StitchCode } from '../../core/types';
import { tag, clear } from '../dom';
import { navigate } from '../router';
import { drawCell, drawChartGrid, DEFAULT_PALETTE, type CellDraw } from '../chart-symbols';

const LEGEND: { code: StitchCode; name: string; desc: string }[] = [
  { code: StitchCode.Knit, name: '下针', desc: '空白格（右下角小点）' },
  { code: StitchCode.Purl, name: '上针', desc: '横杠' },
  { code: StitchCode.Cable, name: '麻花', desc: '交叉弧线 + 方向箭头' },
  { code: StitchCode.Lace, name: '镂空', desc: '圆圈（空加针）' },
  { code: StitchCode.Jacquard, name: '提花', desc: '色块 + 菱形换色标记' },
];

export function renderChartPage(container: HTMLElement, patternId?: string): void {
  const state = appStore.getState();
  const pattern =
    state.patterns.find((p) => p.id === patternId) ??
    state.patterns.find((p) => p.id === state.activePatternId) ??
    state.patterns[0];
  if (!pattern) {
    clear(container);
    container.append(tag('div', { class: 'empty' }, [tag('p', { text: '暂无花型，请先在花型编辑页创建' })]));
    return;
  }

  clear(container);
  const yarns = state.yarns;
  const CELL = 24;
  const labelW = 56;
  const labelH = 26;
  const canvas = tag('canvas', { class: 'chart-canvas' }) as HTMLCanvasElement;
  const ctx = canvas.getContext('2d')!;
  const highlight = new Set<string>();

  const colorHex = (id: string | null) => yarns.find((y) => y.id === id)?.color ?? null;

  const buildCells = (): CellDraw[] =>
    pattern.cells.map((cell) => ({
      stitch: cell.stitch,
      colorId: cell.colorId,
      cable: cell.cable,
      colorHex: cell.stitch === StitchCode.Jacquard ? colorHex(cell.colorId) : null,
    }));

  const draw = () => {
    const { width, height } = drawChartGrid(
      ctx,
      buildCells(),
      pattern.cols,
      pattern.rows,
      { cell: CELL, rowLabelWidth: labelW, colLabelHeight: labelH, palette: DEFAULT_PALETTE },
      highlight,
    );
    canvas.width = width;
    canvas.height = height;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
  };
  draw();

  // 监听同源补丁：只重绘（数据已在同一对象上就地更新）
  const unsub = appStore.subscribe((ev) => {
    if (ev.type === 'cell-patch' && ev.patches.some((p) => p.patternId === pattern.id)) draw();
    if (ev.type === 'pattern-reset' && ev.patternId === pattern.id) draw();
  });

  // 点击格子：下针 <-> 上针 反向编辑，演示“一一对应、两边同步”
  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (x < labelW || y < labelH) return;
    const c = Math.floor((x - labelW) / CELL);
    const r = pattern.rows - 1 - Math.floor((y - labelH) / CELL);
    if (r < 0 || r >= pattern.rows || c < 0 || c >= pattern.cols) return;
    const cell = getCell(pattern, r, c);
    if (cell.stitch === StitchCode.Knit) setBasicStitch(pattern, r, c, StitchCode.Purl);
    else if (cell.stitch === StitchCode.Purl) setBasicStitch(pattern, r, c, StitchCode.Knit);
    else return; // 其它针法请在编辑器修改
    highlight.clear();
    highlight.add(`${r}:${c}`);
    appStore.patchCells(pattern.id, [{ patternId: pattern.id, row: r, col: c }]);
    persistPatternSoon(pattern);
    draw();
  });

  // 悬停高亮（与三维共享 selection）
  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (x < labelW || y < labelH) {
      appStore.set('selection', null);
      return;
    }
    const c = Math.floor((x - labelW) / CELL);
    const r = pattern.rows - 1 - Math.floor((y - labelH) / CELL);
    if (r >= 0 && r < pattern.rows && c >= 0 && c < pattern.cols) {
      appStore.set('selection', { patternId: pattern.id, row: r, col: c });
    }
  });

  const legend = tag('div', { class: 'legend panel' }, [
    tag('h4', { text: '符号图例' }),
    ...LEGEND.map((l) =>
      tag('div', { class: 'legend-row' }, [
        legendIcon(l.code),
        tag('div', {}, [tag('strong', { text: l.name }), tag('span', { class: 'muted sm', text: l.desc })]),
      ]),
    ),
  ]);

  const info = tag('div', { class: 'panel' }, [
    tag('h4', { text: '针织图信息' }),
    tag('dl', { class: 'spec-list' }, [
      spec('花型', pattern.name),
      spec('总针数', String(pattern.cols * pattern.rows)),
      spec('列数（针）', String(pattern.cols)),
      spec('行数', String(pattern.rows)),
      spec('提花色数', String(pattern.colorIds.length)),
    ]),
    tag('p', { class: 'muted sm', text: '左侧数字为行号（从下往上织），蓝色数字为该行实际针数。点击格子可在下针/上针间切换，三维预览实时同步。' }),
    tag('button', { class: 'btn primary block', text: '← 回花型编辑器', onclick: () => { unsub(); navigate(`patterns/${pattern.id}`); } }),
  ]);

  const head = tag('div', { class: 'page-head' }, [
    tag('h2', { text: `针织图 · ${pattern.name}` }),
    tag('p', { class: 'muted', text: '符号与针数由花型网格自动生成，与三维预览一一对应。' }),
  ]);

  const layout = tag('div', { class: 'chart-layout' }, [
    tag('div', { class: 'canvas-scroll panel' }, [canvas]),
    tag('div', { class: 'side-col' }, [legend, info]),
  ]);
  container.append(head, layout);
}

function spec(k: string, v: string): HTMLElement {
  return tag('div', { class: 'spec-row' }, [tag('dt', { text: k }), tag('dd', { text: v })]);
}

function legendIcon(code: StitchCode): HTMLElement {
  const c = tag('canvas', { class: 'legend-icon', width: '28', height: '28' }) as HTMLCanvasElement;
  const cx = c.getContext('2d')!;
  cx.fillStyle = DEFAULT_PALETTE.bg;
  cx.fillRect(0, 0, 28, 28);
  const draw: CellDraw = {
    stitch: code,
    colorId: null,
    cable: code === StitchCode.Cable ? { width: 2, direction: 'left', groupId: 1 } : undefined,
    colorHex: code === StitchCode.Jacquard ? '#b3503a' : null,
  };
  drawCell(cx, draw, 1, 1, 26, DEFAULT_PALETTE);
  return c;
}
