/**
 * 内置种子数据：毛线库 + 两个花型（麻花 / 费尔岛提花）+ 两件测试款式。
 * 首次启动写入 IndexedDB。
 */
import { StitchCode, type GarmentStyle, type KnitPattern, type Yarn } from './types';
import { createYarn } from './yarn';
import { applyCable, createPattern, fillRect, setBasicStitch, setJacquard } from './pattern';
import { createStyle } from './style';

// ---------------------------------------------------------------------------
// 毛线库
// ---------------------------------------------------------------------------
export function seedYarns(): Yarn[] {
  return [
    createYarn({ name: '米白羊毛中粗', weight: 'worsted', material: '美丽诺羊毛', color: '#e7ddc9', fuzz: 2, metersPerGram: 2.0, gramsPerSkein: 50 }),
    createYarn({ name: '焦糖棕羊毛', weight: 'worsted', material: '美丽诺羊毛', color: '#9c5a2c', fuzz: 2, metersPerGram: 2.0, gramsPerSkein: 50 }),
    createYarn({ name: '墨绿羊绒', weight: 'dk', material: '羊绒', color: '#2f5d50', fuzz: 3, metersPerGram: 2.4, gramsPerSkein: 40 }),
    createYarn({ name: '酒红羊毛', weight: 'dk', material: '羊毛', color: '#7d2e35', fuzz: 1, metersPerGram: 2.2, gramsPerSkein: 50 }),
    createYarn({ name: '藏青腈纶', weight: 'worsted', material: '腈纶', color: '#24344f', fuzz: 0, metersPerGram: 2.6, gramsPerSkein: 60 }),
    createYarn({ name: '奶油棉线', weight: 'sport', material: '纯棉', color: '#f2ead8', fuzz: 0, metersPerGram: 3.2, gramsPerSkein: 50 }),
    createYarn({ name: '砖红羊毛', weight: 'dk', material: '羊毛', color: '#b3503a', fuzz: 1, metersPerGram: 2.2, gramsPerSkein: 50 }),
  ];
}

// ---------------------------------------------------------------------------
// 麻花花型（阿兰风格）：两侧 4 针麻花 + 上针分隔 + 镂空小眼
// ---------------------------------------------------------------------------
export function seedCablePattern(): KnitPattern {
  const cols = 24;
  const rows = 36;
  const p = createPattern('经典阿兰麻花', cols, rows);

  // 上针背景分隔带（第 6、17 列整列上针）
  for (let r = 0; r < rows; r++) {
    setBasicStitch(p, r, 6, StitchCode.Purl);
    setBasicStitch(p, r, 17, StitchCode.Purl);
  }

  // 左麻花：列 1-4（4针两股，每 8 行做一次交叉）
  for (let start = 2; start + 5 < rows; start += 8) {
    applyCable(p, start, start + 3, 1, 4, start % 16 === 2 ? 'left' : 'right');
  }
  // 右麻花：列 19-22
  for (let start = 4; start + 5 < rows; start += 8) {
    applyCable(p, start, start + 3, 19, 22, start % 16 === 4 ? 'right' : 'left');
  }

  // 中央镂空菱形小眼（列 10-13 区域）
  for (let r = 4; r < rows - 2; r += 6) {
    const c = 11 + (r % 12 === 4 ? 0 : 2);
    setBasicStitch(p, r, c, StitchCode.Lace);
    setBasicStitch(p, r + 1, c, StitchCode.Lace);
  }
  return p;
}

// ---------------------------------------------------------------------------
// 费尔岛提花花型：多色横向条带 + 菱形与十字纹样
// ---------------------------------------------------------------------------
export function seedFairIslePattern(yarns: Yarn[]): KnitPattern {
  const cols = 32;
  const rows = 28;
  const p = createPattern('费尔岛几何提花', cols, rows);
  const cream = yarns[5].id; // 奶油底
  const navy = yarns[4].id;  // 藏青
  const wine = yarns[3].id;  // 酒红
  const brick = yarns[6].id; // 砖红

  // 整底奶油色提花
  fillRect(p, 0, rows - 1, 0, cols - 1, StitchCode.Jacquard, cream);

  // 横向色带
  const band = (r0: number, r1: number, color: string) =>
    fillRect(p, r0, r1, 0, cols - 1, StitchCode.Jacquard, color);
  band(2, 3, navy);
  band(6, 7, wine);
  band(20, 21, wine);
  band(24, 25, navy);

  // 菱形纹样（藏青）位于中段
  for (let r = 9; r <= 18; r++) {
    const t = Math.abs(r - 13) / 4; // 0 在中间
    const half = Math.round((1 - t) * 7);
    for (let c = 16 - half; c <= 16 + half; c++) {
      if (c >= 0 && c < cols) setJacquard(p, r, c, navy);
    }
  }
  // 菱形内砖红十字
  for (let r = 11; r <= 15; r++) {
    setJacquard(p, r, 16, brick);
    setJacquard(p, 13, r === 13 ? 16 : r, brick);
  }
  setJacquard(p, 12, 15, brick);
  setJacquard(p, 12, 17, brick);
  setJacquard(p, 14, 15, brick);
  setJacquard(p, 14, 17, brick);

  // 上下边小十字点缀（酒红）
  for (let c = 2; c < cols; c += 4) {
    setJacquard(p, 0, c, wine);
    setJacquard(p, 1, c, wine);
    setJacquard(p, rows - 2, c, wine);
    setJacquard(p, rows - 1, c, wine);
  }
  return p;
}

// ---------------------------------------------------------------------------
// 两件测试款式
// ---------------------------------------------------------------------------
export function seedStyles(yarns: Yarn[], cablePat: KnitPattern, fairPat: KnitPattern): GarmentStyle[] {
  const cream = yarns[0].id;
  const navy = yarns[4].id;

  // 1. 麻花套头衫
  const pullover = createStyle('阿兰麻花套头衫', 'pullover', cream, {
    stitchesPer10cm: 18,
    rowsPer10cm: 24,
  });
  pullover.panels.front.placements = [
    { patternId: cablePat.id, offsetCol: 2, offsetRow: 10, repeatX: 2, repeatY: 1 },
  ];
  pullover.panels.back.placements = [
    { patternId: cablePat.id, offsetCol: 2, offsetRow: 10, repeatX: 2, repeatY: 1 },
  ];
  pullover.panels.leftSleeve.baseYarnId = cream;
  pullover.panels.rightSleeve.baseYarnId = cream;

  // 2. 费尔岛提花开衫
  const cardigan = createStyle('费尔岛提花开衫', 'cardigan', navy, {
    stitchesPer10cm: 22,
    rowsPer10cm: 28,
  });
  cardigan.panels.front.placements = [
    { patternId: fairPat.id, offsetCol: 1, offsetRow: 12, repeatX: 1, repeatY: 1 },
  ];
  cardigan.panels.back.placements = [
    { patternId: fairPat.id, offsetCol: 1, offsetRow: 12, repeatX: 1, repeatY: 2 },
  ];
  return [pullover, cardigan];
}
