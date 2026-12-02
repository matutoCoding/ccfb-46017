import { describe, it, expect } from 'vitest';
import { StitchCode } from '../src/core/types';
import {
  applyCable,
  countStitches,
  createPattern,
  getCell,
  resizePattern,
  setBasicStitch,
  setJacquard,
} from '../src/core/pattern';

describe('花型操作', () => {
  it('创建空白花型默认全下针', () => {
    const p = createPattern('t', 4, 3);
    expect(p.cells).toHaveLength(12);
    expect(p.cells.every((c) => c.stitch === StitchCode.Knit)).toBe(true);
  });

  it('设置上针/镂空并统计', () => {
    const p = createPattern('t', 3, 3);
    setBasicStitch(p, 0, 0, StitchCode.Purl);
    setBasicStitch(p, 1, 1, StitchCode.Lace);
    const counts = countStitches(p);
    expect(counts[StitchCode.Purl]).toBe(1);
    expect(counts[StitchCode.Lace]).toBe(1);
    expect(counts[StitchCode.Knit]).toBe(7);
  });

  it('提花记录颜色并维护 colorIds', () => {
    const p = createPattern('t', 2, 2);
    setJacquard(p, 0, 0, 'y1');
    setJacquard(p, 1, 1, 'y2');
    expect(getCell(p, 0, 0).colorId).toBe('y1');
    expect(p.colorIds).toEqual(['y1', 'y2']);
  });

  it('麻花要求偶数宽度，且同组格带相同 groupId', () => {
    const p = createPattern('t', 6, 4);
    expect(() => applyCable(p, 0, 2, 0, 2, 'left')).toThrow();
    applyCable(p, 0, 2, 0, 3, 'left'); // 4 针
    const a = getCell(p, 0, 0);
    const b = getCell(p, 0, 3);
    expect(a.stitch).toBe(StitchCode.Cable);
    expect(a.cable?.width).toBe(2);
    expect(a.cable?.groupId).toBe(b.cable?.groupId);
    expect(getCell(p, 0, 0).cable?.direction).toBe('left');
  });

  it('调整尺寸保留重叠区域', () => {
    const p = createPattern('t', 4, 4);
    setBasicStitch(p, 0, 0, StitchCode.Purl);
    const bigger = resizePattern(p, 6, 6);
    expect(bigger.cells).toHaveLength(36);
    expect(getCell(bigger, 0, 0).stitch).toBe(StitchCode.Purl);
    expect(getCell(bigger, 5, 5).stitch).toBe(StitchCode.Knit);
  });
});
