/**
 * 核心领域模型 —— 整个系统的“唯一真相”类型层。
 * 花型网格 (KnitPattern) 是唯一数据源，2D 针织图与 3D 实例缓冲都由它派生。
 */

// ---------------------------------------------------------------------------
// 针法（针圈）
// ---------------------------------------------------------------------------

/** 基础针法代码。花型网格每一格的 stitch 字段 */
export enum StitchCode {
  /** 下针（正针 / knit） */
  Knit = 1,
  /** 上针（反针 / purl） */
  Purl = 2,
  /** 麻花针 —— 具体交叉方向由 cable 字段描述 */
  Cable = 3,
  /** 镂空（空加针 / lace / yarn-over） */
  Lace = 4,
  /** 提花（颜色由 PatternCell.colorId 决定） */
  Jacquard = 5,
}

/** 麻花交叉方向：左压右 / 右压左 */
export type CableDirection = 'left' | 'right';

/** 麻花标记：Cable 格携带的交叉信息 */
export interface CableMark {
  /** 一股麻花的宽度（针），常见 2、3、4 */
  width: number;
  /** 参与交叉的总针数 = width * 2 */
  direction: CableDirection;
  /** 交叉分组 id：同一组交叉格共享一个 id，渲染时据此配对 */
  groupId: number;
}

/** 花型网格中的一个单元格 */
export interface PatternCell {
  stitch: StitchCode;
  /** 提花色 id（对应 Yarn.id）；非提花时为 null */
  colorId: string | null;
  /** 仅 stitch === Cable 时存在 */
  cable?: CableMark;
}

/** 花型图案（可复用到任意款式的任意衣片上） */
export interface KnitPattern {
  id: string;
  name: string;
  /** 针数（列数，横向） */
  cols: number;
  /** 行数（纵向，row 0 = 织物底边，向上递增） */
  rows: number;
  /** 长度 rows*cols 的扁平格数据，索引 = row * cols + col */
  cells: PatternCell[];
  /** 该花型用到的全部色线 id（含提花配色） */
  colorIds: string[];
  createdAt: number;
  updatedAt: number;
}

// ---------------------------------------------------------------------------
// 毛线
// ---------------------------------------------------------------------------

/** 毛线粗细等级（美规权重，决定默认密度与直径） */
export type YarnWeight =
  | 'lace'      // 蕾丝
  | 'fingering' // 细线
  | 'sport'     // 运动线
  | 'dk'        // 中细
  | 'worsted'   // 中粗
  | 'bulky'     // 粗线
  | 'super-bulky'; // 超粗

/** 毛绒感等级，驱动 3D shader 的绒毛光效与表面噪声 */
export type FuzzLevel = 0 | 1 | 2 | 3;

export interface Yarn {
  id: string;
  name: string;
  /** 粗细 */
  weight: YarnWeight;
  /** 材质（羊毛 / 羊绒 / 棉 / 腈纶 / 混纺……），自由文本 */
  material: string;
  /** 颜色（sRGB hex，如 #8a3b2e） */
  color: string;
  /** 毛绒感 0~3 */
  fuzz: FuzzLevel;
  /** 单股线密度（米/克），用于用量换算；典型 4 股羊毛约 2.0 */
  metersPerGram: number;
  /** 每团克重 */
  gramsPerSkein: number;
  /** 每团米数（派生缓存：metersPerGram * gramsPerSkein） */
  metersPerSkein: number;
  /** 线径（毫米），由粗细给出默认值，可微调；影响 3D 管半径 */
  diameterMm: number;
  note?: string;
}

// ---------------------------------------------------------------------------
// 款式 / 尺码 / 衣片
// ---------------------------------------------------------------------------

export type GarmentKind = 'pullover' | 'cardigan' | 'vest';

export type PanelId = 'front' | 'back' | 'leftSleeve' | 'rightSleeve';

/** 尺码规格：全部以厘米为单位 */
export interface SizeSpec {
  id: string;
  label: string;
  /** 胸围（成衣周长 cm） */
  bustCm: number;
  /** 衣长（肩到下摆 cm） */
  lengthCm: number;
  /** 肩宽 cm */
  shoulderCm: number;
  /** 袖长 cm（背心忽略） */
  sleeveCm: number;
  /** 挂肩（袖窿深 cm） */
  armholeCm: number;
  /** 领宽 cm */
  neckWidthCm: number;
  /** 领深 cm */
  neckDepthCm: number;
}

/**
 * 密度（gauge）：选定毛线 + 针号后，10cm 内的针数与行数。
 * 是连接“厘米尺寸”和“针数网格”的桥梁，也是收缩/拉伸计算的依据。
 */
export interface Gauge {
  /** 10cm 针数 */
  stitchesPer10cm: number;
  /** 10cm 行数 */
  rowsPer10cm: number;
}

/** 一个衣片上的花型铺放方式 */
export interface PanelPatternPlacement {
  patternId: string;
  /** 从衣片第几列开始铺（针） */
  offsetCol: number;
  /** 从衣片第几行开始铺（行） */
  offsetRow: number;
  /** 横向重复次数（1 = 不重复，自动裁切到衣片边界） */
  repeatX: number;
  /** 纵向重复次数 */
  repeatY: number;
}

export interface PanelConfig {
  panel: PanelId;
  /** 底色线 id（未被花型覆盖区域使用） */
  baseYarnId: string;
  /** 花型铺放，可多个；后铺的覆盖先铺的 */
  placements: PanelPatternPlacement[];
}

export interface GarmentStyle {
  id: string;
  name: string;
  kind: GarmentKind;
  /** 各尺码规格 */
  sizes: SizeSpec[];
  /** 当前选中的尺码 id */
  activeSizeId: string;
  /** 编织密度 */
  gauge: Gauge;
  /** 四个衣片的配置（背心仍保留袖片占位但不参与渲染/算量） */
  panels: Record<PanelId, PanelConfig>;
  /** 罗纹下摆/袖口高度（行） */
  ribbingRows: number;
  createdAt: number;
  updatedAt: number;
}

// ---------------------------------------------------------------------------
// 衣片展开网格（由款式 + 尺码 + 密度计算得到的“实际编织网格”）
// ---------------------------------------------------------------------------

/** 衣片每行的针数轮廓（用于加针/减针 shaping） */
export interface PanelRowOutline {
  row: number;
  /** 该行针数 */
  stitches: number;
  /** 该行相对底边的缩进（针，居中收缩） */
  inset: number;
}

/** 展开后的衣片：逐行给出轮廓 + 每个有效格的最终针法 */
export interface ExpandedPanel {
  panel: PanelId;
  /** 总行数 */
  rows: number;
  /** 底边（最大）针数 */
  baseCols: number;
  /** 逐行轮廓，长度 = rows */
  outline: PanelRowOutline[];
  /**
   * 完整矩形网格 cells，rows*baseCols 个；轮廓外的格 stitch 置为 None。
   * 索引 = row * baseCols + col
   */
  cells: ExpandedCell[];
}

/** 轮廓外的空针法标记（独立于 StitchCode，避免占用枚举） */
export const EMPTY_STITCH = 0;
export type EmptyStitch = typeof EMPTY_STITCH;

export interface ExpandedCell {
  /** StitchCode 或 EMPTY_STITCH（轮廓外） */
  stitch: StitchCode | EmptyStitch;
  colorId: string | null;
  cable?: CableMark;
  /** 该行实际列（受 inset 影响后的绝对列），轮廓外格为 -1 */
  col: number;
  row: number;
}

// ---------------------------------------------------------------------------
// 用量核算
// ---------------------------------------------------------------------------

export interface YarnUsage {
  yarnId: string;
  yarnName: string;
  color: string;
  /** 总针数（该色承担的针圈数） */
  stitchCount: number;
  /** 预估用线长度（米） */
  lengthM: number;
  /** 预估重量（克） */
  weightG: number;
  /** 需要购买的整团数（向上取整） */
  skeins: number;
  /** 零头（米）：买整团后剩余的线 */
  leftoverM: number;
}

export interface UsageReport {
  styleId: string;
  sizeLabel: string;
  /** 按色线逐项 */
  items: YarnUsage[];
  /** 总用线长度（米） */
  totalLengthM: number;
  /** 总重量（克） */
  totalWeightG: number;
  /** 总针圈数 */
  totalStitches: number;
  /** 总团数 */
  totalSkeins: number;
}
