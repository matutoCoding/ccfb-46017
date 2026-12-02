/**
 * 针圈几何参数库。
 * 所有“物理感”参数集中在此：线径、针圈尺寸、针法收缩系数、单针线长。
 * 2D 针织图、3D 实例网格、用量核算三处共享同一组数字，保证一一对应。
 */
import { StitchCode, type YarnWeight, type FuzzLevel, type Gauge } from './types';

/** 每种粗细的默认线径（毫米）与默认密度（10cm 针数） */
export interface WeightProfile {
  diameterMm: number;
  defaultGauge: Gauge;
}

export const WEIGHT_PROFILES: Record<YarnWeight, WeightProfile> = {
  lace:        { diameterMm: 0.8, defaultGauge: { stitchesPer10cm: 32, rowsPer10cm: 42 } },
  fingering:   { diameterMm: 1.2, defaultGauge: { stitchesPer10cm: 28, rowsPer10cm: 36 } },
  sport:       { diameterMm: 1.6, defaultGauge: { stitchesPer10cm: 24, rowsPer10cm: 32 } },
  dk:          { diameterMm: 2.0, defaultGauge: { stitchesPer10cm: 22, rowsPer10cm: 28 } },
  worsted:     { diameterMm: 2.6, defaultGauge: { stitchesPer10cm: 18, rowsPer10cm: 24 } },
  bulky:       { diameterMm: 3.4, defaultGauge: { stitchesPer10cm: 14, rowsPer10cm: 19 } },
  'super-bulky': { diameterMm: 4.5, defaultGauge: { stitchesPer10cm: 10, rowsPer10cm: 14 } },
};

export const WEIGHT_LABELS: Record<YarnWeight, string> = {
  lace: '蕾丝',
  fingering: '细线',
  sport: '运动线',
  dk: '中细',
  worsted: '中粗',
  bulky: '粗线',
  'super-bulky': '超粗',
};

export const FUZZ_LABELS: Record<FuzzLevel, string> = {
  0: '光滑',
  1: '微绒',
  2: '毛绒',
  3: '长毛',
};

/**
 * 针法几何描述。
 * - shrinkX / shrinkY：相对标准针距的横向/纵向占用比例。
 *   下针横宽纵窄；上针纵向略长；麻花纹理聚拢（横向收缩明显）；
 *   镂空横向被拉开（拉伸）。这就是“针数变化带来的收缩和拉伸”的来源。
 * - loopFactor：单针线长相对标准针圈周长的倍数。
 * - relief：3D 表面起伏高度系数（针圈拱起/凹陷）。
 */
export interface StitchGeometry {
  shrinkX: number;
  shrinkY: number;
  loopFactor: number;
  /** 起伏：正 = 拱向观察者（下针/麻花），负 = 凹陷（上针） */
  relief: number;
}

export const STITCH_GEOMETRY: Record<StitchCode, StitchGeometry> = {
  [StitchCode.Knit]:     { shrinkX: 1.0,  shrinkY: 1.0,  loopFactor: 1.0,  relief: 0.55 },
  [StitchCode.Purl]:     { shrinkX: 1.04, shrinkY: 0.96, loopFactor: 1.02, relief: -0.45 },
  [StitchCode.Cable]:    { shrinkX: 0.86, shrinkY: 1.06, loopFactor: 1.18, relief: 0.95 },
  [StitchCode.Lace]:     { shrinkX: 1.18, shrinkY: 0.9,  loopFactor: 1.1,  relief: 0.25 },
  [StitchCode.Jacquard]: { shrinkX: 1.0,  shrinkY: 1.0,  loopFactor: 1.06, relief: 0.5 },
};

/**
 * 针圈的标准中心间距（厘米），由密度推出。
 * 横向针距 = 10 / 每10cm针数；纵向行高 = 10 / 每10cm行数。
 */
export function stitchPitch(gauge: Gauge): { dx: number; dy: number } {
  return {
    dx: 10 / gauge.stitchesPer10cm,
    dy: 10 / gauge.rowsPer10cm,
  };
}

/**
 * 单针实际占用的针圈宽度/高度（厘米），计入针法收缩。
 */
export function cellFootprint(
  stitch: StitchCode,
  gauge: Gauge,
): { width: number; height: number } {
  const { dx, dy } = stitchPitch(gauge);
  const g = STITCH_GEOMETRY[stitch];
  return { width: dx * g.shrinkX, height: dy * g.shrinkY };
}

/**
 * 单个针圈的用线长度（厘米）。
 * 标准针圈近似为一个宽 dx、高 dy 的圆角环，周长 ≈ π * (a+b)（椭圆周长近似，Ramanujan 简化）。
 * 再乘以针法的 loopFactor（麻花交叉需要额外走线）。
 */
export function loopLengthCm(stitch: StitchCode, gauge: Gauge): number {
  const { dx, dy } = stitchPitch(gauge);
  // 椭圆周长 Ramanujan 近似：π(a+b)(1 + 3h/(10+√(4-3h)))，h=((a-b)/(a+b))²
  const a = dx / 2;
  const b = dy / 2;
  const h = Math.pow((a - b) / (a + b), 2);
  const ellipse = Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
  // 针圈还含连接到上下圈的两个弧段，经验系数 1.25
  const standardLoop = ellipse * 1.25 + dx * 0.4;
  return standardLoop * STITCH_GEOMETRY[stitch].loopFactor;
}

/** 毫米转厘米 */
export function mmToCm(mm: number): number {
  return mm / 10;
}

/**
 * 3D 管半径（厘米）。取线径的一半，再按毛绒感略微放大视觉半径
 * （绒毛在 shader 中额外做，这里只给核心纱体）。
 */
export function tubeRadiusCm(diameterMm: number, fuzz: FuzzLevel): number {
  const base = mmToCm(diameterMm) / 2;
  return base * (1 + fuzz * 0.06);
}
