/**
 * 花型编辑页。
 * Canvas 网格 + 画笔交互：单击/拖绘放置针法；矩形选区布置麻花；提花取色绘制。
 * 每次编辑调用 store.patchCells 派发精确 (row,col)，针织图页与三维页监听同源事件。
 */
import { appStore, type CellPatch } from '../../core/store';
import {
  applyCable,
  clearPattern,
  createPattern,
  getCell,
  inBounds,
  resizePattern,
  setBasicStitch,
  setJacquard,
  countStitches,
} from '../../core/pattern';
import { savePattern, persistPatternSoon, deletePattern } from '../../core/data-service';
import { StitchCode, type CableDirection, type KnitPattern, type Yarn } from '../../core/types';
import { tag, clear, showToast, rafThrottle } from '../dom';
import { navigate } from '../router';
import { drawCell, DEFAULT_PALETTE, type CellDraw } from '../chart-symbols';

type Tool = 'knit' | 'purl' | 'cable' | 'lace' | 'jacquard' | 'erase';

const TOOL_LABELS: Record<Tool, string> = {
  knit: '下针',
  purl: '上针',
  cable: '麻花',
  lace: '镂空',
  jacquard: '提花',
  erase: '擦除(下针)',
};

export function renderPatternsPage(container: HTMLElement, patternId?: string): void {
  const state = appStore.getState();
  if (state.patterns.length === 0) {
    clear(container);
    container.append(tag('div', { class: 'empty' }, [
      tag('p', { text: '暂无花型' }),
      tag('button', { class: 'btn primary', text: '新建花型', onclick: () => createNewPattern() }),
    ]));
    return;
  }
  const pattern =
    state.patterns.find((p) => p.id === patternId) ??
    state.patterns.find((p) => p.id === state.activePatternId) ??
    state.patterns[0];
  appStore.set('activePatternId', pattern.id);
  renderEditor(container, pattern);
}

function createNewPattern(): void {
  const cols = Number(prompt('花型针数（列）', '24')) || 24;
  const rows = Number(prompt('花型行数', '32')) || 32;
  const p = createPattern('新花型', cols, rows);
  savePattern(p);
  showToast('花型已创建');
  navigate(`patterns/${p.id}`);
}

function renderEditor(container: HTMLElement, pattern: KnitPattern): void {
  clear(container);
  const yarns = appStore.getState().yarns;
  let tool: Tool = 'knit';
  let cableDir: CableDirection = 'left';
  let cableWidth = 4;
  let paintColor = yarns[0]?.id ?? null;
  let isPainting = false;
  let dragStart: { r: number; c: number } | null = null;
  const CELL = 26;

  // --- 左侧花型列表 ---
  const list = tag('div', { class: 'pattern-list panel' });
  const refreshList = () => {
    clear(list);
    list.append(tag('h4', { text: '我的花型' }));
    for (const p of appStore.getState().patterns) {
      list.append(tag('button', {
        class: `list-item ${p.id === pattern.id ? 'active' : ''}`,
        text: p.name,
        onclick: () => navigate(`patterns/${p.id}`),
      }));
    }
    list.append(tag('button', { class: 'btn ghost block', text: '＋ 新建花型', onclick: () => createNewPattern() }));
  };
  refreshList();

  // --- 画布 ---
  const canvas = tag('canvas', { class: 'edit-canvas' }) as HTMLCanvasElement;
  const ctx = canvas.getContext('2d')!;
  const labelW = 46;
  const labelH = 24;

  const colorHex = (id: string | null): string | null =>
    id ? yarns.find((y) => y.id === id)?.color ?? null : null;

  const draw = () => {
    const w = labelW + pattern.cols * CELL;
    const h = labelH + pattern.rows * CELL;
    canvas.width = w;
    canvas.height = h;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.fillStyle = DEFAULT_PALETTE.bg;
    ctx.fillRect(0, 0, w, h);

    for (let r = 0; r < pattern.rows; r++) {
      const sy = h - labelH - (r + 1) * CELL;
      for (let c = 0; c < pattern.cols; c++) {
        const cell = getCell(pattern, r, c);
        const x = labelW + c * CELL;
        const d: CellDraw = {
          stitch: cell.stitch,
          colorId: cell.colorId,
          cable: cell.cable,
          colorHex: cell.stitch === StitchCode.Jacquard ? colorHex(cell.colorId) : null,
        };
        drawCell(ctx, d, x, sy, CELL, DEFAULT_PALETTE);
      }
      // 行号
      ctx.fillStyle = DEFAULT_PALETTE.text;
      ctx.font = '10px ui-sans-serif, system-ui';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(r + 1), labelW - 4, sy + CELL / 2);
    }
    // 网格
    ctx.strokeStyle = DEFAULT_PALETTE.grid;
    ctx.beginPath();
    for (let c = 0; c <= pattern.cols; c++) {
      const x = labelW + c * CELL + 0.5;
      ctx.moveTo(x, labelH); ctx.lineTo(x, h);
    }
    for (let r = 0; r <= pattern.rows; r++) {
      const y = labelH + r * CELL + 0.5;
      ctx.moveTo(labelW, y); ctx.lineTo(w, y);
    }
    ctx.stroke();
    // 选区框
    if (dragStart) {
      ctx.strokeStyle = '#e0a92e';
      ctx.lineWidth = 2;
      ctx.strokeRect(selectionRect.x, selectionRect.y, selectionRect.w, selectionRect.h);
    }
    updateStats();
  };

  const selectionRect = { x: 0, y: 0, w: 0, h: 0 };

  // --- 工具条 ---
  const toolBtns = (Object.keys(TOOL_LABELS) as Tool[]).map((t) =>
    tag('button', {
      class: `btn tool-btn ${t === tool ? 'active' : ''}`,
      text: TOOL_LABELS[t],
      onclick: () => {
        tool = t;
        toolBtns.forEach((b) => b.classList.remove('active'));
        toolBtns.find((b) => b.textContent === TOOL_LABELS[t])?.classList.add('active');
      },
    }),
  );

  const cableDirSel = tag('select', { class: 'input sm' }, [
    tag('option', { value: 'left', text: '左交叉' }),
    tag('option', { value: 'right', text: '右交叉' }),
  ]);
  cableDirSel.addEventListener('change', () => { cableDir = (cableDirSel as HTMLSelectElement).value as CableDirection; });
  const cableWidthSel = tag('select', { class: 'input sm' }, ['2', '3', '4'].map((n) => tag('option', { value: n, text: `${n}针一股` })));
  cableWidthSel.addEventListener('change', () => { cableWidth = Number((cableWidthSel as HTMLSelectElement).value); });

  const colorBtns = yarns.map((y: Yarn) => {
    const b = tag('button', { class: `color-chip ${y.id === paintColor ? 'active' : ''}` });
    b.style.background = y.color;
    b.title = y.name;
    b.addEventListener('click', () => {
      paintColor = y.id;
      tool = 'jacquard';
      colorBtns.forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
    });
    return b;
  });

  const stats = tag('div', { class: 'stats' });
  const updateStats = () => {
    const counts = countStitches(pattern);
    stats.textContent = `共 ${pattern.cols}×${pattern.rows} 针 · 下针 ${counts[StitchCode.Knit]} · 上针 ${counts[StitchCode.Purl]} · 麻花 ${counts[StitchCode.Cable]} · 镂空 ${counts[StitchCode.Lace]} · 提花 ${counts[StitchCode.Jacquard]}`;
  };

  // --- 鼠标到网格坐标（row 0 在底） ---
  const toCell = (e: PointerEvent): { r: number; c: number } | null => {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (x < labelW || y < labelH) return null;
    const c = Math.floor((x - labelW) / CELL);
    const r = pattern.rows - 1 - Math.floor((y - labelH) / CELL);
    return inBounds(pattern, r, c) ? { r, c } : null;
  };

  const patches: CellPatch[] = [];
  const scheduleSync = rafThrottle(() => {
    appStore.patchCells(pattern.id, patches.splice(0, patches.length));
    persistPatternSoon(pattern);
  });

  const applyToolAt = (r: number, c: number) => {
    switch (tool) {
      case 'knit': setBasicStitch(pattern, r, c, StitchCode.Knit); break;
      case 'purl': setBasicStitch(pattern, r, c, StitchCode.Purl); break;
      case 'lace': setBasicStitch(pattern, r, c, StitchCode.Lace); break;
      case 'erase': setBasicStitch(pattern, r, c, StitchCode.Knit); break;
      case 'jacquard':
        if (paintColor) setJacquard(pattern, r, c, paintColor);
        break;
      case 'cable':
        return; // 麻花在 mouseup 选区处理
    }
    patches.push({ patternId: pattern.id, row: r, col: c });
    scheduleSync();
  };

  canvas.addEventListener('pointerdown', (e) => {
    const cell = toCell(e);
    if (!cell) return;
    isPainting = true;
    canvas.setPointerCapture(e.pointerId);
    if (tool === 'cable') {
      dragStart = cell;
    } else {
      applyToolAt(cell.r, cell.c);
      draw();
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const cell = toCell(e);
    if (!cell) return;
    if (tool === 'cable' && dragStart) {
      const r0 = Math.min(dragStart.r, cell.r);
      const r1 = Math.max(dragStart.r, cell.r);
      const c0 = Math.min(dragStart.c, cell.c);
      const c1 = Math.max(dragStart.c, cell.c);
      selectionRect.x = labelW + c0 * CELL;
      selectionRect.y = labelH + (pattern.rows - 1 - r1) * CELL;
      selectionRect.w = (c1 - c0 + 1) * CELL;
      selectionRect.h = (r1 - r0 + 1) * CELL;
      draw();
    } else if (isPainting) {
      applyToolAt(cell.r, cell.c);
      draw();
    }
  });

  canvas.addEventListener('pointerup', (e) => {
    if (tool === 'cable' && dragStart) {
      const cell = toCell(e) ?? dragStart;
      const r0 = Math.min(dragStart.r, cell.r);
      const r1 = Math.max(dragStart.r, cell.r);
      const c0 = Math.min(dragStart.c, cell.c);
      const c1 = Math.max(dragStart.c, cell.c);
      const width = c1 - c0 + 1;
      if (width % 2 !== 0) {
        showToast('麻花选区宽度必须为偶数（两股等宽）');
      } else if (width !== cableWidth * 2) {
        showToast(`当前选了 ${width} 针，工具设定为每股 ${cableWidth} 针（应框选 ${cableWidth * 2} 针宽）`);
      } else {
        try {
          applyCable(pattern, r0, r1, c0, c1, cableDir);
          for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) patches.push({ patternId: pattern.id, row: r, col: c });
          scheduleSync();
          showToast(`已布置 ${width} 针${cableDir === 'left' ? '左' : '右'}交叉麻花`);
        } catch (err) {
          showToast((err as Error).message);
        }
      }
      dragStart = null;
      draw();
    }
    isPainting = false;
  });

  // 外部 cell-patch（来自针织图页的反向编辑）→ 重绘
  const unsub = appStore.subscribe((ev) => {
    if (ev.type === 'cell-patch' && ev.patches.some((p) => p.patternId === pattern.id)) draw();
    if (ev.type === 'pattern-reset' && ev.patternId === pattern.id) draw();
  });

  // --- 尺寸与操作 ---
  const resizeBar = tag('div', { class: 'toolbar' }, [
    tag('button', { class: 'btn ghost', text: '调整网格尺寸', onclick: () => {
      const v = prompt('输入 列数,行数', `${pattern.cols},${pattern.rows}`);
      if (!v) return;
      const m = /^(\d+)\s*,\s*(\d+)$/.exec(v);
      if (!m) return showToast('格式不正确');
      const resized = resizePattern(pattern, Number(m[1]), Number(m[2]));
      Object.assign(pattern, resized);
      savePattern(pattern);
      appStore.resetPattern(pattern.id);
      showToast('网格已调整');
    } }),
    tag('button', { class: 'btn ghost', text: '全部清空', onclick: () => {
      if (confirm('清空所有针法为下针？')) {
        clearPattern(pattern);
        savePattern(pattern);
        appStore.resetPattern(pattern.id);
        showToast('已清空');
      }
    } }),
    tag('button', { class: 'btn', text: '查看针织图 →', onclick: () => navigate(`chart/${pattern.id}`) }),
    tag('button', { class: 'btn danger', text: '删除花型', onclick: () => {
      if (confirm(`删除花型「${pattern.name}」？`)) {
        unsub();
        deletePattern(pattern.id);
        navigate('patterns');
      }
    } }),
  ]);

  const toolsPanel = tag('div', { class: 'panel tools-panel' }, [
    tag('h4', { text: '针法工具' }),
    tag('div', { class: 'tool-row' }, toolBtns),
    tag('div', { class: 'tool-row' }, [
      tag('span', { class: 'field-label', text: '麻花方向' }), cableDirSel,
      tag('span', { class: 'field-label', text: '每股针数' }), cableWidthSel,
    ]),
    tag('h4', { text: '提花配色（点击取色后绘制）' }),
    tag('div', { class: 'color-row' }, colorBtns),
    tag('p', { class: 'muted sm', text: '提示：选麻花工具后在网格上拖出偶数宽矩形；其它工具按住拖动可连续绘制。' }),
  ]);

  const canvasWrap = tag('div', { class: 'canvas-scroll panel' }, [canvas]);
  const layout = tag('div', { class: 'editor-layout' }, [
    list,
    tag('div', { class: 'editor-main' }, [
      tag('div', { class: 'page-head' }, [tag('h2', { text: pattern.name }), stats]),
      toolsPanel,
      canvasWrap,
      resizeBar,
    ]),
  ]);
  container.append(layout);
  draw();
}
