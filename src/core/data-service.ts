/**
 * 数据服务：把内存 store 与 IndexedDB 串联。
 * 启动时 hydrate；所有写操作“先改内存，再异步落库”，DB 异常不阻塞编辑。
 */
import { appStore } from './store';
import { knitDb } from './db';
import type { GarmentStyle, KnitPattern, Yarn } from './types';
import { seedCablePattern, seedFairIslePattern, seedStyles, seedYarns } from './seed';
import { uid } from './utils';

export async function hydrate(): Promise<void> {
  await knitDb.open();
  const [yarns, patterns, styles] = await Promise.all([
    knitDb.getAll<Yarn>('yarns'),
    knitDb.getAll<KnitPattern>('patterns'),
    knitDb.getAll<GarmentStyle>('styles'),
  ]);

  if (yarns.length === 0 && patterns.length === 0 && styles.length === 0) {
    await seedAndSave();
    return;
  }

  appStore.replace({
    ...appStore.getState(),
    yarns,
    patterns,
    styles,
    activeStyleId: styles[0]?.id ?? null,
    activePatternId: patterns[0]?.id ?? null,
    activeYarnId: yarns[0]?.id ?? null,
    hydrated: true,
  });
}

async function seedAndSave(): Promise<void> {
  const yarns = seedYarns();
  const cable = seedCablePattern();
  const fair = seedFairIslePattern(yarns);
  const patterns = [cable, fair];
  const styles = seedStyles(yarns, cable, fair);
  await Promise.all([
    knitDb.bulkPut('yarns', yarns),
    knitDb.bulkPut('patterns', patterns),
    knitDb.bulkPut('styles', styles),
  ]);
  appStore.replace({
    ...appStore.getState(),
    yarns,
    patterns,
    styles,
    activeStyleId: styles[0].id,
    activePatternId: patterns[0].id,
    activeYarnId: yarns[0].id,
    hydrated: true,
  });
}

// --- 毛线 ---
export function saveYarn(yarn: Yarn): void {
  const state = appStore.getState();
  const exists = state.yarns.some((y) => y.id === yarn.id);
  const yarns = exists ? state.yarns.map((y) => (y.id === yarn.id ? yarn : y)) : [...state.yarns, yarn];
  appStore.set('yarns', yarns);
  void knitDb.put('yarns', yarn);
}

export function deleteYarn(id: string): void {
  appStore.set('yarns', appStore.getState().yarns.filter((y) => y.id !== id));
  void knitDb.delete('yarns', id);
}

// --- 花型 ---
export function savePattern(pattern: KnitPattern): void {
  const state = appStore.getState();
  const exists = state.patterns.some((p) => p.id === pattern.id);
  const patterns = exists
    ? state.patterns.map((p) => (p.id === pattern.id ? pattern : p))
    : [...state.patterns, pattern];
  appStore.set('patterns', patterns);
  void knitDb.put('patterns', pattern);
}

export function deletePattern(id: string): void {
  appStore.set('patterns', appStore.getState().patterns.filter((p) => p.id !== id));
  void knitDb.delete('patterns', id);
}

/** 单元格编辑：就地改数据 + 派发补丁事件 + 防抖落库 */
export function persistPatternSoon(pattern: KnitPattern): void {
  schedulePersist(pattern);
}

const persistTimers = new Map<string, ReturnType<typeof setTimeout>>();
function schedulePersist(pattern: KnitPattern): void {
  const existing = persistTimers.get(pattern.id);
  if (existing) clearTimeout(existing);
  persistTimers.set(
    pattern.id,
    setTimeout(() => {
      void knitDb.put('patterns', pattern);
      persistTimers.delete(pattern.id);
    }, 400),
  );
}

// --- 款式 ---
export function saveStyle(style: GarmentStyle): void {
  const state = appStore.getState();
  const exists = state.styles.some((s) => s.id === style.id);
  const styles = exists ? state.styles.map((s) => (s.id === style.id ? style : s)) : [...state.styles, style];
  appStore.set('styles', styles);
  void knitDb.put('styles', style);
}

export function deleteStyle(id: string): void {
  appStore.set('styles', appStore.getState().styles.filter((s) => s.id !== id));
  void knitDb.delete('styles', id);
}

export function newId(prefix: string): string {
  return uid(prefix);
}
