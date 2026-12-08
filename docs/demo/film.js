// SkyKit 演示动画 · 确定性时间轴渲染器
// 风格：L42 暗色科技发布（深色舞台 / 细网格 / 单一强调色 / 网格对齐运动）
//        + L43 活体实机录屏的镜头语法（推近、甩镜、静态漂移）
// 用法：直接打开 index.html 预览；?capture=1 + window.__film.renderAt(t) 供离线逐帧渲染。

const W = 1920;
const H = 1080;
const FPS = 24;
const DUR = 72;

const cv = document.getElementById("cv");
const ctx = cv.getContext("2d", { alpha: false });

// ---------------------------------------------------------------- 设计令牌
const C = {
  stageTop: "#121520",
  stageBottom: "#07080B",
  grid: "rgba(255,255,255,0.030)",
  grid4: "rgba(255,255,255,0.060)",
  surface: ["#12141A", "#171A21", "#1D2129"],
  border: "rgba(255,255,255,0.085)",
  text: "#F2F5FA",
  textDim: "#A7AEB9",
  textMute: "#6E7686",
  accent: "#3B82F6",
  accentSoft: "rgba(59,130,246,0.22)",
  danger: "#E81123",
};

const CJK = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
const UI = `Inter, "Segoe UI", ${CJK}`;
const MONO = '"JetBrains Mono", "Cascadia Mono", Consolas, monospace';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, k) => a + (b - a) * k;
const seg = (t, a, b) => clamp((t - a) / (b - a));
const easeOut = (k) => 1 - Math.pow(1 - k, 3);
const easeInOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const easeBack = (k, s = 1.32) =>
  k <= 0 ? 0 : k >= 1 ? 1 : 1 + (s + 1) * Math.pow(k - 1, 3) + s * Math.pow(k - 1, 2);
const easeOutQuint = (k) => 1 - Math.pow(1 - k, 5);

// ---------------------------------------------------------------- 素材
const SHOTS = {
  imported: "shots/imported.png",
  preview: "shots/preview.png",
  params: "shots/params.png",
  float: "shots/float.png",
  done: "shots/done.png",
  tour: "shots/tour.png",
};

const WIN_W = 1600;
const WIN_H = 893;

const assets = {};

// 关键区域锚点（窗口内归一化坐标，截图后按实际界面微调）
const ANCHOR = {
  importCard: [0.14, 0.36],
  viewport: [0.545, 0.5],
  generate: [0.415, 0.06],
  toolbar: [0.4, 0.06],
  statusbar: [0.3, 0.985],
};

const ANCHOR_DEBUG = new URLSearchParams(location.search).has("anchors");

// ---------------------------------------------------------------- 工具绘制
function roundRect(c, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + rr, y);
  c.arcTo(x + w, y, x + w, y + h, rr);
  c.arcTo(x + w, y + h, x, y + h, rr);
  c.arcTo(x, y + h, x, y, rr);
  c.arcTo(x, y, x + w, y, rr);
  c.closePath();
}

function text(c, str, x, y, { size = 24, weight = 400, font = UI, color = C.text, align = "left", baseline = "alphabetic", letter = 0 } = {}) {
  c.font = `${weight} ${size}px ${font}`;
  c.fillStyle = color;
  c.textAlign = align;
  c.textBaseline = baseline;
  c.letterSpacing = `${letter}px`;
  c.fillText(str, x, y);
  c.letterSpacing = "0px";
}

function mono(c, str, x, y, size = 16, color = C.textMute, align = "left", letter = 1.6) {
  text(c, str, x, y, { size, weight: 500, font: MONO, color, align, letter });
}

// ---------------------------------------------------------------- 舞台
function drawStage(t) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, C.stageTop);
  g.addColorStop(1, C.stageBottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // 上中偏左的冷光
  const glow = ctx.createRadialGradient(W * 0.46, -H * 0.18, 40, W * 0.46, -H * 0.18, H * 1.15);
  glow.addColorStop(0, "rgba(120,160,255,0.16)");
  glow.addColorStop(0.45, "rgba(90,120,200,0.05)");
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // 细网格（48px 模块，每 4 条加重）
  const m = 48;
  const drift = (t * 6) % m;
  ctx.lineWidth = 1;
  for (let x = -m + drift; x < W + m; x += m) {
    const idx = Math.round((x - drift) / m);
    ctx.strokeStyle = idx % 4 === 0 ? C.grid4 : C.grid;
    ctx.beginPath();
    ctx.moveTo(Math.round(x) + 0.5, 0);
    ctx.lineTo(Math.round(x) + 0.5, H);
    ctx.stroke();
  }
  for (let y = -m; y < H + m; y += m) {
    const idx = Math.round(y / m);
    ctx.strokeStyle = idx % 4 === 0 ? C.grid4 : C.grid;
    ctx.beginPath();
    ctx.moveTo(0, Math.round(y) + 0.5);
    ctx.lineTo(W, Math.round(y) + 0.5);
    ctx.stroke();
  }

  // 暗角
  const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.95);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(0,0,0,0.55)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
}

// ---------------------------------------------------------------- 镜头
// 镜头关键帧：{t, x, y, z, e}（x/y 为世界坐标中心，z 为缩放）
const SHOTS_CAM = [
  { t: 4.2, x: WIN_W / 2, y: WIN_H / 2, z: 0.86, e: easeOutQuint },
  { t: 6.0, x: WIN_W / 2, y: WIN_H / 2, z: 0.96, e: easeOut },
  { t: 12.4, x: WIN_W / 2, y: WIN_H / 2, z: 1.06, e: easeInOut },
  { t: 14.2, x: ANCHOR.importCard[0] * WIN_W, y: ANCHOR.importCard[1] * WIN_H, z: 1.12, e: easeInOut },
  { t: 18.6, x: ANCHOR.importCard[0] * WIN_W - 30, y: ANCHOR.importCard[1] * WIN_H + 40, z: 2.15, e: easeInOut },
  { t: 21.6, x: ANCHOR.importCard[0] * WIN_W - 10, y: ANCHOR.importCard[1] * WIN_H + 20, z: 2.25, e: easeOut },
  { t: 24.0, x: ANCHOR.viewport[0] * WIN_W, y: ANCHOR.viewport[1] * WIN_H, z: 2.05, e: easeOutQuint },
  { t: 30.2, x: ANCHOR.viewport[0] * WIN_W, y: ANCHOR.viewport[1] * WIN_H, z: 1.92, e: easeInOut },
  { t: 33.4, x: WIN_W * 0.545, y: WIN_H * 0.5, z: 1.35, e: easeOutQuint },
  { t: 36.8, x: WIN_W * 0.545, y: WIN_H * 0.49, z: 1.92, e: easeInOut },
  { t: 40.6, x: WIN_W * 0.545, y: WIN_H * 0.48, z: 2.0, e: easeOut },
  { t: 41.4, x: WIN_W / 2, y: WIN_H / 2, z: 1.02, e: easeInOut },
  { t: 46.6, x: ANCHOR.generate[0] * WIN_W, y: ANCHOR.generate[1] * WIN_H + 26, z: 2.2, e: easeInOut },
  { t: 50.6, x: ANCHOR.generate[0] * WIN_W, y: ANCHOR.generate[1] * WIN_H + 26, z: 2.1, e: easeOut },
  { t: 53.2, x: WIN_W / 2, y: WIN_H / 2, z: 1.05, e: easeInOut },
  { t: 58.6, x: WIN_W / 2, y: WIN_H / 2, z: 1.0, e: easeInOut },
  { t: 61.4, x: WIN_W / 2, y: WIN_H / 2, z: 0.9, e: easeInOut },
];

function cameraAt(t) {
  const keys = SHOTS_CAM;
  if (t <= keys[0].t) return { ...keys[0], zoom: keys[0].z };
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t >= a.t && t <= b.t) {
      const k = (b.e || easeInOut)(seg(t, a.t, b.t));
      return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k) };
    }
  }
  return { ...keys[keys.length - 1] };
}

function withCamera(cam, fn) {
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(cam.z, cam.z);
  ctx.translate(-cam.x, -cam.y);
  fn();
  ctx.restore();
}

// ---------------------------------------------------------------- 窗口卡片
let winIn = 0; // 窗口入场进度（0..1）

function drawWindowShadow(x, y, w, h) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 90;
  ctx.shadowOffsetY = 40;
  ctx.fillStyle = "#0B0D12";
  roundRect(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.restore();
}

function drawScreenshot(img, x, y, w, h, reveal) {
  if (!img) {
    // 占位：素材未就位时显示带标签的空框，便于先排镜头
    ctx.save();
    ctx.fillStyle = "rgba(255,255,255,0.03)";
    roundRect(ctx, x, y, w, h, 6);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.setLineDash([8, 8]);
    ctx.stroke();
    ctx.setLineDash([]);
    mono(ctx, "SHOT PLACEHOLDER", x + w / 2, y + h / 2, 28, "rgba(255,255,255,0.35)", "center");
    ctx.restore();
    return;
  }
  ctx.save();
  roundRect(ctx, x, y, w, h, 6);
  ctx.clip();
  ctx.globalAlpha = clamp(reveal);
  ctx.drawImage(img, x, y, w, h);
  // 右边缘柔化：截图右侧是被挤压的侧栏，用一层同色渐变收边，避免半个字段“被切断”
  const fw = w * 0.05;
  const edge = ctx.createLinearGradient(x + w - fw, 0, x + w, 0);
  edge.addColorStop(0, "rgba(14,16,23,0)");
  edge.addColorStop(1, "rgba(14,16,23,0.62)");
  ctx.fillStyle = edge;
  ctx.fillRect(x + w - fw, y, fw, h);
  ctx.restore();
}

// 光照揭示：只点亮光扫过的像素（用遮罩近似）
function lightReveal(t, t0, dur) {
  return seg(t, t0, t0 + dur);
}

// ---------------------------------------------------------------- 截图序列
const SHOT_KEYS = [
  { t: 0, key: "imported" },
  { t: 24.2, key: "preview" },
  { t: 33.2, key: "params" },
  { t: 36.4, key: "float" },
  { t: 47.0, key: "done" },
];

function shotAt(t) {
  let cur = SHOT_KEYS[0];
  for (const s of SHOT_KEYS) if (t >= s.t) cur = s;
  return cur.key;
}

function currentImage(t) {
  return assets[shotAt(t)];
}

// ---------------------------------------------------------------- 高亮点
function drawFocusRect(nx, ny, nw, nh, alpha, label) {
  const x = nx * WIN_W;
  const y = ny * WIN_H;
  const w = nw * WIN_W;
  const h = nh * WIN_H;
  ctx.save();
  ctx.globalAlpha = clamp(alpha);
  ctx.fillStyle = "rgba(59,130,246,0.07)";
  roundRect(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = "rgba(59,130,246,0.75)";
  ctx.lineWidth = 2;
  ctx.stroke();
  if (label) {
    ctx.font = `500 18px ${MONO}`;
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = C.accent;
    roundRect(ctx, x, y - 30, tw + 22, 24, 6);
    ctx.fill();
    text(ctx, label, x + 11, y - 12, { size: 15, weight: 600, font: MONO, color: "#06121F", letter: 0.6 });
  }
  ctx.restore();
}

// ---------------------------------------------------------------- 光标
function drawCursor(x, y, press = 0, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const s = 1 - press * 0.14;
  ctx.translate(x, y);
  ctx.scale(s, s);
  // 冷光晕
  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 46);
  g.addColorStop(0, "rgba(120,170,255,0.55)");
  g.addColorStop(1, "rgba(59,130,246,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 46, 0, Math.PI * 2);
  ctx.fill();
  // 指针
  ctx.beginPath();
  ctx.moveTo(-4, -2);
  ctx.lineTo(-4, 26);
  ctx.lineTo(3, 20);
  ctx.lineTo(8, 32);
  ctx.lineTo(14, 29);
  ctx.lineTo(9, 18);
  ctx.lineTo(18, 18);
  ctx.closePath();
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.55)";
  ctx.lineWidth = 2;
  ctx.stroke();
  if (press > 0.05) {
    ctx.beginPath();
    ctx.arc(0, 0, 18 + press * 34, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(59,130,246,${0.8 * (1 - press)})`;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.restore();
}

// 光标路径：从 a 到 b，带一点弧线
function cursorPos(t, t0, t1, a, b, bow = 0.2) {
  const k = easeInOut(seg(t, t0, t1));
  const mx = (a[0] + b[0]) / 2 - (b[1] - a[1]) * bow;
  const my = (a[1] + b[1]) / 2 + (b[0] - a[0]) * bow;
  const x = (1 - k) * (1 - k) * a[0] + 2 * (1 - k) * k * mx + k * k * b[0];
  const y = (1 - k) * (1 - k) * a[1] + 2 * (1 - k) * k * my + k * k * b[1];
  return [x, y];
}

// ---------------------------------------------------------------- 字幕 / 章节
const CAPTIONS = [
  { t0: 5.4, t1: 11.8, s: "把一张天空图，变成 Minecraft 里看得见的天。" },
  { t0: 14.6, t1: 21.4, s: "360° 全景、3:2 立方体贴图、普通图片——自动识别。" },
  { t0: 24.6, t1: 32.4, s: "3D 苍穹 / 2D 贴图 / 接缝诊断，三套预览一起给。" },
  { t0: 33.8, t1: 40.4, s: "混合模式、跟随太阳旋转、昼夜渐变，按 OptiFine 语义写入。" },
  { t0: 47.4, t1: 52.4, s: "点一下「生成材质包」，剩下的交给它。" },
  { t0: 53.6, t1: 59.6, s: "资源包、六面独立贴图、天空总图，一次产出。" },
  { t0: 63.4, t1: 70.0, s: "SkyKit · 本地处理 · 免费开源" },
];

const CHAPTERS = [
  { t0: 12.0, t1: 23.2, n: "01", label: "导入图片" },
  { t0: 23.4, t1: 33.0, n: "02", label: "实时预览" },
  { t0: 33.2, t1: 46.4, n: "03", label: "天空参数" },
  { t0: 46.6, t1: 59.8, n: "04", label: "生成材质包" },
];

function drawCaption(t) {
  for (const c of CAPTIONS) {
    if (t < c.t0 - 0.01 || t > c.t1 + 0.4) continue;
    const inK = easeOut(seg(t, c.t0, c.t0 + 0.28));
    const outK = easeOut(seg(t, c.t1, c.t1 + 0.32));
    const a = clamp(inK) * (1 - outK) * (t < 61 ? 1 : 0.9);
    if (a <= 0.001) continue;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `500 34px ${UI}`;
    const tw = ctx.measureText(c.s).width;
    const padX = 34;
    const w = tw + padX * 2 + 34;
    const h = 68;
    const x = (W - w) / 2;
    const y = H - 152 + (1 - inK) * 14 - outK * 8;
    // 毛玻璃胶囊
    ctx.fillStyle = "rgba(12,14,19,0.78)";
    roundRect(ctx, x, y, w, h, h / 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.10)";
    ctx.lineWidth = 1;
    ctx.stroke();
    // 强调点
    const pulse = 0.55 + 0.45 * Math.sin((t - c.t0) * 5.2);
    ctx.globalAlpha = a * pulse;
    ctx.fillStyle = C.accent;
    ctx.beginPath();
    ctx.arc(x + 30, y + h / 2, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = a;
    text(ctx, c.s, x + 30 + 22, y + h / 2 + 1, { size: 34, weight: 500, color: C.text, baseline: "middle" });
    ctx.restore();
  }
}

function drawChapter(t) {
  for (const ch of CHAPTERS) {
    if (t < ch.t0 - 0.05 || t > ch.t1 + 0.3) continue;
    const inK = easeOut(seg(t, ch.t0, ch.t0 + 0.4));
    const outK = easeOut(seg(t, ch.t1, ch.t1 + 0.28));
    const a = clamp(inK) * (1 - outK);
    ctx.save();
    ctx.globalAlpha = a;
    const x = 84;
    const y = 74 - (1 - inK) * 10;
    ctx.fillStyle = "rgba(10,12,16,0.72)";
    roundRect(ctx, x, y, 250, 46, 23);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.10)";
    ctx.stroke();
    mono(ctx, ch.n, x + 20, y + 30, 17, C.accent, "left", 2.4);
    text(ctx, ch.label, x + 62, y + 30, { size: 20, weight: 500, color: C.textDim });
    ctx.restore();
  }
}

// ---------------------------------------------------------------- 开场字标
function drawWordmark(t) {
  const letters = "SkyKit".split("");
  const size = 104;
  const track = -2;
  const font = `700 ${size}px ${UI}`;
  ctx.save();
  ctx.font = font;
  const widths = letters.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + track * (letters.length - 1);
  let x = W / 2 - total / 2;
  const baseY = H / 2 + 10;

  letters.forEach((ch, i) => {
    const t0 = 0.5 + i * 0.105;
    const k = easeBack(seg(t, t0, t0 + 0.34));
    if (k > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(seg(t, t0, t0 + 0.2));
      const y = baseY - (1 - k) * 26;
      ctx.translate(x + widths[i] / 2, y);
      ctx.scale(0.86 + 0.14 * k, 0.86 + 0.14 * k);
      text(ctx, ch, 0, 0, { size, weight: 700, color: i >= 3 ? C.accent : C.text, align: "center", letter: track / 2 });
      ctx.restore();
    }
    x += widths[i] + track;
  });

  // 下划线扫过
  const ul = easeOut(seg(t, 1.6, 2.6));
  if (ul > 0) {
    ctx.globalAlpha = 1;
    ctx.fillStyle = C.accent;
    ctx.fillRect(W / 2 - total / 2 - 4, baseY + 26, (total + 8) * ul, 3);
  }
  // 副标题
  const sa = clamp(seg(t, 2.2, 3.0));
  ctx.globalAlpha = sa;
  mono(ctx, "OPTIFFINE SKY PACK  ·  v0.5.4", W / 2, baseY + 84, 20, C.textMute, "center", 4);
  ctx.globalAlpha = sa * clamp(seg(t, 2.7, 3.4));
  text(ctx, "一张图，一片天。", W / 2, baseY + 140, { size: 30, weight: 400, color: C.textDim, align: "center" });
  ctx.restore();
}

// ---------------------------------------------------------------- 浮出卡片强调（真实截图上的叠加）
// 归一化锚点：取自 float.png 里「天空参数」浮动卡片的包围盒
const FLOAT_RECT = [0.443, 0.303, 0.203, 0.392];

function drawFloatFocus(t) {
  if (t < 36.6 || t > 43.0) return;
  const a = clamp(seg(t, 36.6, 37.2)) * (1 - seg(t, 42.2, 42.9));
  if (a <= 0.001) return;
  const [nx, ny, nw, nh] = FLOAT_RECT;
  const pad = 9 + 5 * Math.sin((t - 36.6) * 1.7);
  const x = nx * WIN_W - pad;
  const y = ny * WIN_H - pad;
  const w = nw * WIN_W + pad * 2;
  const h = nh * WIN_H + pad * 2;

  ctx.save();
  ctx.globalAlpha = a;
  ctx.shadowColor = "rgba(59,130,246,0.55)";
  ctx.shadowBlur = 26;
  roundRect(ctx, x, y, w, h, 14);
  ctx.strokeStyle = "rgba(59,130,246,0.85)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.shadowColor = "transparent";

  const label = "浮动 · FLOAT";
  ctx.font = `500 15px ${MONO}`;
  const tw = ctx.measureText(label).width;
  ctx.fillStyle = C.accent;
  roundRect(ctx, x, y - 30, tw + 22, 22, 6);
  ctx.fill();
  text(ctx, label, x + 11, y - 13, { size: 14, weight: 600, font: MONO, color: "#06121F", letter: 0.6 });
  ctx.restore();
}
// ---------------------------------------------------------------- 产物飞出
const FILES = [
  { label: "SkyKit.zip", sub: "资源包 · 可直接安装", dx: -420, dy: -40 },
  { label: "assets/minecraft/...", sub: "六面独立 PNG", dx: 0, dy: 120 },
  { label: "pack.mcmeta", sub: "pack_format 1", dx: 420, dy: -40 },
];

function drawFiles(t) {
  if (t < 55.0 || t > 61.6) return;
  FILES.forEach((f, i) => {
    const t0 = 55.2 + i * 0.24;
    const k = easeBack(seg(t, t0, t0 + 0.6));
    if (k <= 0) return;
    const out = easeInOut(seg(t, 60.0 + i * 0.12, 61.0 + i * 0.12));
    const cx = W / 2 + f.dx * k * 1.08;
    const cy = H * 0.46 + f.dy * k - out * 110;
    const w = 300;
    const h = 96;
    ctx.save();
    ctx.globalAlpha = clamp(k) * (1 - out);
    ctx.translate(cx, cy);
    ctx.scale(lerp(0.72, 1, k), lerp(0.72, 1, k));
    ctx.shadowColor = "rgba(59,130,246,0.28)";
    ctx.shadowBlur = 46;
    ctx.fillStyle = "rgba(16,18,24,0.95)";
    roundRect(ctx, -w / 2, -h / 2, w, h, 10);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "rgba(59,130,246,0.5)";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    text(ctx, f.label, -w / 2 + 20, -8, { size: 18, weight: 600, color: C.text });
    text(ctx, f.sub, -w / 2 + 20, 20, { size: 15, weight: 400, color: C.textMute });
    ctx.restore();
  });
}

// ---------------------------------------------------------------- 片尾
function drawEndCard(t) {
  if (t < 60.4) return;
  const k = easeOut(seg(t, 60.6, 61.8));
  const fade = 1 - easeInOut(seg(t, 71.0, 72.0));
  ctx.save();
  ctx.globalAlpha = k * fade;
  // 舞台压暗
  ctx.fillStyle = `rgba(7,8,11,${0.86 * k})`;
  ctx.fillRect(0, 0, W, H);

  const cx = W / 2;
  const cy = H / 2 - 40;
  // 图标
  const mk = easeBack(seg(t, 61.0, 61.9));
  ctx.save();
  ctx.translate(cx, cy - 96);
  ctx.scale(lerp(0.6, 1, mk), lerp(0.6, 1, mk));
  const g = ctx.createLinearGradient(-56, -56, 56, 56);
  g.addColorStop(0, "#5EA0FF");
  g.addColorStop(1, "#2C6BE0");
  ctx.fillStyle = g;
  roundRect(ctx, -56, -56, 112, 112, 26);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // 天空符号（弧 + 云）
  ctx.strokeStyle = "rgba(255,255,255,0.92)";
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(0, 8, 26, Math.PI * 1.12, Math.PI * 1.88);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-46, 26);
  ctx.lineTo(46, 26);
  ctx.stroke();
  ctx.restore();

  text(ctx, "SkyKit", cx, cy + 34, { size: 88, weight: 700, color: C.text, align: "center", letter: -2.4 });
  mono(ctx, "OPTIFFINE SKY PACK MAKER", cx, cy + 82, 18, C.textMute, "center", 4.5);
  const sl = easeOut(seg(t, 62.4, 63.4));
  ctx.globalAlpha = k * fade * sl;
  text(ctx, "把天空还给你。", cx, cy + 148, { size: 30, weight: 400, color: C.textDim, align: "center" });
  ctx.globalAlpha = k * fade * easeOut(seg(t, 63.2, 64.2));
  mono(ctx, "github.com/GrushTom/mcSkyOverlayMaker", cx, cy + 208, 18, C.accent, "center", 0.6);
  ctx.globalAlpha = k * fade * easeOut(seg(t, 64.0, 65.0));
  mono(ctx, "v0.5.4  ·  本地处理  ·  免费开源", cx, cy + 246, 15, C.textMute, "center", 2.4);
  ctx.restore();
}

// ---------------------------------------------------------------- 主体
function renderAt(t) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawStage(t);

  // 开场阶段：只有字标
  if (t < 4.2) {
    drawWordmark(t);
    return;
  }

  const cam = cameraAt(t);
  const winAlpha = clamp(seg(t, 4.2, 4.9)) * (1 - seg(t, 60.6, 61.8));

  if (winAlpha > 0.001) {
    ctx.save();
    ctx.globalAlpha = winAlpha;
    withCamera(cam, () => {
      const x = 0;
      const y = 0;
      drawWindowShadow(x - 6, y - 4, WIN_W + 12, WIN_H + 10);
      // 外框
      ctx.fillStyle = "#0E1017";
      roundRect(ctx, x, y, WIN_W, WIN_H, 14);
      ctx.fill();
      ctx.strokeStyle = C.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      // 截图
      const img = currentImage(t);
      ctx.save();
      roundRect(ctx, x + 3, y + 3, WIN_W - 6, WIN_H - 6, 11);
      ctx.clip();
      drawScreenshot(img, x + 3, y + 3, WIN_W - 6, WIN_H - 6, 1);
      ctx.restore();

      // 高亮（导入 / 预览 / 参数 / 生成）
      if (t > 12.0 && t < 23.2) {
        drawFocusRect(0.010, 0.100, 0.264, 0.505, clamp(seg(t, 12.4, 13.0)) * (1 - seg(t, 22.4, 23.0)), "导入与图片");
      }
      if (t > 24.2 && t < 32.8) {
        drawFocusRect(0.278, 0.095, 0.535, 0.895, clamp(seg(t, 24.6, 25.2)) * (1 - seg(t, 32.0, 32.6)), "3D / 2D 预览");
      }
      if (t > 33.2 && t < 43.0) {
        drawFocusRect(FLOAT_RECT[0], FLOAT_RECT[1], FLOAT_RECT[2], FLOAT_RECT[3], clamp(seg(t, 33.6, 34.2)) * (1 - seg(t, 42.2, 42.8)), "天空参数");
      }
      if (t > 46.6 && t < 52.4) {
        drawFocusRect(0.385, 0.044, 0.064, 0.034, clamp(seg(t, 46.8, 47.3)) * (1 - seg(t, 51.6, 52.2)), null);
      }

      // 浮出卡片：真实截图已在画面里，这里只加强调环 + 拖拽光标
      drawFloatFocus(t);

      // 光标
      const [cx0, cy0] = [WIN_W * 0.5, WIN_H * 0.62];
      if (t > 15.0 && t < 18.4) {
        const p = cursorPos(t, 15.0, 16.0, [WIN_W * 0.62, WIN_H * 0.72], [WIN_W * 0.17, WIN_H * 0.44], 0.18);
        drawCursor(p[0], p[1], 0, clamp(seg(t, 15.0, 15.4)));
      }
      if (t > 46.4 && t < 52.6) {
        const p = cursorPos(t, 46.6, 47.4, [WIN_W * 0.72, WIN_H * 0.2], [ANCHOR.generate[0] * WIN_W, ANCHOR.generate[1] * WIN_H + 12], 0.1);
        const press = seg(t, 47.5, 47.7) * (1 - seg(t, 48.1, 48.9));
        drawCursor(p[0], p[1], press, clamp(seg(t, 46.5, 46.9)) * (1 - seg(t, 51.8, 52.4)));
      }
      if (t > 36.6 && t < 43.0) {
        const a0 = [FLOAT_RECT[0] * WIN_W + 62, (FLOAT_RECT[1] + 0.028) * WIN_H];
        const a1 = [FLOAT_RECT[0] * WIN_W + 44, FLOAT_RECT[1] * WIN_H + 26];
        const p = cursorPos(t, 37.0, 38.5, a0, a1, 0.12);
        drawCursor(p[0], p[1], seg(t, 37.9, 38.1) * (1 - seg(t, 38.3, 39.0)), clamp(seg(t, 36.9, 37.3)) * (1 - seg(t, 42.4, 42.9)));
      }

      if (ANCHOR_DEBUG) {
        Object.entries(ANCHOR).forEach(([k, [nx, ny]]) => {
          ctx.save();
          ctx.strokeStyle = "#FF3D71";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(nx * WIN_W - 20, ny * WIN_H);
          ctx.lineTo(nx * WIN_W + 20, ny * WIN_H);
          ctx.moveTo(nx * WIN_W, ny * WIN_H - 20);
          ctx.lineTo(nx * WIN_W, ny * WIN_H + 20);
          ctx.stroke();
          mono(ctx, k, nx * WIN_W + 24, ny * WIN_H - 6, 16, "#FF3D71");
          ctx.restore();
        });
      }
    });
    ctx.restore();
  }

  drawFiles(t);
  drawChapter(t);
  drawCaption(t);
  drawEndCard(t);

  // 片尾前的收束光
  if (t > 59.6 && t < 61.2) {
    const k = easeOut(seg(t, 59.6, 60.6)) * (1 - seg(t, 60.8, 61.2));
    ctx.save();
    ctx.globalAlpha = k * 0.5;
    const g = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, H * 0.8);
    g.addColorStop(0, "rgba(59,130,246,0.5)");
    g.addColorStop(1, "rgba(59,130,246,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
}

// ---------------------------------------------------------------- 资源加载
const ready = (async () => {
  await Promise.all(
    Object.entries(SHOTS).map(
      ([k, src]) =>
        new Promise((res) => {
          const img = new Image();
          img.onload = () => {
            assets[k] = img;
            res();
          };
          img.onerror = () => res();
          img.src = src;
        }),
    ),
  );
})();

// ---------------------------------------------------------------- 播放控制
const params = new URLSearchParams(location.search);
const CAPTURE = params.has("capture");
if (CAPTURE) document.body.classList.add("capture");

let t = 0;
let playing = !CAPTURE;
const audioEl = new Image ? new Audio("sound.wav") : null;

function syncAudio() {
  if (!audioEl) return;
  try {
    if (playing) {
      if (Math.abs(audioEl.currentTime - t) > 0.35) audioEl.currentTime = t;
      audioEl.play().catch(() => {});
    } else {
      audioEl.pause();
    }
  } catch {
    /* 无声也能播 */
  }
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (playing) {
    t += dt;
    if (t > DUR) {
      t = 0;
      syncAudio();
    }
  }
  renderAt(t);
  requestAnimationFrame(loop);
}

window.addEventListener("keydown", (e) => {
  if (e.code === "Space") {
    playing = !playing;
    last = performance.now();
    syncAudio();
  }
  if (e.code === "ArrowRight") {
    playing = false;
    t = Math.min(DUR, t + 1 / FPS);
  }
  if (e.code === "ArrowLeft") {
    playing = false;
    t = Math.max(0, t - 1 / FPS);
  }
  if (e.code === "KeyR") {
    t = 0;
    playing = true;
    syncAudio();
  }
});

window.__film = {
  duration: DUR,
  fps: FPS,
  ready,
  renderAt: (time) => renderAt(Math.max(0, Math.min(DUR, time))),
  seek: (time) => {
    t = time;
    renderAt(t);
  },
  canvas: cv,
};

ready.then(() => {
  renderAt(0);
  requestAnimationFrame(loop);
});
