import { it, expect } from 'vitest';
import { seedYarns, seedCablePattern, seedFairIslePattern, seedStyles } from '../src/core/seed';
import { expandGarment } from '../src/core/style';
import { computeUsage } from '../src/core/usage';
import { StitchCode } from '../src/core/types';
import { panelAnchors, cellShape } from '../src/core/garment-mesh';
import { buildLoopGeometry, buildMannequinMesh } from '../src/core/loop-geometry';

it('端到端：种子数据 -> 衣片展开 -> 三维锚点/网格 -> 用量核算 全链路', () => {
  const yarns = seedYarns();
  expect(yarns.length).toBeGreaterThanOrEqual(6);
  const cable = seedCablePattern();
  const fair = seedFairIslePattern(yarns);
  expect([...new Set(cable.cells.map((c) => c.stitch))]).toContain(StitchCode.Cable);
  expect(fair.colorIds.length).toBeGreaterThanOrEqual(3);

  const styles = seedStyles(yarns, cable, fair);
  const map = new Map([[cable.id, cable], [fair.id, fair]]);

  for (const style of styles) {
    const size = style.sizes.find((s) => s.id === style.activeSizeId)!;
    const panels = expandGarment(style, map);
    expect(panels.length).toBeGreaterThanOrEqual(2);

    // 三维锚点：每个有效格都有位置/法线/切线
    for (const panel of panels) {
      const anchors = panelAnchors(panel, size, style.gauge);
      expect(anchors).toHaveLength(panel.cells.length);
      for (let i = 0; i < panel.cells.length; i++) {
        if (panel.cells[i].stitch !== 0) {
          expect(anchors[i]).not.toBeNull();
          const a = anchors[i]!;
          expect(Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.z)).toBe(true);
          // 法线单位化
          expect(Math.hypot(a.nx, a.ny, a.nz)).toBeCloseTo(1, 5);
        }
      }
    }

    // 针法形状（收缩/拉伸/起伏）
    const cableShape = cellShape(StitchCode.Cable, style.gauge);
    expect(cableShape.scaleX).toBeLessThan(1);
    expect(cableShape.relief).toBeGreaterThan(0);

    // 用量
    const report = computeUsage(style, panels, yarns);
    expect(report.totalStitches).toBeGreaterThan(0);
    expect(report.items.length).toBeGreaterThan(0);
    expect(report.totalLengthM).toBeGreaterThan(0);
    expect(report.totalSkeins).toBeGreaterThan(0);
  }

  // 单位针圈网格与人台网格可构建且索引合法
  const loop = buildLoopGeometry();
  expect(loop.vertexCount).toBeGreaterThan(0);
  expect(loop.indices.BYTES_PER_ELEMENT).toBe(4); // 32 位索引
  const maxIndex = Math.max(...Array.from(loop.indices));
  expect(maxIndex).toBeLessThan(loop.vertexCount);
  const man = buildMannequinMesh(20, 14, -30, 30);
  expect(man.positions.length).toBeGreaterThan(0);
});
