/**
 * 针圈单位网格（实例化原型）。
 *
 * 一个针圈 = 沿“针圈中心路径”扫掠出的圆管。路径在 XY 平面、绕原点、
 * 宽 1、高 1（建模空间），渲染时由实例矩阵缩放为实际针距 dx/dy。
 *
 * 针圈路径（符合真实线圈结构，row 向上为 +Y）：
 *   顶部两个圈柱从上行针圈垂下，底部是半圆弧（针圈弧），再接左右“沉降弧”连到邻圈。
 * 这样画出来的管子天然体现下针/上针的朝向差异（由实例 relief 与旋转控制）。
 */

export interface LoopGeometry {
  /** 顶点位置 (x,y,z) 扁平数组 */
  positions: Float32Array;
  /** 顶点法线（单位化） */
  normals: Float32Array;
  /** 管路径上的“圈柱/圈弧”混合参数 0..1，供 shader 做绒光 */
  pathMix: Float32Array;
  /** 32 位索引，保证大尺码针圈数超 65535 也不溢出 */
  indices: Uint32Array;
  vertexCount: number;
  indexCount: number;
}

export interface LoopGeometryOptions {
  /** 路径采样点数 */
  pathSegments?: number;
  /** 圆管截面边数 */
  radialSegments?: number;
  /** 管半径（建模空间，相对针距 1） */
  radius?: number;
}

/**
 * 生成针圈中心路径点（建模空间，宽≈1 高≈1）。
 * 返回 {x,y} 序列 + 每点切线。
 */
function buildLoopPath(pathSegments: number): { px: Float32Array; py: Float32Array; tx: Float32Array; ty: Float32Array } {
  const n = pathSegments + 1;
  const px = new Float32Array(n);
  const py = new Float32Array(n);
  // 路径由两段对称的“圈柱 + 底部半圆”构成，再加顶部小沉降弧
  // 采用参数化：左圈柱从 (-0.18, 0.5) 下到 (-0.30,-0.18)，经底部半圆到右圈柱，再上到 (0.18,0.5)
  const halfW = 0.3;
  const topY = 0.5;
  const arcCenterY = -0.12;
  const arcR = halfW;
  const pts: [number, number][] = [];

  // 左圈柱（略向内倾斜，模拟针圈受拉）
  const legSteps = Math.max(3, Math.floor(pathSegments * 0.32));
  for (let i = 0; i <= legSteps; i++) {
    const t = i / legSteps;
    pts.push([-halfW + 0.12 * t, topY + (arcCenterY - topY) * t]);
  }
  // 底部半圆：角度 π → 2π（下半圆）
  const arcSteps = Math.max(6, Math.floor(pathSegments * 0.4));
  for (let i = 1; i <= arcSteps; i++) {
    const ang = Math.PI + (Math.PI * i) / arcSteps;
    pts.push([arcR * Math.cos(ang), arcCenterY + arcR * Math.sin(ang) * 0.9]);
  }
  // 右圈柱向上
  for (let i = 1; i <= legSteps; i++) {
    const t = i / legSteps;
    pts.push([halfW - 0.12 * (1 - t), arcCenterY + (topY - arcCenterY) * t]);
  }

  const count = pts.length;
  const tx = new Float32Array(count);
  const ty = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    px[i] = pts[i][0];
    py[i] = pts[i][1];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(count - 1, i + 1)];
    let dx = next[0] - prev[0];
    let dy = next[1] - prev[1];
    const l = Math.hypot(dx, dy) || 1;
    tx[i] = dx / l;
    ty[i] = dy / l;
  }
  return { px, py, tx, ty };
}

export function buildLoopGeometry(opts: LoopGeometryOptions = {}): LoopGeometry {
  const pathSegments = opts.pathSegments ?? 18;
  const radialSegments = opts.radialSegments ?? 6;
  const radius = opts.radius ?? 0.11;

  const path = buildLoopPath(pathSegments);
  const pathCount = path.px.length;
  const ringVerts = radialSegments + 1;
  const vertexCount = pathCount * ringVerts;

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const pathMix = new Float32Array(vertexCount);
  const indices: number[] = [];

  let v = 0;
  for (let i = 0; i < pathCount; i++) {
    // 路径在 XY 平面，切线 (tx,ty,0)，主法线取平面内垂直方向 (-ty,tx,0)，副法线 = z
    const tx = path.tx[i];
    const ty = path.ty[i];
    const nx2 = -ty;
    const ny2 = tx;
    for (let j = 0; j <= radialSegments; j++) {
      const ang = (2 * Math.PI * j) / radialSegments;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      // 圆管截面：主法线方向 cos + 副法线(z) 方向 sin
      const ox = nx2 * cos * radius;
      const oy = ny2 * cos * radius;
      const oz = sin * radius;
      positions[v * 3] = path.px[i] + ox;
      positions[v * 3 + 1] = path.py[i] + oy;
      positions[v * 3 + 2] = oz;
      // 法线 = 主法线*cos + z*sin
      const nnx = nx2 * cos;
      const nny = ny2 * cos;
      const nnz = sin;
      normals[v * 3] = nnx;
      normals[v * 3 + 1] = nny;
      normals[v * 3 + 2] = nnz;
      // 圈弧（底部）mix 更高，圈柱低 —— shader 绒光差异
      pathMix[v] = path.py[i] < 0 ? 0.5 + (-path.py[i]) : 0.2;
      v++;
    }
  }

  for (let i = 0; i < pathCount - 1; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * ringVerts + j;
      const b = (i + 1) * ringVerts + j;
      const c = (i + 1) * ringVerts + j + 1;
      const d = i * ringVerts + j + 1;
      indices.push(a, b, d, b, c, d);
    }
  }

  return {
    positions,
    normals,
    pathMix,
    indices: new Uint32Array(indices),
    vertexCount,
    indexCount: indices.length,
  };
}

/**
 * 人台网格（躯干椭圆台 + 简化颈/肩），纯三角网格，独立于针圈实例。
 */
export interface MannequinMesh {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint16Array;
}

export function buildMannequinMesh(
  a: number,
  b: number,
  yBottom: number,
  yTop: number,
  heightSegments = 26,
  radialSegments = 32,
): MannequinMesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= heightSegments; i++) {
    const t = i / heightSegments;
    const y = yBottom + (yTop - yBottom) * t;
    // 肩部收窄：顶部 15% 椭圆半径渐缩，形成肩颈过渡
    const shoulderT = Math.max(0, (t - 0.82) / 0.18);
    const taper = 1 - 0.32 * shoulderT * shoulderT;
    // 腰部微收（人台曲线）
    const waist = 1 - 0.08 * Math.sin(t * Math.PI);
    const ra = a * taper * waist;
    const rb = b * taper * waist;
    for (let j = 0; j <= radialSegments; j++) {
      const u = (2 * Math.PI * j) / radialSegments;
      const x = ra * Math.sin(u);
      const z = rb * Math.cos(u);
      positions.push(x, y, z);
      let nx = Math.sin(u) / ra;
      let nz = Math.cos(u) / rb;
      const nl = Math.hypot(nx, nz);
      normals.push(nx / nl, 0, nz / nl);
    }
  }

  const ring = radialSegments + 1;
  for (let i = 0; i < heightSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const p0 = i * ring + j;
      const p1 = (i + 1) * ring + j;
      const p2 = (i + 1) * ring + j + 1;
      const p3 = i * ring + j + 1;
      indices.push(p0, p1, p3, p1, p2, p3);
    }
  }
  // 底盖
  const bottomCenter = positions.length / 3;
  positions.push(0, yBottom, 0);
  normals.push(0, -1, 0);
  for (let j = 0; j < radialSegments; j++) indices.push(bottomCenter, j + 1, j);

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices),
  };
}
