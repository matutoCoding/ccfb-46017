/** 款式页：选择套头/开衫/背心，按尺码（胸围、衣长）管理，跳转三维预览/用量 */
import { appStore } from '../../core/store';
import {
  GARMENT_LABELS,
  createStyle,
  getActiveSize,
} from '../../core/style';
import type { GarmentKind, GarmentStyle } from '../../core/types';
import { deleteStyle, saveStyle } from '../../core/data-service';
import { tag, clear, showToast } from '../dom';
import { navigate } from '../router';
import { WEIGHT_PROFILES } from '../../core/stitch-geometry';

const KIND_ICONS: Record<GarmentKind, string> = {
  pullover: '🧥',
  cardigan: '🥼',
  vest: '🦺',
};

export function renderStylesPage(container: HTMLElement): void {
  const state = appStore.getState();
  clear(container);

  const header = tag('div', { class: 'page-head' }, [
    tag('h2', { text: '款式库' }),
    tag('p', { class: 'muted', text: '选择套头衫、开衫或背心；尺码按胸围与衣长确定，驱动针数网格与三维人台。' }),
  ]);

  const createBar = tag('div', { class: 'toolbar' }, [
    tag('label', { text: '新建款式：' }),
    ...(Object.keys(GARMENT_LABELS) as GarmentKind[]).map((kind) =>
      tag('button', {
        class: 'btn',
        text: `${KIND_ICONS[kind]} ${GARMENT_LABELS[kind]}`,
        onclick: () => createNew(kind),
      }),
    ),
  ]);

  const grid = tag('div', { class: 'card-grid' });
  for (const style of state.styles) {
    grid.append(renderStyleCard(style));
  }

  container.append(header, createBar, grid);
}

function renderStyleCard(style: GarmentStyle): HTMLElement {
  const size = getActiveSize(style);
  const yarn = appStore.getState().yarns.find((y) => y.id === style.panels.front.baseYarnId);
  const card = tag('div', { class: 'card style-card' });

  const head = tag('div', { class: 'card-head' }, [
    tag('span', { class: 'kind-badge', text: `${KIND_ICONS[style.kind]} ${GARMENT_LABELS[style.kind]}` }),
    tag('h3', { text: style.name }),
  ]);

  const sizeSelect = tag('select', {
    class: 'input',
    onchange: (e: Event) => {
      style.activeSizeId = (e.target as HTMLSelectElement).value;
      style.updatedAt = Date.now();
      saveStyle(style);
      renderStylesPage(card.closest('.page') as HTMLElement);
    },
  }, style.sizes.map((s) => tag('option', { value: s.id, text: `${s.label} 码`, ...(s.id === style.activeSizeId ? { selected: true } : {}) })));

  const info = tag('dl', { class: 'spec-list' }, [
    specRow('当前尺码', size.label),
    specRow('胸围', `${size.bustCm} cm`),
    specRow('衣长', `${size.lengthCm} cm`),
    specRow('肩宽', `${size.shoulderCm} cm`),
    specRow('袖长', style.kind === 'vest' ? '—' : `${size.sleeveCm} cm`),
    specRow('密度', `${style.gauge.stitchesPer10cm} 针 / ${style.gauge.rowsPer10cm} 行 · 10cm`),
    specRow('底色毛线', yarn?.name ?? '（未设置）'),
  ]);

  const gaugeBtn = tag('button', {
    class: 'btn ghost',
    text: '调整密度',
    onclick: () => editGauge(style),
  });

  const actions = tag('div', { class: 'card-actions' }, [
    tag('button', { class: 'btn primary', text: '三维预览 →', onclick: () => navigate(`preview/${style.id}`) }),
    tag('button', { class: 'btn', text: '用量核算 →', onclick: () => navigate(`usage/${style.id}`) }),
    gaugeBtn,
    tag('button', {
      class: 'btn danger',
      text: '删除',
      onclick: () => {
        if (confirm(`确定删除款式「${style.name}」？`)) {
          deleteStyle(style.id);
          showToast('款式已删除');
        }
      },
    }),
  ]);

  card.append(head, tag('label', { class: 'field-label', text: '尺码' }), sizeSelect, info, actions);
  return card;
}

function specRow(k: string, v: string): HTMLElement {
  return tag('div', { class: 'spec-row' }, [
    tag('dt', { text: k }),
    tag('dd', { text: v }),
  ]);
}

function createNew(kind: GarmentKind): void {
  const state = appStore.getState();
  const baseYarn = state.yarns[0];
  if (!baseYarn) {
    showToast('请先在毛线库录入毛线');
    return;
  }
  const style = createStyle(`新${GARMENT_LABELS[kind]}`, kind, baseYarn.id, { ...WEIGHT_PROFILES[baseYarn.weight].defaultGauge });
  saveStyle(style);
  appStore.set('activeStyleId', style.id);
  showToast('已创建款式，可前往三维预览');
  navigate(`preview/${style.id}`);
}

function editGauge(style: GarmentStyle): void {
  const st = prompt('输入密度：每10cm针数,每10cm行数（如 18,24）', `${style.gauge.stitchesPer10cm},${style.gauge.rowsPer10cm}`);
  if (!st) return;
  const m = /^(\d+)\s*,\s*(\d+)$/.exec(st.trim());
  if (!m) {
    showToast('格式不正确');
    return;
  }
  style.gauge = { stitchesPer10cm: Number(m[1]), rowsPer10cm: Number(m[2]) };
  style.updatedAt = Date.now();
  saveStyle(style);
  showToast('密度已更新，针数网格将重算');
}
