import { describe, it, expect } from 'vitest';
import { StitchCode, EMPTY_STITCH, type KnitPattern } from '../src/core/types';
import { createPattern, setBasicStitch } from '../src/core/pattern';
import { createStyle, expandGarment, getActiveSize, cmToStitches } from '../src/core/style';
import { loopLengthCm, STITCH_GEOMETRY } from '../src/core/stitch-geometry';

function mapOf(p: KnitPattern[]) {
  return new Map(p.map((x) => [x.id, x]));
}

describe('衣片展开与轮廓', () => {
  it('厘米按密度换算针数', () => {
    const gauge = { stitchesPer10cm: 20, rowsPer10cm: 26 };
    expect(cmToStitches(10, gauge)).toBe(20);
    expect(cmToStitches(5, gauge)).toBe(10);
  });

  it('套头衫展开四个衣片且轮廓外为空、罗纹区为上下针', () => {
    const style = createStyle('s', 'pullover', 'y1', { stitchesPer10cm: 20, rowsPer10cm: 26 });
    const panels = expandGarment(style, mapOf([]));
    expect(panels).toHaveLength(4);
    const front = panels.find((p) => p.panel === 'front')!;
    expect(front.cells.length).toBe(front.rows * front.baseCols);
    // 存在轮廓外格
    expect(front.cells.some((c) => c.stitch === EMPTY_STITCH)).toBe(true);
    // 罗纹第一行是 1x1 上下针交替
    const row0 = front.cells.slice(0, front.baseCols).filter((c) => c.stitch !== EMPTY_STITCH);
    expect(row0[0].stitch).toBe(StitchCode.Knit);
    expect(row0[1].stitch).toBe(StitchCode.Purl);
  });

  it('背心只展开前后两片', () => {
    const style = createStyle('v', 'vest', 'y1');
    const panels = expandGarment(style, mapOf([]));
    expect(panels.map((p) => p.panel).sort()).toEqual(['back', 'front']);
  });

  it('花型铺放把对应针法栅格化到衣片', () => {
    const style = createStyle('s', 'pullover', 'y1', { stitchesPer10cm: 20, rowsPer10cm: 26 });
    const pat = createPattern('p', 3, 3);
    setBasicStitch(pat, 2, 0, StitchCode.Lace); // 花型顶行
    // 放在衣片中部、居中列，避开罗纹区与袖窿/领口轮廓
    style.panels.front.placements = [{ patternId: pat.id, offsetCol: 20, offsetRow: 20, repeatX: 1, repeatY: 1 }];
    const panels = expandGarment(style, mapOf([pat]));
    const front = panels.find((p) => p.panel === 'front')!;
    const target = front.cells[(20 + 2) * front.baseCols + 20];
    expect(target.stitch).toBe(StitchCode.Lace);
  });

  it('袖片从窄到宽有加针轮廓', () => {
    const style = createStyle('s', 'pullover', 'y1', { stitchesPer10cm: 18, rowsPer10cm: 24 });
    const panels = expandGarment(style, mapOf([]));
    const sleeve = panels.find((p) => p.panel === 'leftSleeve')!;
    const first = sleeve.outline[0].stitches;
    const mid = sleeve.outline[Math.floor(sleeve.rows * 0.6)].stitches;
    expect(mid).toBeGreaterThanOrEqual(first);
  });
});

describe('针圈几何与用量基础', () => {
  it('不同针法收缩系数符合预期：麻花横缩、镂空横拉', () => {
    expect(STITCH_GEOMETRY[StitchCode.Cable].shrinkX).toBeLessThan(1);
    expect(STITCH_GEOMETRY[StitchCode.Lace].shrinkX).toBeGreaterThan(1);
    expect(STITCH_GEOMETRY[StitchCode.Purl].relief).toBeLessThan(0);
    expect(STITCH_GEOMETRY[StitchCode.Knit].relief).toBeGreaterThan(0);
  });

  it('单针线长为正且麻花比下针更长', () => {
    const gauge = { stitchesPer10cm: 18, rowsPer10cm: 24 };
    const knit = loopLengthCm(StitchCode.Knit, gauge);
    const cable = loopLengthCm(StitchCode.Cable, gauge);
    expect(knit).toBeGreaterThan(0);
    expect(cable).toBeGreaterThan(knit);
  });

  it('尺码切换改变衣片针数', () => {
    const style = createStyle('s', 'pullover', 'y1', { stitchesPer10cm: 18, rowsPer10cm: 24 });
    const m = getActiveSize(style);
    style.activeSizeId = style.sizes.find((s) => s.label === 'L')!.id;
    const l = getActiveSize(style);
    expect(l.bustCm).toBeGreaterThan(m.bustCm);
    const panelsL = expandGarment(style, mapOf([]));
    style.activeSizeId = style.sizes.find((s) => s.label === 'S')!.id;
    const panelsS = expandGarment(style, mapOf([]));
    const frontL = panelsL.find((p) => p.panel === 'front')!.baseCols;
    const frontS = panelsS.find((p) => p.panel === 'front')!.baseCols;
    expect(frontL).toBeGreaterThan(frontS);
  });
});
