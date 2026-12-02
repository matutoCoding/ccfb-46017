# 织间 · 针织花型设计与三维成品预览工作室

浏览器内的针织设计工具：把毛线按**针圈几何**逐圈建模，在人台上三维预览成品，
并保证「针织图 ↔ 三维预览」改一针、两边同步。纯 TypeScript + WebGL2，零重型框架，
数据存 IndexedDB。

## 运行

```bash
npm install
npm run dev        # 开发服务器
npm run build      # 类型检查 + 生产构建
npm run test       # 单元 + 端到端领域测试（Vitest）
npm run typecheck  # 仅类型检查
```

## 六个页面

| 路由 | 页面 | 能力 |
| --- | --- | --- |
| `#/styles` | 款式 | 套头/开衫/背心，按胸围、衣长等尺码档驱动针数网格 |
| `#/yarns` | 毛线库 | 录入粗细、材质、颜色、毛绒感、线密度、团重、线径 |
| `#/patterns` | 花型编辑 | 网格里放下针/上针/麻花/镂空/提花，矩形选区布麻花 |
| `#/chart` | 针织图 | 自动生成标准符号图，行号从下往上、每行标针数 |
| `#/preview` | 三维预览 | 人台穿着、针圈级纱线管、轨道旋转、实时 FPS |
| `#/usage` | 用量核算 | 逐色线针数/米数/克重/整团数，可导出 CSV |

内置两件测试款：**阿兰麻花套头衫** 与 **费尔岛提花开衫**（首次启动自动写入 IndexedDB）。

## 核心架构

```
src/
  core/            纯领域层（无 DOM，可单测）
    types.ts         针圈/花型/毛线/款式/用量全部类型
    stitch-geometry  针圈几何：收缩系数、单针线长、管半径（2D/3D/算量共享）
    pattern.ts       花型编辑、麻花分组配对、提花色管理
    style.ts         尺寸→针数换算、衣片轮廓(加针/减针)、花型栅格化
    garment-mesh     衣片→人台曲面映射：每针锚点 position/normal/tangent
    loop-geometry    针圈单位管网格 + 人台网格生成
    usage.ts         按色线汇总用量
    seed.ts          种子毛线/花型/款式
    store.ts         响应式 store + 单元格级 cell-patch 事件
    db.ts            IndexedDB Promise 封装（styles/yarns/patterns）
  webgl/
    shaders.ts       针圈实例 shader（绒光、起伏、提花色）
    mat4.ts          矩阵/相机数学
    renderer.ts      WebGL2 实例化渲染器
  ui/
    chart-symbols    2D 针织符号绘制
    pages/           六个页面
```

### 一一对应与实时同步

花型网格 `KnitPattern.cells` 是**唯一数据源**。2D 针织图与 3D 实例缓冲都从它派生：

1. 编辑器改一针 → 就地更新 cell，store 派发精确 `cell-patch {row,col}`；
2. 针织图页监听事件，按补丁重绘对应格；
3. 三维页重新展开受影响衣片，调用 `renderer.updateCells()` 对实例缓冲做
   `bufferSubData` 局部上传——**不重建网格、不全量上传**。

### 30fps 的性能设计

- 针圈单位管网格只建一次，整件衣服所有针圈合并为**一次 `drawElementsInstanced`**；
- 每件成衣约 2.8–3.2 万针圈、约 380 万顶点/帧，单次 draw call；
- 编辑走 GPU 缓冲局部更新，复杂度与改动格数而非总针数相关；
- 32 位索引（`OES_element_index_uint`）支持大尺码针圈数超 65535；
- 预览页实时显示 FPS，低于 30 时徽章变红告警。

### 针圈几何如何体现收缩/拉伸/起伏

`STITCH_GEOMETRY` 给每种针法一组系数，2D 占位、3D 实例缩放、用线长度三处共用：

- 下针外拱、上针内凹（relief 正负）；
- 麻花横向聚拢（shrinkX < 1）、交叉股一上一下产生真实起伏；
- 镂空被横向拉开（shrinkX > 1）；
- 单针线长按椭圆针圈周长 × 针法系数计算，麻花走线更长。

## 技术选型

Vite + TypeScript(strict) + 原生 WebGL2 + Vitest。不引入 React/Three 等重依赖，
整机业务包 gzip 后约 22KB，渲染与状态流完全可控。
