/**
 * 极简响应式 store。
 * - 全量快照（getState）供页面渲染
 * - 按 key 订阅（subscribe），变更时派发事件
 * - 花型编辑走 patchCell 事件，携带精确的 (patternId,row,col)，
 *   2D 与 3D 监听后只重绘/更新对应像素与实例，避免整表重建。
 */

export type StoreKey =
  | 'styles'
  | 'yarns'
  | 'patterns'
  | 'activeStyleId'
  | 'activePatternId'
  | 'activeYarnId'
  | 'selection'
  | 'hydrated';

/** 单元格级补丁：花型网格的最小变更通知 */
export interface CellPatch {
  patternId: string;
  row: number;
  col: number;
}

export type StoreEvent =
  | { type: 'change'; key: StoreKey }
  | { type: 'cell-patch'; patches: CellPatch[] }
  | { type: 'pattern-reset'; patternId: string };

type Listener = (e: StoreEvent) => void;

export class Store<T extends object> {
  private state: T;
  private listeners = new Set<Listener>();

  constructor(initial: T) {
    this.state = initial;
  }

  getState(): Readonly<T> {
    return this.state;
  }

  /** 不可变更新某个 key（浅合并），并派发 change */
  set<K extends keyof T>(key: K, value: T[K]): void {
    this.state = { ...this.state, [key]: value };
    this.emit({ type: 'change', key: key as unknown as StoreKey });
  }

  /** 批量替换整个状态（ hydration 用） */
  replace(next: T): void {
    this.state = next;
    this.emit({ type: 'change', key: 'hydrated' });
  }

  /**
   * 单元格级变更：直接就地修改 PatternCell（网格数据量大，避免不可变复制整张表），
   * 然后派发精确补丁事件。
   */
  patchCells(patternId: string, patches: CellPatch[]): void {
    this.emit({ type: 'cell-patch', patches: patches.map((p) => ({ ...p, patternId })) });
  }

  resetPattern(patternId: string): void {
    this.emit({ type: 'pattern-reset', patternId });
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(e: StoreEvent): void {
    for (const fn of this.listeners) fn(e);
  }
}

// ---------------------------------------------------------------------------
// 应用级状态形状
// ---------------------------------------------------------------------------
import type { GarmentStyle, KnitPattern, Yarn } from './types';

export interface AppState {
  styles: GarmentStyle[];
  yarns: Yarn[];
  patterns: KnitPattern[];
  activeStyleId: string | null;
  activePatternId: string | null;
  activeYarnId: string | null;
  /** 当前在 2D 编辑器选中的格（3D 高亮同一格） */
  selection: { patternId: string; row: number; col: number } | null;
  hydrated: boolean;
}

export function createInitialState(): AppState {
  return {
    styles: [],
    yarns: [],
    patterns: [],
    activeStyleId: null,
    activePatternId: null,
    activeYarnId: null,
    selection: null,
    hydrated: false,
  };
}

export const appStore = new Store<AppState>(createInitialState());
