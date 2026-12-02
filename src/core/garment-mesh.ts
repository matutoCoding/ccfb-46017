/**
 * 衣片 -> 三维曲面映射。
 *
 * 人台（躯干）用椭圆截面参数化：
 *   x = a·sin(u)
 *   z = b·cos(u)
 * 前片覆盖前半圆，后片覆盖后半圆；袖片为肩部伸出的椭圆管。
 *
 * 每个针圈锚点带 (position, normal, tangent)，针圈管网格沿此局部标架实例化，
 * 从而“按针圈结构计算线的走向”，而不是简单贴图。
 */
import {
  EMPTY_STITCH,
  type ExpandedPanel,
  type Gauge,
  type PanelId,
  type SizeSpec,
} from './types';
import { STITCH_GEOMETRY, stitchPitch } from './stitch-geometry';

export interface Anchor {
  x: number;
  y: number;
  z: number;
  /** 表面法线（单位化） */
  nx: number;
  ny: number;
  nz: number;
  /** 横向切线（沿针圈排列方向，单位化） */
  tx: number;
  ty: number;
  tz: number;
}

export interface MannequinDims {
  /** 躯干椭圆水平半径（半宽，cm） */
  a: number;
  /** 躯干椭圆前后半径（半厚，cm） */
  b: number;
  /** 下摆 y（cm） */
  yBottom: number;
  /** 肩线 y（cm） */
  yTop: number;
  /** 肩点 x（cm） */
  shoulderX: number;
  /** 袖顶 y（cm） */
  sleeveTopY: number;
  /** 袖管半径（cm） */
  sleeveR: number;
}

export function mannequinDims(size: SizeSpec): MannequinDims {
  return {
    a: size.bustCm / 4 + 0.6, // 单片=半胸围，椭圆半宽略放宽给毛线厚度
    b: size.bustCm / 7 + 1.2, // 前后厚度
    yBottom: -size.lengthCm / 2,
    yTop: size.lengthCm / 2,
    shoulderX: size.shoulderCm / 2 + 0.4,
    sleeveTopY: size.lengthCm / 2 - 2,
    sleeveR: size.armholeCm * 0.42 + 1.4,
  };
}

/** 躯干表面：给定 u（弧度）与 y，返回锚点（含法线、切线） */
function torsoAnchor(dims: MannequinDims, u: number, y: number): Anchor {
  const { a, b } = dims;
  const x = a * Math.sin(u);
  const z = b * Math.cos(u);
  // 椭圆法线（未单位化）：(sin u / a, 0, cos u / b)
  let nx = Math.sin(u) / a;
  let nz = Math.cos(u) / b;
  const nl = Math.hypot(nx, nz);
  nx /= nl;
  nz /= nl;
  // 横向切线（对 u 求导并归一）
  let tx = a * Math.cos(u);
  let tz = -b * Math.sin(u);
  const tl = Math.hypot(tx, tz);
  tx /= tl;
  tz /= tl;
  return { x, y, z, nx, ny: 0, nz, tx, ty: 0, tz };
}

/** 袖管表面：s 为绕管角度，y 为高度 */
function sleeveAnchor(dims: MannequinDims, side: 1 | -1, s: number, y: number, r: number): Anchor {
  const cx = side * dims.shoulderX;
  // 袖管略微外撇
  const outward = (dims.sleeveTopY - y) * 0.06 * side;
  const x = cx + outward + r * Math.sin(s);
  const z = r * Math.cos(s);
  let nx = Math.sin(s);
  let nz = Math.cos(s);
  const nl = Math.hypot(nx, nz);
  nx /= nl;
  nz /= nl;
  let tx = Math.cos(s);
  let tz = -Math.sin(s);
  const tl = Math.hypot(tx, tz);
  tx /= tl;
  tz /= tl;
  return { x, y, z, nx, ny: 0, nz, tx, ty: 0, tz };
}

/**
 * 计算一个衣片每个有效格的三维锚点。
 * 返回与 panel.cells 等长的数组，轮廓外格为 null。
 */
export function panelAnchors(
  panel: ExpandedPanel,
  size: SizeSpec,
  gauge: Gauge,
): (Anchor | null)[] {
  const dims = mannequinDims(size);
  const { dy } = stitchPitch(gauge);
  const result: (Anchor | null)[] = new Array(panel.cells.length).fill(null);
  const isSleeve = panel.panel === 'leftSleeve' || panel.panel === 'rightSleeve';

  if (isSleeve) {
    const side: 1 | -1 = panel.panel === 'rightSleeve' ? 1 : -1;
    // 袖管从肩点向下，长度 = 行数 * 行高
    const sleeveLen = panel.rows * dy;
    for (let r = 0; r < panel.rows; r++) {
      const y = dims.sleeveTopY - r * dy;
      // 袖管随轮廓宽度微调半径，体现加针/减针的围度变化
      const o = panel.outline[r];
      const widthRatio = o.stitches / panel.baseCols;
      const rEff = dims.sleeveR * (0.75 + 0.25 * widthRatio);
      for (let c = 0; c < panel.baseCols; c++) {
        const idx = r * panel.baseCols + c;
        if (panel.cells[idx].stitch === EMPTY_STITCH) continue;
        // 袖片绕管的前半周（朝向外侧），u 跨度 π
        const s = Math.PI * (c / (panel.baseCols - 1)) - Math.PI / 2;
        result[idx] = sleeveAnchor(dims, side, s, Math.max(y, dims.sleeveTopY - sleeveLen), rEff);
      }
    }
    return result;
  }

  // 前/后衣身
  const isFront = panel.panel === 'front';
  for (let r = 0; r < panel.rows; r++) {
    const y = dims.yTop - r * dy; // row 0 在底边 → 最低 y
    for (let c = 0; c < panel.baseCols; c++) {
      const idx = r * panel.baseCols + c;
      if (panel.cells[idx].stitch === EMPTY_STITCH) continue;
      // 前片 u: +π/2 → -π/2（从身体左侧到右侧）；后片反向覆盖后半圆
      const t = c / (panel.baseCols - 1);
      const u = isFront ? Math.PI / 2 - Math.PI * t : Math.PI / 2 + Math.PI * t;
      result[idx] = torsoAnchor(dims, u, y);
    }
  }
  return result;
}

/**
 * 计算每格的局部缩放（收缩/拉伸）与起伏，供实例属性使用。
 */
export interface CellShape {
  scaleX: number;
  scaleY: number;
  relief: number;
}

export function cellShape(stitch: number, gauge: Gauge): CellShape {
  const g = STITCH_GEOMETRY[stitch as keyof typeof STITCH_GEOMETRY];
  if (!g) return { scaleX: 1, scaleY: 1, relief: 0 };
  const { dx, dy: rowH } = stitchPitch(gauge);
  return {
    scaleX: (dx * g.shrinkX) / dx,
    scaleY: (rowH * g.shrinkY) / rowH,
    relief: g.relief,
  };
}

/** 衣片在人台上的覆盖范围（供人台网格裁剪/穿着效果参考） */
export function panelCoverage(panel: PanelId): { uRange: [number, number] } {
  if (panel === 'front') return { uRange: [Math.PI / 2, -Math.PI / 2] };
  if (panel === 'back') return { uRange: [Math.PI / 2, (3 * Math.PI) / 2] };
  return { uRange: [0, 0] };
}
