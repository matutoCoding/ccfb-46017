/** 毛线工厂与预设 */
import type { FuzzLevel, Yarn, YarnWeight } from './types';
import { WEIGHT_PROFILES } from './stitch-geometry';
import { uid, round2 } from './utils';

export function createYarn(partial: Partial<Yarn> & { name: string; color: string }): Yarn {
  const weight: YarnWeight = partial.weight ?? 'worsted';
  const profile = WEIGHT_PROFILES[weight];
  const gramsPerSkein = partial.gramsPerSkein ?? 50;
  const metersPerGram = partial.metersPerGram ?? 2.0;
  return {
    id: partial.id ?? uid('yarn'),
    name: partial.name,
    weight,
    material: partial.material ?? '羊毛',
    color: partial.color,
    fuzz: partial.fuzz ?? 1,
    metersPerGram,
    gramsPerSkein,
    metersPerSkein: round2(metersPerGram * gramsPerSkein),
    diameterMm: partial.diameterMm ?? profile.diameterMm,
    note: partial.note,
  };
}

/** 切换粗细时同步默认线径与密度（返回新线径） */
export function applyWeight(yarn: Yarn, weight: YarnWeight): number {
  yarn.weight = weight;
  yarn.diameterMm = WEIGHT_PROFILES[weight].diameterMm;
  return yarn.diameterMm;
}

export const FUZZ_OPTIONS: { value: FuzzLevel; label: string }[] = [
  { value: 0, label: '光滑' },
  { value: 1, label: '微绒' },
  { value: 2, label: '毛绒' },
  { value: 3, label: '长毛' },
];
