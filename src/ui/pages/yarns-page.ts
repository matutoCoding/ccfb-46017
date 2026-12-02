/** 毛线库页：录入/编辑粗细、材质、颜色、毛绒感、线密度与团重 */
import { appStore } from '../../core/store';
import { createYarn, applyWeight, FUZZ_OPTIONS } from '../../core/yarn';
import { saveYarn, deleteYarn } from '../../core/data-service';
import { WEIGHT_PROFILES, WEIGHT_LABELS, tubeRadiusCm } from '../../core/stitch-geometry';
import type { FuzzLevel, Yarn, YarnWeight } from '../../core/types';
import { tag, clear, showToast } from '../dom';

export function renderYarnsPage(container: HTMLElement): void {
  const state = appStore.getState();
  clear(container);

  const head = tag('div', { class: 'page-head' }, [
    tag('h2', { text: '毛线库' }),
    tag('p', { class: 'muted', text: '毛线粗细决定默认针圈直径与密度，毛绒感驱动三维表面绒光，颜色用于提花与成品着色。' }),
  ]);

  const addBtn = tag('button', { class: 'btn primary', text: '＋ 录入新毛线', onclick: () => openEditor(null) });
  const grid = tag('div', { class: 'card-grid' }, state.yarns.map(renderYarnCard));
  container.append(head, addBtn, grid);
}

function renderYarnCard(yarn: Yarn): HTMLElement {
  const radius = tubeRadiusCm(yarn.diameterMm, yarn.fuzz);
  const card = tag('div', { class: 'card yarn-card' });
  const swatch = tag('div', { class: 'yarn-swatch' });
  swatch.style.background = `radial-gradient(circle at 35% 30%, ${lighten(yarn.color)}, ${yarn.color})`;

  card.append(
    swatch,
    tag('h3', { text: yarn.name }),
    tag('dl', { class: 'spec-list' }, [
      row('粗细', WEIGHT_LABELS[yarn.weight]),
      row('材质', yarn.material),
      row('颜色', yarn.color),
      row('毛绒感', FUZZ_OPTIONS.find((f) => f.value === yarn.fuzz)?.label ?? String(yarn.fuzz)),
      row('线径', `${yarn.diameterMm} mm（管半径 ${radius.toFixed(2)} cm）`),
      row('线密度', `${yarn.metersPerGram} m/g`),
      row('每团', `${yarn.gramsPerSkein} g · ${yarn.metersPerSkein} m`),
    ]),
    tag('div', { class: 'card-actions' }, [
      tag('button', { class: 'btn', text: '编辑', onclick: () => openEditor(yarn) }),
      tag('button', {
        class: 'btn danger',
        text: '删除',
        onclick: () => {
          if (confirm(`删除毛线「${yarn.name}」？使用它的花型提花会失去颜色。`)) {
            deleteYarn(yarn.id);
            showToast('毛线已删除');
          }
        },
      }),
    ]),
  );
  return card;
}

function row(k: string, v: string): HTMLElement {
  return tag('div', { class: 'spec-row' }, [tag('dt', { text: k }), tag('dd', { text: v })]);
}

function openEditor(existing: Yarn | null): void {
  const yarn: Yarn = existing
    ? { ...existing }
    : createYarn({ name: '新毛线', color: '#c98a5a', weight: 'worsted', material: '羊毛' });

  const overlay = tag('div', { class: 'modal-overlay' });
  const modal = tag('div', { class: 'modal' });
  const title = tag('h3', { text: existing ? '编辑毛线' : '录入毛线' });

  const nameInput = input('名称', yarn.name);
  const materialInput = input('材质', yarn.material);
  const colorInput = tag('input', { class: 'input color-input', type: 'color', value: yarn.color });
  const weightSelect = tag('select', { class: 'input' },
    (Object.keys(WEIGHT_LABELS) as YarnWeight[]).map((w) =>
      tag('option', { value: w, text: WEIGHT_LABELS[w], ...(w === yarn.weight ? { selected: true } : {}) })),
  );
  const fuzzSelect = tag('select', { class: 'input' },
    FUZZ_OPTIONS.map((f) => tag('option', { value: String(f.value), text: f.label, ...(f.value === yarn.fuzz ? { selected: true } : {}) })),
  );
  const mpgInput = numInput('线密度（米/克）', yarn.metersPerGram);
  const gpsInput = numInput('每团克重', yarn.gramsPerSkein);
  const diaInput = numInput('线径（毫米）', yarn.diameterMm);

  weightSelect.addEventListener('change', () => {
    const w = (weightSelect as HTMLSelectElement).value as YarnWeight;
    diaInput.value = String(applyWeight(yarn, w));
  });

  const save = () => {
    yarn.name = (nameInput as HTMLInputElement).value.trim() || '未命名毛线';
    yarn.material = (materialInput as HTMLInputElement).value.trim() || '未知材质';
    yarn.color = (colorInput as HTMLInputElement).value;
    yarn.weight = (weightSelect as HTMLSelectElement).value as YarnWeight;
    yarn.fuzz = Number((fuzzSelect as HTMLSelectElement).value) as FuzzLevel;
    yarn.metersPerGram = Number((mpgInput as HTMLInputElement).value) || 2;
    yarn.gramsPerSkein = Number((gpsInput as HTMLInputElement).value) || 50;
    yarn.diameterMm = Number((diaInput as HTMLInputElement).value) || WEIGHT_PROFILES[yarn.weight].diameterMm;
    yarn.metersPerSkein = Math.round(yarn.metersPerGram * yarn.gramsPerSkein * 100) / 100;
    saveYarn(yarn);
    overlay.remove();
    showToast(existing ? '毛线已更新' : '毛线已录入');
  };

  modal.append(
    title,
    field('名称', nameInput),
    field('材质', materialInput),
    field('颜色', colorInput),
    field('粗细', weightSelect),
    field('毛绒感', fuzzSelect),
    field('线密度 m/g', mpgInput),
    field('每团克重', gpsInput),
    field('线径 mm', diaInput),
    tag('div', { class: 'modal-actions' }, [
      tag('button', { class: 'btn primary', text: '保存', onclick: save }),
      tag('button', { class: 'btn', text: '取消', onclick: () => overlay.remove() }),
    ]),
  );
  overlay.append(modal);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.remove();
  });
  document.body.append(overlay);
}

function input(label: string, value: string): HTMLElement {
  return tag('input', { class: 'input', placeholder: label, value });
}
function numInput(label: string, value: number): HTMLInputElement {
  return tag('input', { class: 'input', type: 'number', step: '0.01', value: String(value), placeholder: label }) as HTMLInputElement;
}
function field(label: string, control: HTMLElement): HTMLElement {
  return tag('label', { class: 'form-field' }, [tag('span', { class: 'field-label', text: label }), control]);
}

function lighten(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const r = Math.min(255, ((n >> 16) & 255) + 50);
  const g = Math.min(255, ((n >> 8) & 255) + 50);
  const b = Math.min(255, (n & 255) + 50);
  return `rgb(${r},${g},${b})`;
}
