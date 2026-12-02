/**
 * 2D 针织图符号绘制（Canvas 2D）。
 * 符号约定遵循常见手工编织图：
 *   下针=空白格 / 上针=横杠 / 麻花=交叉箭头 / 镂空=圆圈 / 提花=色块首字母
 * 与 3D 一样从 PatternCell/ExpandedCell 读取，保证同源。
 */
import { StitchCode, type CableDirection, type PatternCell } from '../core/types';

export interface ChartPalette {
  bg: string;
  grid: string;
  gridMajor: string;
  symbol: string;
  purl: string;
  lace: string;
  cable: string;
  empty: string;
  highlight: string;
  text: string;
}

export const DEFAULT_PALETTE: ChartPalette = {
  bg: '#f7f4ef',
  grid: '#d8d2c8',
  gridMajor: '#b8b0a4',
  symbol: '#2f3237',
  purl: '#3a3f47',
  lace: '#1f6f8b',
  cable: '#8a4b1d',
  empty: '#e9e4db',
  highlight: 'rgba(255, 196, 61, 0.55)',
  text: '#4a4f57',
};

export interface CellDraw {
  stitch: number;
  colorId: string | null;
  cable?: { width: number; direction: CableDirection; groupId: number };
  /** 颜色 hex（提花染色用），无则 null */
  colorHex?: string | null;
  empty?: boolean;
}

function drawKnit(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  // 下针：留白，仅右下角小竖点提示
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(x + s - 2.5, y + s - 2.5, 1.5, 1.5);
}

function drawPurl(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  // 上针：横杠
  ctx.strokeStyle = ctx.fillStyle as string;
  ctx.lineWidth = Math.max(1.5, s * 0.12);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + s * 0.22, y + s * 0.5);
  ctx.lineTo(x + s * 0.78, y + s * 0.5);
  ctx.stroke();
}

function drawLace(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  // 镂空：圆圈
  ctx.strokeStyle = ctx.fillStyle as string;
  ctx.lineWidth = Math.max(1.4, s * 0.1);
  ctx.beginPath();
  ctx.arc(x + s / 2, y + s / 2, s * 0.26, 0, Math.PI * 2);
  ctx.stroke();
}

function drawCable(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  direction: CableDirection,
): void {
  // 麻花：两条交叉弧 + 方向箭头
  ctx.strokeStyle = ctx.fillStyle as string;
  ctx.lineWidth = Math.max(1.6, s * 0.11);
  ctx.lineCap = 'round';
  const left = direction === 'left';
  ctx.beginPath();
  // 左股
  ctx.moveTo(x + s * 0.28, y + s * 0.82);
  ctx.quadraticCurveTo(x + s * 0.5, y + s * 0.5, x + s * (left ? 0.62 : 0.72), y + s * 0.18);
  // 右股
  ctx.moveTo(x + s * 0.72, y + s * 0.82);
  ctx.quadraticCurveTo(x + s * 0.5, y + s * 0.5, x + s * (left ? 0.38 : 0.28), y + s * 0.18);
  ctx.stroke();
  // 箭头
  const ax = x + s * (left ? 0.62 : 0.28);
  const ay = y + s * 0.18;
  const dir = left ? 1 : -1;
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(ax - s * 0.12 * dir, ay + s * 0.14);
  ctx.moveTo(ax, ay);
  ctx.lineTo(ax + s * 0.05 * dir, ay + s * 0.16);
  ctx.stroke();
}

function drawJacquard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  hex: string | null | undefined,
): void {
  // 提花：填充色块，再叠一个小菱形表示“换色”
  ctx.fillStyle = hex ?? '#b06a4a';
  ctx.fillRect(x + 1, y + 1, s - 2, s - 2);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  const cx = x + s / 2;
  const cy = y + s / 2;
  const r = s * 0.18;
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r, cy);
  ctx.closePath();
  ctx.fill();
}

/** 绘制单个符号格 */
export function drawCell(
  ctx: CanvasRenderingContext2D,
  cell: CellDraw,
  x: number,
  y: number,
  size: number,
  palette: ChartPalette,
): void {
  if (cell.empty) {
    ctx.fillStyle = palette.empty;
    ctx.fillRect(x, y, size, size);
    return;
  }
  // 提花先铺色
  if (cell.stitch === StitchCode.Jacquard) {
    drawJacquard(ctx, x, y, size, cell.colorHex);
    return;
  }
  ctx.fillStyle = palette.symbol;
  switch (cell.stitch) {
    case StitchCode.Knit:
      drawKnit(ctx, x, y, size);
      break;
    case StitchCode.Purl:
      ctx.fillStyle = palette.purl;
      drawPurl(ctx, x, y, size);
      break;
    case StitchCode.Lace:
      ctx.fillStyle = palette.lace;
      drawLace(ctx, x, y, size);
      break;
    case StitchCode.Cable:
      ctx.fillStyle = palette.cable;
      drawCable(ctx, x, y, size, cell.cable?.direction ?? 'left');
      break;
  }
}

export interface ChartGridOptions {
  /** 每格像素 */
  cell: number;
  /** 左侧行号栏宽 */
  rowLabelWidth?: number;
  /** 底部针数栏高 */
  colLabelHeight?: number;
  palette?: ChartPalette;
}

/**
 * 把一组 CellDraw 画成完整针织图（含网格、行号、每行针数）。
 * row 0 在底部（编织图惯例：从下往上织）。
 */
export function drawChartGrid(
  ctx: CanvasRenderingContext2D,
  cells: CellDraw[],
  cols: number,
  rows: number,
  opts: ChartGridOptions,
  highlightKeys?: Set<string>,
): { width: number; height: number } {
  const cell = opts.cell;
  const labelW = opts.rowLabelWidth ?? 44;
  const labelH = opts.colLabelHeight ?? 26;
  const palette = opts.palette ?? DEFAULT_PALETTE;
  const width = labelW + cols * cell;
  const height = labelH + rows * cell;

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);

  // 逐格绘制（row 0 底）
  for (let r = 0; r < rows; r++) {
    const screenY = height - labelH - (r + 1) * cell;
    let rowCount = 0;
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const data = cells[idx];
      const x = labelW + c * cell;
      if (!data.empty) rowCount++;
      if (highlightKeys?.has(`${r}:${c}`)) {
        ctx.fillStyle = palette.highlight;
        ctx.fillRect(x, screenY, cell, cell);
      }
      drawCell(ctx, data, x, screenY, cell, palette);
    }
    // 行号 + 该行针数
    ctx.fillStyle = palette.text;
    ctx.font = `${Math.min(12, cell * 0.5)}px ui-sans-serif, system-ui`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(r + 1), labelW - 6, screenY + cell / 2);
    ctx.textAlign = 'left';
    ctx.fillStyle = palette.lace;
    ctx.fillText(`${rowCount}针`, 4, screenY + cell / 2);
  }

  // 网格线
  ctx.strokeStyle = palette.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let c = 0; c <= cols; c++) {
    const x = labelW + c * cell + 0.5;
    ctx.moveTo(x, labelH);
    ctx.lineTo(x, height);
  }
  for (let r = 0; r <= rows; r++) {
    const y = labelH + r * cell + 0.5;
    ctx.moveTo(labelW, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();

  // 每 5 格加粗主线
  ctx.strokeStyle = palette.gridMajor;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let c = 0; c <= cols; c += 5) {
    const x = labelW + c * cell + 0.5;
    ctx.moveTo(x, labelH);
    ctx.lineTo(x, height);
  }
  for (let r = 0; r <= rows; r += 5) {
    const y = labelH + r * cell + 0.5;
    ctx.moveTo(labelW, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();

  // 列针序（底部，每 5 针标一次）
  ctx.fillStyle = palette.text;
  ctx.font = '10px ui-sans-serif, system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let c = 0; c < cols; c += 5) {
    ctx.fillText(String(c + 1), labelW + c * cell + cell / 2, 6);
  }

  return { width, height };
}

/** PatternCell -> CellDraw 适配 */
export function patternToDraw(cell: PatternCell, colorHex?: string | null): CellDraw {
  return {
    stitch: cell.stitch,
    colorId: cell.colorId,
    cable: cell.cable,
    colorHex: cell.stitch === StitchCode.Jacquard ? colorHex : null,
  };
}
