/**
 * 三维预览页。
 * - 展开款式全部衣片 -> KnitRenderer.setGarment（一次 instanced draw）
 * - 监听 cell-patch：定位受影响的衣片格，调用 updateCells 做 bufferSubData 局部更新
 * - 人台半透明穿着效果，可旋转/缩放/复位，实时 FPS 与针圈实例数
 */
import { appStore } from '../../core/store';
import { expandGarment } from '../../core/style';
import type { ExpandedPanel } from '../../core/types';
import { tag, clear, showToast } from '../dom';
import { navigate } from '../router';
import { KnitRenderer, attachOrbitControls } from '../../webgl/renderer';

export function renderPreviewPage(container: HTMLElement, styleId?: string): void {
  const state = appStore.getState();
  const style =
    state.styles.find((s) => s.id === styleId) ??
    state.styles.find((s) => s.id === state.activeStyleId) ??
    state.styles[0];
  if (!style) {
    clear(container);
    container.append(tag('div', { class: 'empty' }, [
      tag('p', { text: '暂无款式，请先在款式页创建' }),
      tag('button', { class: 'btn primary', text: '去款式页', onclick: () => navigate('styles') }),
    ]));
    return;
  }
  appStore.set('activeStyleId', style.id);
  clear(container);

  const patternMap = new Map(state.patterns.map((p) => [p.id, p]));
  let panels: ExpandedPanel[] = expandGarment(style, patternMap);

  const canvas = tag('canvas', { class: 'gl-canvas' }) as HTMLCanvasElement;
  const fpsBadge = tag('span', { class: 'badge', text: 'FPS: —' });
  const countBadge = tag('span', { class: 'badge', text: '针圈: —' });
  const syncBadge = tag('span', { class: 'badge ok', text: '同步就绪' });

  let renderer: KnitRenderer;
  try {
    renderer = new KnitRenderer(canvas, {
      onFps: (fps) => {
        fpsBadge.textContent = `FPS: ${fps}`;
        fpsBadge.classList.toggle('warn', fps < 30);
      },
    });
  } catch (err) {
    clear(container);
    container.append(tag('div', { class: 'empty' }, [tag('p', { text: (err as Error).message })]));
    return;
  }
  renderer.setGarment(style, panels, state.yarns);
  countBadge.textContent = `针圈: ${renderer.getInstanceCount()}`;
  renderer.start();
  const detachControls = attachOrbitControls(canvas, renderer);

  // --- 控件 ---
  const sizeSel = tag('select', { class: 'input' },
    style.sizes.map((s) => tag('option', { value: s.id, text: `${s.label} 码（胸围${s.bustCm}）`, ...(s.id === style.activeSizeId ? { selected: true } : {}) })),
  );
  sizeSel.addEventListener('change', () => {
    style.activeSizeId = (sizeSel as HTMLSelectElement).value;
    panels = expandGarment(style, patternMap);
    renderer.setGarment(style, panels, appStore.getState().yarns);
    countBadge.textContent = `针圈: ${renderer.getInstanceCount()}`;
  });

  const resetBtn = tag('button', { class: 'btn', text: '复位视角', onclick: () => renderer.resetView() });
  const usageBtn = tag('button', { class: 'btn primary', text: '用量核算 →', onclick: () => navigate(`usage/${style.id}`) });

  // 衣片花型快速入口
  const panelLinks = tag('div', { class: 'panel-links' },
    (Object.keys(style.panels) as (keyof typeof style.panels)[]).map((pid) => {
      const placement = style.panels[pid].placements[0];
      const pat = placement ? patternMap.get(placement.patternId) : null;
      const label: Record<string, string> = { front: '前片', back: '后片', leftSleeve: '左袖', rightSleeve: '右袖' };
      return tag('button', {
        class: 'btn ghost sm',
        text: `${label[pid]}：${pat?.name ?? '纯色底'}`,
        onclick: () => pat && navigate(`patterns/${pat.id}`),
      });
    }),
  );

  // --- 实时同步：花型改一针 → 定位衣片格 → 局部 GPU 更新 ---
  const unsub = appStore.subscribe((ev) => {
    if (ev.type === 'cell-patch') {
      const patchByPattern = new Map<string, { rows: Set<number>; cols: Set<number> }>();
      for (const patch of ev.patches) {
        let entry = patchByPattern.get(patch.patternId);
        if (!entry) {
          entry = { rows: new Set(), cols: new Set() };
          patchByPattern.set(patch.patternId, entry);
        }
        entry.rows.add(patch.row);
        entry.cols.add(patch.col);
      }
      // 重新展开全部衣片（纯 CPU，便宜），定位受影响格，再一次性刷新锚点与实例
      const freshPanels = expandGarment(style, patternMap);
      const affectedByPanel = new Map<number, number[]>();
      let touched = 0;
      freshPanels.forEach((panel, pi) => {
        const watchPatterns = new Set(style.panels[panel.panel].placements.map((pl) => pl.patternId));
        let relevant = false;
        for (const pid of patchByPattern.keys()) if (watchPatterns.has(pid)) relevant = true;
        if (!relevant) return;
        const affectedCells: number[] = [];
        for (let i = 0; i < panel.cells.length; i++) {
          const cell = panel.cells[i];
          if (cell.stitch === 0) continue;
          // 命中补丁行/列的格都刷新（铺放偏移下的安全策略）
          for (const entry of patchByPattern.values()) {
            if (entry.rows.has(cell.row) || entry.cols.has(cell.col)) {
              affectedCells.push(i);
              break;
            }
          }
        }
        if (affectedCells.length) {
          panels[pi] = panel;
          affectedByPanel.set(pi, affectedCells);
          touched += affectedCells.length;
        }
      });
      // 先一次性同步数据引用与锚点，再对每个受影响衣片做局部 bufferSubData
      if (affectedByPanel.size) {
        renderer.setPanels(style, panels, appStore.getState().yarns);
        for (const [pi, cells] of affectedByPanel) renderer.updateCells(pi, cells);
      }
      syncBadge.textContent = `已同步 ${touched} 针`;
      setTimeout(() => { syncBadge.textContent = '同步就绪'; }, 800);
    }
    if (ev.type === 'pattern-reset') {
      panels = expandGarment(style, patternMap);
      renderer.setGarment(style, panels, appStore.getState().yarns);
      countBadge.textContent = `针圈: ${renderer.getInstanceCount()}`;
    }
  });

  const head = tag('div', { class: 'page-head' }, [
    tag('h2', { text: `三维预览 · ${style.name}` }),
    tag('div', { class: 'badge-row' }, [fpsBadge, countBadge, syncBadge]),
  ]);

  const controls = tag('div', { class: 'toolbar gl-toolbar' }, [
    tag('span', { class: 'field-label', text: '尺码' }), sizeSel,
    resetBtn,
    tag('span', { class: 'muted sm', text: '拖拽旋转 · 滚轮缩放' }),
    usageBtn,
  ]);

  const hint = tag('div', { class: 'panel hint-panel' }, [
    tag('h4', { text: '针圈结构说明' }),
    tag('p', { class: 'muted sm', text: '每个针圈按几何参数独立建模为纱线管，沿人台表面的位置/法线/切线实例化。麻花股交叉产生真实的上下起伏与横向聚拢；镂空被横向拉开，上针内凹、下针外拱，收缩与拉伸随针法实时变化。' }),
    panelLinks,
    tag('button', { class: 'btn ghost sm block', text: '打开花型编辑器', onclick: () => {
      const first = style.panels.front.placements[0];
      navigate(first ? `patterns/${first.patternId}` : 'patterns');
    } }),
  ]);

  const glWrap = tag('div', { class: 'gl-wrap panel' }, [canvas]);
  const layout = tag('div', { class: 'preview-layout' }, [
    glWrap,
    hint,
  ]);
  container.append(head, controls, layout);

  // 清理
  const observer = new MutationObserver(() => {
    if (!document.body.contains(container)) {
      unsub();
      detachControls();
      renderer.stop();
      observer.disconnect();
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  void showToast;
}
