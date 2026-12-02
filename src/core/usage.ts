/**
 * 用量核算。
 * 遍历展开后的全部衣片，把每个针圈归到一根色线，
 * 用 stitch-geometry 的单针线长累计长度，再换算克重与整团数。
 */
import type {
  ExpandedPanel,
  GarmentStyle,
  UsageReport,
  Yarn,
  YarnUsage,
} from './types';
import { EMPTY_STITCH } from './types';
import { loopLengthCm } from './stitch-geometry';
import { getActiveSize } from './style';
import { round2, ceilTo } from './utils';

/** 损耗系数（接线头、样片、容错），10% */
const WASTE_FACTOR = 1.1;

interface Bucket {
  yarnId: string;
  stitchCount: number;
  lengthCm: number;
}

export function computeUsage(
  style: GarmentStyle,
  panels: ExpandedPanel[],
  yarns: Yarn[],
): UsageReport {
  const yarnMap = new Map(yarns.map((y) => [y.id, y]));
  const buckets = new Map<string, Bucket>();

  const ensure = (yarnId: string): Bucket => {
    let b = buckets.get(yarnId);
    if (!b) {
      b = { yarnId, stitchCount: 0, lengthCm: 0 };
      buckets.set(yarnId, b);
    }
    return b;
  };

  for (const panel of panels) {
    const baseYarnId = style.panels[panel.panel].baseYarnId;
    for (const cell of panel.cells) {
      if (cell.stitch === EMPTY_STITCH) continue;
      // 提花用各自颜色线；其余用衣片底色线
      const yarnId = cell.colorId ?? baseYarnId;
      const bucket = ensure(yarnId);
      bucket.stitchCount += 1;
      bucket.lengthCm += loopLengthCm(cell.stitch, style.gauge);
    }
  }

  const items: YarnUsage[] = [];
  let totalLengthM = 0;
  let totalWeightG = 0;
  let totalStitches = 0;
  let totalSkeins = 0;

  for (const bucket of buckets.values()) {
    const yarn = yarnMap.get(bucket.yarnId);
    // 毛线被删等兜底：仍给出针数，长度按中性密度估算
    const lengthM = round2((bucket.lengthCm / 100) * WASTE_FACTOR);
    const weightG = yarn ? round2(lengthM / yarn.metersPerGram) : 0;
    const skeins = yarn ? Math.max(1, Math.ceil(lengthM / yarn.metersPerSkein)) : 0;
    const boughtM = yarn ? skeins * yarn.metersPerSkein : 0;
    items.push({
      yarnId: bucket.yarnId,
      yarnName: yarn?.name ?? '（已删除的毛线）',
      color: yarn?.color ?? '#999999',
      stitchCount: bucket.stitchCount,
      lengthM,
      weightG,
      skeins,
      leftoverM: round2(boughtM - lengthM),
    });
    totalLengthM += lengthM;
    totalWeightG += weightG;
    totalStitches += bucket.stitchCount;
    totalSkeins += skeins;
  }

  // 按用量从大到小排序
  items.sort((a, b) => b.lengthM - a.lengthM);

  return {
    styleId: style.id,
    sizeLabel: getActiveSize(style).label,
    items,
    totalLengthM: round2(totalLengthM),
    totalWeightG: round2(totalWeightG),
    totalStitches,
    totalSkeins,
  };
}

/** 仅做团数取整展示的工具（预留：按自定义每团米数） */
export function skeinsFor(lengthM: number, metersPerSkein: number): number {
  return Math.max(1, Math.ceil(ceilTo(lengthM, metersPerSkein) / metersPerSkein));
}
