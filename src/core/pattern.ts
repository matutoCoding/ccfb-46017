/**
 * 花型（KnitPattern）领域操作：创建、编辑、麻花分组、提花色管理。
 * 所有编辑都是纯函数式地修改 cells（配合 store 的 cell-patch 事件做局部同步）。
 */
import {
  StitchCode,
  type CableDirection,
  type CableMark,
  type KnitPattern,
  type PatternCell,
} from './types';
import { uid, deepClone } from './utils';

export function cellIndex(p: Pick<KnitPattern, 'cols'>, row: number, col: number): number {
  return row * p.cols + col;
}

export function inBounds(p: KnitPattern, row: number, col: number): boolean {
  return row >= 0 && row < p.rows && col >= 0 && col < p.cols;
}

export function getCell(p: KnitPattern, row: number, col: number): PatternCell {
  return p.cells[cellIndex(p, row, col)];
}

function knitCell(): PatternCell {
  return { stitch: StitchCode.Knit, colorId: null };
}

/** 创建空白花型（默认全下针） */
export function createPattern(name: string, cols: number, rows: number): KnitPattern {
  const now = Date.now();
  const cells: PatternCell[] = [];
  for (let i = 0; i < cols * rows; i++) cells.push(knitCell());
  return {
    id: uid('pat'),
    name,
    cols,
    rows,
    cells,
    colorIds: [],
    createdAt: now,
    updatedAt: now,
  };
}

/** 调整网格尺寸：保留重叠区域内容，新增格填下针 */
export function resizePattern(p: KnitPattern, cols: number, rows: number): KnitPattern {
  const next = createPattern(p.name, cols, rows);
  next.id = p.id;
  next.createdAt = p.createdAt;
  next.colorIds = [...p.colorIds];
  const copyRows = Math.min(rows, p.rows);
  const copyCols = Math.min(cols, p.cols);
  for (let r = 0; r < copyRows; r++) {
    for (let c = 0; c < copyCols; c++) {
      next.cells[cellIndex(next, r, c)] = deepClone(getCell(p, r, c));
    }
  }
  next.updatedAt = Date.now();
  return next;
}

/** 基础针法设置（下针/上针/镂空），会清掉 cable 标记 */
export function setBasicStitch(
  p: KnitPattern,
  row: number,
  col: number,
  stitch: StitchCode.Knit | StitchCode.Purl | StitchCode.Lace,
): void {
  const cell = getCell(p, row, col);
  cell.stitch = stitch;
  cell.cable = undefined;
  cell.colorId = null;
  p.updatedAt = Date.now();
}

/** 提花：设置针法 + 颜色 */
export function setJacquard(p: KnitPattern, row: number, col: number, colorId: string): void {
  const cell = getCell(p, row, col);
  cell.stitch = StitchCode.Jacquard;
  cell.cable = undefined;
  cell.colorId = colorId;
  if (!p.colorIds.includes(colorId)) p.colorIds.push(colorId);
  p.updatedAt = Date.now();
}

/** 替换某提花色（全花型范围内） */
export function recolorJacquard(p: KnitPattern, oldId: string, newId: string): void {
  for (const cell of p.cells) {
    if (cell.stitch === StitchCode.Jacquard && cell.colorId === oldId) cell.colorId = newId;
  }
  p.colorIds = p.colorIds.map((id) => (id === oldId ? newId : id));
  p.updatedAt = Date.now();
}

/** 移除某色（该色提花格退回下针） */
export function removeColor(p: KnitPattern, colorId: string): void {
  for (const cell of p.cells) {
    if (cell.colorId === colorId) {
      cell.stitch = StitchCode.Knit;
      cell.colorId = null;
    }
  }
  p.colorIds = p.colorIds.filter((id) => id !== colorId);
  p.updatedAt = Date.now();
}

/**
 * 在矩形区域内布置麻花。
 * 区域宽度必须为偶数（两股等宽），每一行生成一个交叉分组。
 * 左半股与右半股共享 groupId，渲染端据此做交叉位移。
 */
export function applyCable(
  p: KnitPattern,
  rowStart: number,
  rowEnd: number,
  colStart: number,
  colEnd: number,
  direction: CableDirection,
): void {
  const width = colEnd - colStart + 1;
  if (width % 2 !== 0 || width < 2) {
    throw new Error('麻花宽度必须为偶数（两股等宽）');
  }
  const strand = width / 2;
  for (let r = rowStart; r <= rowEnd; r++) {
    const groupId = Number(uid('cbl').slice(-8).replace(/[^0-9]/g, '')) || r * 1000 + colStart;
    for (let c = colStart; c <= colEnd; c++) {
      const mark: CableMark = { width: strand, direction, groupId };
      const cell = getCell(p, r, c);
      cell.stitch = StitchCode.Cable;
      cell.cable = mark;
      cell.colorId = null;
    }
  }
  p.updatedAt = Date.now();
}

/** 矩形区域填充（基础针法或提花） */
export function fillRect(
  p: KnitPattern,
  rowStart: number,
  rowEnd: number,
  colStart: number,
  colEnd: number,
  stitch: StitchCode,
  colorId: string | null,
): void {
  for (let r = rowStart; r <= rowEnd; r++) {
    for (let c = colStart; c <= colEnd; c++) {
      const cell = getCell(p, r, c);
      cell.stitch = stitch;
      cell.cable = undefined;
      cell.colorId = stitch === StitchCode.Jacquard ? colorId : null;
      if (stitch === StitchCode.Jacquard && colorId && !p.colorIds.includes(colorId)) {
        p.colorIds.push(colorId);
      }
    }
  }
  p.updatedAt = Date.now();
}

/** 清空为全下针 */
export function clearPattern(p: KnitPattern): void {
  for (const cell of p.cells) {
    cell.stitch = StitchCode.Knit;
    cell.cable = undefined;
    cell.colorId = null;
  }
  p.colorIds = [];
  p.updatedAt = Date.now();
}

/** 统计每种针法针数 */
export function countStitches(p: KnitPattern): Record<StitchCode, number> {
  const counts = {
    [StitchCode.Knit]: 0,
    [StitchCode.Purl]: 0,
    [StitchCode.Cable]: 0,
    [StitchCode.Lace]: 0,
    [StitchCode.Jacquard]: 0,
  };
  for (const cell of p.cells) counts[cell.stitch]++;
  return counts;
}

/** 克隆花型（用于“另存为”） */
export function clonePattern(p: KnitPattern, newName: string): KnitPattern {
  const clone = deepClone(p);
  clone.id = uid('pat');
  clone.name = newName;
  clone.createdAt = Date.now();
  clone.updatedAt = clone.createdAt;
  return clone;
}
