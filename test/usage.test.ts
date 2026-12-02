import { describe, it, expect } from 'vitest';
import { createYarn } from '../src/core/yarn';
import { createStyle, expandGarment } from '../src/core/style';
import { computeUsage } from '../src/core/usage';
import { createPattern, setJacquard } from '../src/core/pattern';

describe('用量核算', () => {
  it('纯色款式按底色线汇总，团数向上取整', () => {
    const yarn = createYarn({ name: '测试线', color: '#abcdef', metersPerGram: 2, gramsPerSkein: 50 });
    const style = createStyle('s', 'pullover', yarn.id, { stitchesPer10cm: 18, rowsPer10cm: 24 });
    const panels = expandGarment(style, new Map());
    const report = computeUsage(style, panels, [yarn]);

    expect(report.items).toHaveLength(1);
    const item = report.items[0];
    expect(item.yarnId).toBe(yarn.id);
    expect(item.stitchCount).toBe(report.totalStitches);
    expect(item.lengthM).toBeGreaterThan(0);
    expect(item.skeins).toBeGreaterThanOrEqual(Math.ceil(item.lengthM / yarn.metersPerSkein));
    expect(item.leftoverM).toBeGreaterThanOrEqual(0);
    expect(report.totalSkeins).toBe(item.skeins);
  });

  it('提花色线单独成项，针数按颜色分摊', () => {
    const base = createYarn({ name: '底线', color: '#111111' });
    const accent = createYarn({ name: '花色', color: '#cc3333' });
    const style = createStyle('s', 'vest', base.id, { stitchesPer10cm: 20, rowsPer10cm: 26 });
    const pat = createPattern('p', 4, 4);
    for (let r = 0; r < 4; r++) setJacquard(pat, r, 0, accent.id);
    // 居中列、罗纹区之上，保证落在轮廓内
    style.panels.front.placements = [{ patternId: pat.id, offsetCol: 20, offsetRow: 20, repeatX: 1, repeatY: 1 }];

    const panels = expandGarment(style, new Map([[pat.id, pat]]));
    const report = computeUsage(style, panels, [base, accent]);
    const accentItem = report.items.find((i) => i.yarnId === accent.id);
    expect(accentItem).toBeDefined();
    expect(accentItem!.stitchCount).toBeGreaterThan(0);
    // 总针数 = 各色针数之和
    const sum = report.items.reduce((acc, i) => acc + i.stitchCount, 0);
    expect(sum).toBe(report.totalStitches);
  });
});
