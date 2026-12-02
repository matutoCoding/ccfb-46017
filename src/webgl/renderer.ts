/**
 * WebGL2 渲染器。
 *
 * 性能策略（整件毛衣 30fps 的关键）：
 * 1. 针圈单位网格只建一次 VBO；每个针圈是一个实例，全部衣片合并到一次 instanced draw。
 * 2. 实例数据（模型矩阵/颜色/参数）常驻 GPU；编辑一针只对该实例的字节区间 bufferSubData，
 *    不重建缓冲、不重新上传全部针圈。
 * 3. 人台独立一个静态网格。
 */
import {
  EMPTY_STITCH,
  type ExpandedPanel,
  type GarmentStyle,
  type StitchCode,
  type Yarn,
} from '../core/types';
import { buildLoopGeometry, buildMannequinMesh, type LoopGeometry } from '../core/loop-geometry';
import { cellShape, panelAnchors, mannequinDims, type Anchor } from '../core/garment-mesh';
import { hexToLinearRgb } from '../core/utils';
import {
  composeInstance,
  mat4LookAt,
  mat4Perspective,
  type Mat4,
} from './mat4';
import { LOOP_FRAG, LOOP_VERT, MANNEQUIN_FRAG, MANNEQUIN_VERT } from './shaders';

const INSTANCE_FLOATS = 16 + 3 + 4; // mat4 + color + params = 23
const MAX_INSTANCES = 60000;

interface InstanceRecord {
  panelIndex: number;
  cellIndex: number;
  slot: number; // 在实例缓冲中的槽位
}

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error('着色器编译失败: ' + log);
  }
  return sh;
}

function link(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const program = gl.createProgram()!;
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error('着色器链接失败: ' + gl.getProgramInfoLog(program));
  }
  return program;
}

export interface RendererOptions {
  onFps?: (fps: number) => void;
}

export class KnitRenderer {
  private gl: WebGL2RenderingContext;
  private loopProgram: WebGLProgram;
  private manProgram: WebGLProgram;
  private loopGeo: LoopGeometry;
  private instanceBuffer: WebGLBuffer;
  private instanceData: Float32Array;
  private records: InstanceRecord[] = [];
  private vao: WebGLVertexArrayObject;
  private manVao: WebGLVertexArrayObject | null = null;
  private manIndexCount = 0;
  private instanceCount = 0;
  private capacity = MAX_INSTANCES;

  private style: GarmentStyle | null = null;
  private panels: ExpandedPanel[] = [];
  private anchors: (Anchor | null)[][] = [];
  private yarnMap = new Map<string, Yarn>();
  private highlight = new Set<string>(); // "panelIndex:cellIndex"

  // 相机
  private azimuth = 0.5;
  private elevation = 0.18;
  private distance = 130;
  private target: [number, number, number] = [0, 0, 0];

  private onFps?: (fps: number) => void;
  private running = false;
  private rafId = 0;
  private lastFpsTime = 0;
  private fpsFrames = 0;

  constructor(private canvas: HTMLCanvasElement, opts: RendererOptions = {}) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
    if (!gl) throw new Error('当前浏览器不支持 WebGL2');
    this.gl = gl;
    // 针圈单位网格使用 32 位索引，避免大尺码针圈数超 65535 溢出
    const intIndexExt = gl.getExtension('OES_element_index_uint');
    if (!intIndexExt) throw new Error('当前设备不支持 32 位网格索引（OES_element_index_uint）');
    this.onFps = opts.onFps;
    this.loopProgram = link(gl, LOOP_VERT, LOOP_FRAG);
    this.manProgram = link(gl, MANNEQUIN_VERT, MANNEQUIN_FRAG);
    this.loopGeo = buildLoopGeometry();
    this.instanceData = new Float32Array(this.capacity * INSTANCE_FLOATS);
    this.instanceBuffer = gl.createBuffer()!;
    this.vao = this.buildLoopVao();
    this.setupMannequin();
  }

  private buildLoopVao(): WebGLVertexArrayObject {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);

    // 单位针圈网格
    const posBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.loopGeo.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    const normBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.loopGeo.normals, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

    const mixBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, mixBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.loopGeo.pathMix, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0);

    // 实例缓冲（动态绘制）
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.instanceData.byteLength, gl.DYNAMIC_DRAW);
    const stride = INSTANCE_FLOATS * 4;
    // mat4: location 3,4,5,6
    for (let i = 0; i < 4; i++) {
      const loc = 3 + i;
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, stride, i * 16);
      gl.vertexAttribDivisor(loc, 1);
    }
    // color location 7
    gl.enableVertexAttribArray(7);
    gl.vertexAttribPointer(7, 3, gl.FLOAT, false, stride, 16 * 4);
    gl.vertexAttribDivisor(7, 1);
    // params location 8
    gl.enableVertexAttribArray(8);
    gl.vertexAttribPointer(8, 4, gl.FLOAT, false, stride, (16 + 3) * 4);
    gl.vertexAttribDivisor(8, 1);

    const indexBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.loopGeo.indices, gl.STATIC_DRAW);

    gl.bindVertexArray(null);
    return vao;
  }

  private setupMannequin(): void {
    const gl = this.gl;
    if (!this.style) return;
    const size = this.style.sizes.find((s) => s.id === this.style!.activeSizeId) ?? this.style.sizes[0];
    const d = mannequinDims(size);
    const mesh = buildMannequinMesh(d.a, d.b, d.yBottom - 2, d.yTop + 6);
    this.manIndexCount = mesh.indices.length;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const pb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, pb);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const nb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, nb);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.manVao = vao;
  }

  /** 更新衣片数据引用（局部同步前调用，锚点/格数据随之刷新） */
  setPanels(style: GarmentStyle, panels: ExpandedPanel[], yarns: Yarn[]): void {
    this.style = style;
    this.panels = panels;
    this.yarnMap = new Map(yarns.map((y) => [y.id, y]));
    this.anchors = panels.map((p) =>
      panelAnchors(
        p,
        style.sizes.find((s) => s.id === style.activeSizeId) ?? style.sizes[0],
        style.gauge,
      ),
    );
  }

  /** 全量（重新）构建实例数据：换款式/尺码/毛线时调用 */
  setGarment(style: GarmentStyle, panels: ExpandedPanel[], yarns: Yarn[]): void {    this.style = style;
    this.panels = panels;
    this.yarnMap = new Map(yarns.map((y) => [y.id, y]));
    this.anchors = panels.map((p) => panelAnchors(p, style.sizes.find((s) => s.id === style.activeSizeId) ?? style.sizes[0], style.gauge));
    this.records = [];
    this.instanceCount = 0;
    this.setupMannequin();

    for (let pi = 0; pi < panels.length; pi++) {
      const panel = panels[pi];
      for (let ci = 0; ci < panel.cells.length; ci++) {
        if (panel.cells[ci].stitch === EMPTY_STITCH) continue;
        const slot = this.instanceCount++;
        if (slot >= this.capacity) break;
        this.records.push({ panelIndex: pi, cellIndex: ci, slot });
        this.writeInstance(slot, pi, ci);
      }
    }
    this.uploadRange(0, this.instanceCount);
  }

  /** 找到某衣片某格对应的实例槽位（无则 -1） */
  private findSlot(panelIndex: number, cellIndex: number): number {
    // records 按 panel/cell 顺序写入，可用线性定位 + 缓存；针圈规模下做映射表
    const key = panelIndex * 1000000 + cellIndex;
    let lo = 0;
    let hi = this.records.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const rk = this.records[mid].panelIndex * 1000000 + this.records[mid].cellIndex;
      if (rk === key) return this.records[mid].slot;
      if (rk < key) lo = mid + 1;
      else hi = mid - 1;
    }
    return -1;
  }

  /** 局部更新若干格（编辑一针两边同步的 3D 侧入口） */
  updateCells(panelIndex: number, cellIndexes: number[]): void {
    let first = Infinity;
    let last = -1;
    for (const ci of cellIndexes) {
      const slot = this.findSlot(panelIndex, ci);
      if (slot < 0) continue;
      this.writeInstance(slot, panelIndex, ci);
      first = Math.min(first, slot);
      last = Math.max(last, slot);
    }
    if (last >= 0) this.uploadRange(first, last - first + 1);
  }

  /** 高亮指定格（2D 选中联动） */
  setHighlight(keys: { panelIndex: number; cellIndex: number }[]): void {
    this.highlight = new Set(keys.map((k) => `${k.panelIndex}:${k.cellIndex}`));
    for (const k of keys) {
      const slot = this.findSlot(k.panelIndex, k.cellIndex);
      if (slot >= 0) this.writeInstance(slot, k.panelIndex, k.cellIndex);
    }
    if (keys.length) this.uploadRange(0, this.instanceCount);
  }

  private writeInstance(slot: number, panelIndex: number, cellIndex: number): void {
    const panel = this.panels[panelIndex];
    const cell = panel.cells[cellIndex];
    const anchor = this.anchors[panelIndex]?.[cellIndex];
    if (!anchor || !this.style) return;

    const baseYarnId = this.style.panels[panel.panel].baseYarnId;
    const yarn = this.yarnMap.get(cell.colorId ?? baseYarnId);
    const color = hexToLinearRgb(yarn?.color ?? '#c8b8a0');
    const fuzz = yarn?.fuzz ?? 1;
    const shape = cellShape(cell.stitch, this.style.gauge);

    const { dx, dy } = (() => {
      const g = this.style.gauge;
      return { dx: 10 / g.stitchesPer10cm, dy: 10 / g.rowsPer10cm };
    })();

    // 麻花交叉：同组格按方向与左右股做横向/法线位移，形成交叉起伏
    let extraX = 0;
    let extraZ = 0;
    if (cell.stitch === (3 as StitchCode) && cell.cable) {
      const strand = cell.cable.width;
      const within = cell.col % (strand * 2);
      const isLeftStrand = within < strand;
      const cross = (cell.cable.direction === 'left' ? 1 : -1);
      // 一股压上（+z 拱起并向中间偏移），另一股压下
      const over = (isLeftStrand && cell.cable.direction === 'left') || (!isLeftStrand && cell.cable.direction === 'right');
      extraX = cross * (isLeftStrand ? 1 : -1) * dx * 0.18;
      extraZ = over ? dx * 0.55 : -dx * 0.2;
    }

    const sx = dx * shape.scaleX;
    const sy = dy * shape.scaleY;
    const sz = sx * 0.9;

    const base = slot * INSTANCE_FLOATS;
    const m = new Float32Array(this.instanceData.buffer, base * 4, 16);
    composeInstance(
      m as Mat4,
      anchor.x + anchor.tx * extraX,
      anchor.y + anchor.ty * extraX,
      anchor.z + anchor.nz * extraZ,
      anchor.tx, anchor.ty, anchor.tz,
      anchor.nx, anchor.ny, anchor.nz,
      sx, sy, sz,
    );
    this.instanceData.set(m, base);
    this.instanceData[base + 16] = color[0];
    this.instanceData[base + 17] = color[1];
    this.instanceData[base + 18] = color[2];
    this.instanceData[base + 19] = shape.relief;
    this.instanceData[base + 20] = fuzz;
    this.instanceData[base + 21] = cell.stitch;
    this.instanceData[base + 22] = this.highlight.has(`${panelIndex}:${cellIndex}`) ? 1 : 0;
  }

  private uploadRange(startSlot: number, count: number): void {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceBuffer);
    const byteOffset = startSlot * INSTANCE_FLOATS * 4;
    const view = this.instanceData.subarray(startSlot * INSTANCE_FLOATS, (startSlot + count) * INSTANCE_FLOATS);
    gl.bufferSubData(gl.ARRAY_BUFFER, byteOffset, view);
  }

  // --- 相机控制 ---
  orbit(dAzimuth: number, dElevation: number): void {
    this.azimuth += dAzimuth;
    this.elevation = Math.max(-1.2, Math.min(1.2, this.elevation + dElevation));
  }
  zoom(delta: number): void {
    this.distance = Math.max(40, Math.min(260, this.distance + delta));
  }
  resetView(): void {
    this.azimuth = 0.5;
    this.elevation = 0.18;
    this.distance = 130;
  }

  private renderFrame = (now: number): void => {
    if (!this.running) return;
    const gl = this.gl;
    const aspect = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(this.canvas.clientWidth * dpr);
    const h = Math.floor(this.canvas.clientHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0.07, 0.075, 0.09, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const eye: [number, number, number] = [
      this.target[0] + this.distance * Math.cos(this.elevation) * Math.sin(this.azimuth),
      this.target[1] + this.distance * Math.sin(this.elevation),
      this.target[2] + this.distance * Math.cos(this.elevation) * Math.cos(this.azimuth),
    ];
    const view = mat4LookAt(eye, this.target, [0, 1, 0]);
    const proj = mat4Perspective((45 * Math.PI) / 180, aspect, 1, 1000);

    // 人台
    if (this.manVao) {
      gl.useProgram(this.manProgram);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.manProgram, 'uView'), false, view);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.manProgram, 'uProj'), false, proj);
      gl.uniform3f(gl.getUniformLocation(this.manProgram, 'uLightDir'), 0.4, 0.8, 0.6);
      gl.uniform3f(gl.getUniformLocation(this.manProgram, 'uColor'), 0.32, 0.3, 0.34);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(this.manVao);
      gl.drawElements(gl.TRIANGLES, this.manIndexCount, gl.UNSIGNED_SHORT, 0);
      gl.disable(gl.BLEND);
    }

    // 针圈实例（一次 draw call）
    gl.useProgram(this.loopProgram);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.loopProgram, 'uView'), false, view);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.loopProgram, 'uProj'), false, proj);
    gl.uniform3f(gl.getUniformLocation(this.loopProgram, 'uLightDir'), 0.4, 0.8, 0.6);
    gl.uniform3f(gl.getUniformLocation(this.loopProgram, 'uViewPos'), eye[0], eye[1], eye[2]);
    gl.bindVertexArray(this.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, this.loopGeo.indexCount, gl.UNSIGNED_INT, 0, this.instanceCount);
    gl.bindVertexArray(null);

    // FPS
    this.fpsFrames++;
    if (now - this.lastFpsTime >= 500) {
      const fps = (this.fpsFrames * 1000) / (now - this.lastFpsTime);
      this.onFps?.(Math.round(fps));
      this.lastFpsTime = now;
      this.fpsFrames = 0;
    }
    this.rafId = requestAnimationFrame(this.renderFrame);
  };

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastFpsTime = performance.now();
    this.rafId = requestAnimationFrame(this.renderFrame);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  dispose(): void {
    this.stop();
    const gl = this.gl;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  /** 供外部读取实例数（性能面板） */
  getInstanceCount(): number {
    return this.instanceCount;
  }
}

/** 轨道相机指针交互绑定 */
export function attachOrbitControls(canvas: HTMLCanvasElement, renderer: KnitRenderer): () => void {
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  const down = (e: PointerEvent) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (!dragging) return;
    renderer.orbit((e.clientX - lastX) * 0.01, (e.clientY - lastY) * 0.01);
    lastX = e.clientX;
    lastY = e.clientY;
  };
  const up = (e: PointerEvent) => {
    dragging = false;
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
  };
  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    renderer.zoom(e.deltaY * 0.08);
  };

  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', wheel, { passive: false });
  return () => {
    canvas.removeEventListener('pointerdown', down);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerup', up);
    canvas.removeEventListener('pointercancel', up);
    canvas.removeEventListener('wheel', wheel);
  };
}
