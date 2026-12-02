/**
 * 款式（GarmentStyle）工厂、尺码模板、衣片轮廓与花型栅格化。
 *
 * 坐标约定：
 * - row 0 = 织物底边（罗纹），row 向上递增到肩线
 * - col 0 = 衣片左边缘
 * - 轮廓用每行 inset（缩进针数）表达加针/减针，轮廓外的格为 EMPTY_STITCH
 */
import {
  EMPTY_STITCH,
  type ExpandedCell,
  type ExpandedPanel,
  type Gauge,
  type GarmentKind,
  type GarmentStyle,
  type KnitPattern,
  type PanelConfig,
  type PanelId,
  type PanelRowOutline,
  type SizeSpec,
} from './types';
import { getCell } from './pattern';
import { uid } from './utils';

export const PANEL_IDS: PanelId[] = ['front', 'back', 'leftSleeve', 'rightSleeve'];

export const GARMENT_LABELS: Record<GarmentKind, string> = {
  pullover: '套头衫',
  cardigan: '开衫',
  vest: '背心',
};

/** 内置尺码档（厘米） */
export function defaultSizes(): SizeSpec[] {
  return [
    { id: uid('sz'), label: 'S', bustCm: 92, lengthCm: 60, shoulderCm: 36, sleeveCm: 56, armholeCm: 20, neckWidthCm: 18, neckDepthCm: 8 },
    { id: uid('sz'), label: 'M', bustCm: 98, lengthCm: 62, shoulderCm: 38, sleeveCm: 57, armholeCm: 21, neckWidthCm: 19, neckDepthCm: 9 },
    { id: uid('sz'), label: 'L', bustCm: 104, lengthCm: 64, shoulderCm: 40, sleeveCm: 58, armholeCm: 22, neckWidthCm: 20, neckDepthCm: 10 },
    { id: uid('sz'), label: 'XL', bustCm: 110, lengthCm: 66, shoulderCm: 42, sleeveCm: 59, armholeCm: 23, neckWidthCm: 21, neckDepthCm: 11 },
  ];
}

export function getActiveSize(style: GarmentStyle): SizeSpec {
  return style.sizes.find((s) => s.id === style.activeSizeId) ?? style.sizes[0];
}

/** 厘米 -> 针数 / 行数（四舍五入） */
export function cmToStitches(cm: number, gauge: Gauge): number {
  return Math.max(1, Math.round((cm * gauge.stitchesPer10cm) / 10));
}
export function cmToRows(cm: number, gauge: Gauge): number {
  return Math.max(1, Math.round((cm * gauge.rowsPer10cm) / 10));
}

interface PanelDimensions {
  /** 底边针数（最大宽度） */
  baseCols: number;
  /** 总行数 */
  rows: number;
}

/** 计算单片衣身（前/后片）的底边针数与总行数 */
function bodyDimensions(size: SizeSpec, kind: GarmentKind, gauge: Gauge): PanelDimensions {
  // 半胸围（单片宽度）。开衫前片再减半（对襟两半）
  let widthCm = size.bustCm / 2;
  if (kind === 'cardigan') widthCm = widthCm / 2 + 1; // +1cm 叠门
  const baseCols = cmToStitches(widthCm, gauge);
  const rows = cmToRows(size.lengthCm, gauge);
  return { baseCols, rows };
}

/** 袖片维度：袖口宽（底边）与袖山行数 */
function sleeveDimensions(size: SizeSpec, gauge: Gauge): PanelDimensions {
  const upperArmCm = size.armholeCm * 0.9 + 4; // 上臂围近似
  const cuffCm = upperArmCm * 0.62; // 袖口收窄
  const baseCols = cmToStitches(cuffCm, gauge);
  const rows = cmToRows(size.sleeveCm, gauge);
  return { baseCols, rows };
}

/**
 * 衣身轮廓：下摆 → 腰部微收 → 胸背 → 袖窿减针 → （前片）领口。
 * inset 为该行左右对称缩进的总针数（float，栅格化时取整）。
 */
function bodyOutline(
  size: SizeSpec,
  kind: GarmentKind,
  gauge: Gauge,
  dims: PanelDimensions,
  isFront: boolean,
): PanelRowOutline[] {
  const { baseCols, rows } = dims;
  const armholeRows = cmToRows(size.armholeCm, gauge);
  const armholeInset = cmToStitches(size.shoulderCm * 0.12, gauge); // 袖窿单侧减针
  const neckRows = isFront ? cmToRows(size.neckDepthCm, gauge) : Math.max(2, cmToRows(size.neckDepthCm * 0.4, gauge));
  const neckCols = cmToStitches(size.neckWidthCm / (kind === 'cardigan' ? 2 : 1), gauge);
  // 开衫为半前片，领口只取半领宽
  const neckInset = isFront ? Math.floor(neckCols / (kind === 'cardigan' ? 2 : 2)) : Math.floor(neckCols / 4);
  const waistRow = Math.floor(rows * 0.42);
  const waistInset = Math.max(0, Math.round(baseCols * 0.04));

  const outline: PanelRowOutline[] = [];
  for (let r = 0; r < rows; r++) {
    let inset = 0;
    // 腰部收腰：在下摆到腰线下沿间轻微收放
    if (r < waistRow) {
      const t = r / waistRow;
      inset += waistInset * Math.sin(t * Math.PI); // 0→waistInset→0
    }
    // 袖窿：顶部 armholeRows 行阶梯减针
    if (r >= rows - armholeRows) {
      const t = (r - (rows - armholeRows)) / armholeRows;
      inset += armholeInset * t;
    }
    // 领口：仅最上面 neckRows 行，前片深、后片浅
    if (isFront && r >= rows - neckRows) {
      const t = (r - (rows - neckRows)) / neckRows;
      inset += neckInset * t;
    }
    const insetInt = Math.round(inset);
    const stitches = Math.max(1, baseCols - insetInt * 2);
    outline.push({ row: r, stitches, inset: insetInt });
  }
  return outline;
}

/** 袖片轮廓：袖口（窄）均匀加针到袖山（宽），顶部袖山再减针 */
function sleeveOutline(size: SizeSpec, gauge: Gauge, dims: PanelDimensions): PanelRowOutline[] {
  const { baseCols, rows } = dims;
  const upperArmCm = size.armholeCm * 0.9 + 4;
  const topCols = cmToStitches(upperArmCm, gauge);
  const capRows = cmToRows(size.armholeCm * 0.8, gauge);
  const capInset = Math.max(1, Math.round(topCols * 0.18));
  const taperRows = rows - capRows;

  const outline: PanelRowOutline[] = [];
  for (let r = 0; r < rows; r++) {
    let activeCols: number;
    if (r < taperRows) {
      const t = r / taperRows;
      activeCols = baseCols + (topCols - baseCols) * t; // 均匀加针
    } else {
      const t = (r - taperRows) / capRows;
      activeCols = topCols - capInset * 2 * t; // 袖山减针
    }
    const inset = Math.max(0, Math.round((baseCols - activeCols) / 2));
    const stitches = Math.max(1, baseCols - inset * 2);
    outline.push({ row: r, stitches, inset });
  }
  return outline;
}

/** 判断某格是否在轮廓内 */
function isInsideOutline(outline: PanelRowOutline[], row: number, col: number, baseCols: number): boolean {
  const o = outline[row];
  if (!o) return false;
  return col >= o.inset && col < baseCols - o.inset;
}

/**
 * 把花型铺放栅格化到一个衣片上。
 * 轮廓内、未被花型覆盖的格填底色线；轮廓外为 EMPTY。
 */
export function expandPanel(
  style: GarmentStyle,
  size: SizeSpec,
  panel: PanelId,
  patternMap: Map<string, KnitPattern>,
): ExpandedPanel {
  const gauge = style.gauge;
  const isSleeve = panel === 'leftSleeve' || panel === 'rightSleeve';
  const cfg: PanelConfig = style.panels[panel];

  const dims = isSleeve
    ? sleeveDimensions(size, gauge)
    : bodyDimensions(size, style.kind, gauge);
  const { baseCols, rows } = dims;

  const outline = isSleeve
    ? sleeveOutline(size, gauge, dims)
    : bodyOutline(size, style.kind, gauge, dims, panel === 'front');

  const cells: ExpandedCell[] = new Array(rows * baseCols);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < baseCols; c++) {
      const idx = r * baseCols + c;
      if (!isInsideOutline(outline, r, c, baseCols)) {
        cells[idx] = { stitch: EMPTY_STITCH, colorId: null, col: -1, row: r };
        continue;
      }
      // 罗纹区：底边 ribbingRows 行强制上下针交替（1x1 罗纹）
      if (r < style.ribbingRows) {
        cells[idx] = {
          stitch: (c % 2 === 0 ? 1 : 2) as 1 | 2,
          colorId: null,
          col: c,
          row: r,
        };
        continue;
      }
      cells[idx] = { stitch: 1, colorId: null, col: c, row: r }; // 默认下针
    }
  }

  // 依次应用花型铺放（后铺覆盖先铺）
  for (const placement of cfg.placements) {
    const pat = patternMap.get(placement.patternId);
    if (!pat) continue;
    for (let ry = 0; ry < pat.rows * placement.repeatY; ry++) {
      for (let cx = 0; cx < pat.cols * placement.repeatX; cx++) {
        const panelCol = placement.offsetCol + cx;
        const panelRow = placement.offsetRow + ry;
        if (panelCol < 0 || panelCol >= baseCols || panelRow < 0 || panelRow >= rows) continue;
        if (panelRow < style.ribbingRows) continue; // 不覆盖罗纹
        const idx = panelRow * baseCols + panelCol;
        if (cells[idx].stitch === EMPTY_STITCH) continue;
        const src = getCell(pat, ry % pat.rows, cx % pat.cols);
        cells[idx] = {
          stitch: src.stitch,
          colorId: src.colorId,
          cable: src.cable ? { ...src.cable } : undefined,
          col: panelCol,
          row: panelRow,
        };
      }
    }
  }

  return { panel, rows, baseCols, outline, cells };
}

/** 展开全部参与渲染/算量的衣片（背心跳过袖片） */
export function expandGarment(
  style: GarmentStyle,
  patternMap: Map<string, KnitPattern>,
): ExpandedPanel[] {
  const size = getActiveSize(style);
  const skipSleeves = style.kind === 'vest';
  return PANEL_IDS.filter((id) => !(skipSleeves && (id === 'leftSleeve' || id === 'rightSleeve'))).map(
    (id) => expandPanel(style, size, id, patternMap),
  );
}

/** 创建款式（四衣片默认配置） */
export function createStyle(
  name: string,
  kind: GarmentKind,
  baseYarnId: string,
  gauge?: Gauge,
): GarmentStyle {
  const sizes = defaultSizes();
  const makePanel = (panel: PanelId): PanelConfig => ({
    panel,
    baseYarnId,
    placements: [],
  });
  const now = Date.now();
  return {
    id: uid('stl'),
    name,
    kind,
    sizes,
    activeSizeId: sizes[1].id, // 默认 M
    gauge: gauge ?? { stitchesPer10cm: 18, rowsPer10cm: 24 },
    panels: {
      front: makePanel('front'),
      back: makePanel('back'),
      leftSleeve: makePanel('leftSleeve'),
      rightSleeve: makePanel('rightSleeve'),
    },
    ribbingRows: 8,
    createdAt: now,
    updatedAt: now,
  };
}
