/**
 * GLSL 着色器源码。
 * 针圈实例 shader：单位针圈网格 + 每实例的模型矩阵/颜色/针法参数，
 * 在顶点着色器里完成收缩拉伸、起伏、绒面扰动；片元用简单 Lambert + 绒光。
 */

export const LOOP_VERT = /* glsl */ `#version 300 es
precision highp float;

// 单位针圈网格属性
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in float aPathMix;

// 每实例属性
layout(location=3) in mat4 iModel;      // 实例模型矩阵（含位置/旋转/缩放）
layout(location=7) in vec3 iColor;      // 线性 RGB
layout(location=8) in vec4 iParams;     // x=relief y=fuzz z=stitchType w=highlight

uniform mat4 uView;
uniform mat4 uProj;

out vec3 vNormal;
out vec3 vWorldPos;
out float vPathMix;
out vec3 vColor;
out float vFuzz;
out float vStitch;
out float vHighlight;

void main() {
  vec3 local = aPos;
  // 针圈沿表面法线方向拱起/凹陷：用路径 y（圈柱高低）调制 relief
  float lift = iParams.x * (0.35 + 0.65 * aPos.y) * 0.18;
  vec3 displaced = local + vec3(0.0, 0.0, lift);

  vec4 world = iModel * vec4(displaced, 1.0);
  vWorldPos = world.xyz;
  vNormal = normalize(mat3(iModel) * aNormal);
  vPathMix = aPathMix;
  vColor = iColor;
  vFuzz = iParams.y;
  vStitch = iParams.z;
  vHighlight = iParams.w;
  gl_Position = uProj * uView * world;
}
`;

export const LOOP_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec3 vNormal;
in vec3 vWorldPos;
in float vPathMix;
in vec3 vColor;
in float vFuzz;
in float vStitch;
in float vHighlight;

uniform vec3 uLightDir;
uniform vec3 uViewPos;

out vec4 frag;

// 简易 hash 噪声，模拟毛绒表面的细微明度变化
float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 L = normalize(uLightDir);
  vec3 V = normalize(uViewPos - vWorldPos);

  float diff = max(dot(N, L), 0.0);
  // 环境光 + 漫反射，毛线为高粗糙材质，高光很弱
  vec3 ambient = vColor * 0.42;
  vec3 lambert = vColor * diff * 0.62;

  // 绒光：毛绒感越高，边缘（Fresnel）越亮越柔
  float fres = pow(1.0 - max(dot(N, V), 0.0), 2.2);
  vec3 fuzzSheen = vColor * fres * (0.18 + vFuzz * 0.22);

  // 表面细微噪声，随毛绒感增强
  float n = hash(vWorldPos * 38.0);
  vec3 noiseTint = vColor * (n - 0.5) * (0.05 + vFuzz * 0.06);

  // 选中高亮
  vec3 highlightAdd = vec3(0.25, 0.35, 0.55) * vHighlight;

  vec3 color = ambient + lambert + fuzzSheen + noiseTint + highlightAdd;
  // 简单 gamma（渲染管线输出 sRGB，颜色已在线性空间计算）
  color = pow(clamp(color, 0.0, 1.0), vec3(1.0 / 2.2));
  frag = vec4(color, 1.0);
}
`;

export const MANNEQUIN_VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
uniform mat4 uView;
uniform mat4 uProj;
out vec3 vNormal;
out vec3 vWorldPos;
void main() {
  vNormal = aNormal;
  vWorldPos = aPos;
  gl_Position = uProj * uView * vec4(aPos, 1.0);
}
`;

export const MANNEQUIN_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vWorldPos;
uniform vec3 uLightDir;
uniform vec3 uColor;
out vec4 frag;
void main() {
  vec3 N = normalize(vNormal);
  float diff = max(dot(N, normalize(uLightDir)), 0.0);
  vec3 color = uColor * (0.5 + diff * 0.5);
  color = pow(clamp(color, 0.0, 1.0), vec3(1.0 / 2.2));
  frag = vec4(color, 0.85);
}
`;
