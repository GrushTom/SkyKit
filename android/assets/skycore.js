/* SkyKit Android - 核心图像处理
 * 移植自 mcSkyOverlayMaker (SkyKit) 的 python-backend/core：
 *   cubemap.py / equirectangular.py / optifine_converter.py / image_detector.py
 * 坐标约定与 Minecraft 一致：+X 东、+Y 上、+Z 南。
 */
'use strict';

var SK = (function () {

  var FACE_ORDER = ['bottom', 'top', 'east', 'south', 'west', 'north'];
  var FACE_LABELS = { bottom: '底面', top: '顶面', east: '东面', south: '南面', west: '西面', north: '北面' };
  var FACE_SIZES = [256, 512, 1024];

  // 每个面的 (outward, right, down)。right = 图片 +u，down = 图片 +v。
  var CUBE_BASIS = {
    bottom: { out: [0, -1, 0], right: [0, 0, -1], down: [1, 0, 0] },
    top:    { out: [0, 1, 0],  right: [0, 0, -1], down: [-1, 0, 0] },
    east:   { out: [1, 0, 0],  right: [0, 0, 1],  down: [0, -1, 0] },
    south:  { out: [0, 0, 1],  right: [-1, 0, 0], down: [0, -1, 0] },
    west:   { out: [-1, 0, 0], right: [0, 0, -1], down: [0, -1, 0] },
    north:  { out: [0, 0, -1], right: [1, 0, 0],  down: [0, -1, 0] }
  };

  // 官方 3x2 立方体贴图模板：格子索引 -> 面
  var TEMPLATE_CELL_FOR_FACE = { bottom: 0, top: 1, south: 2, west: 3, north: 4, east: 5 };

  var TWO_PI = Math.PI * 2;
  var MAX_SOURCE_WIDTH = 4096;

  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  function tick() {
    return new Promise(function (r) { setTimeout(r, 0); });
  }

  function ctx2d(canvas, readFrequently) {
    return canvas.getContext('2d', readFrequently ? { willReadFrequently: true } : undefined);
  }

  /* ---------------- 加载 ---------------- */

  function loadImageFile(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('无法解码这张图片（格式不支持或文件损坏）')); };
      img.src = url;
    });
  }

  /* ---------------- 类型检测 ---------------- */

  var EQUI_TOL = 0.05, CUBE_TOL = 0.05, UNIFORM_THRESHOLD = 6.0, MIN_FACE_DIFF = 2.0;

  function closeTo(v, target, tol) { return Math.abs(v - target) / target <= tol; }

  function suggestFaceSize(height) {
    var half = Math.max(1, Math.floor(height / 2));
    var best = FACE_SIZES[0], bestD = Infinity;
    for (var i = 0; i < FACE_SIZES.length; i++) {
      var d = Math.abs(FACE_SIZES[i] - half);
      if (d < bestD) { bestD = d; best = FACE_SIZES[i]; }
    }
    return best;
  }

  function analyse3x2(img) {
    var w = 192, h = 128;
    var c = makeCanvas(w, h);
    var g = ctx2d(c, true);
    g.drawImage(img, 0, 0, w, h);
    var d = g.getImageData(0, 0, w, h).data;
    var cw = w / 3, ch = h / 2;
    var means = [], cells = [];
    for (var row = 0; row < 2; row++) {
      for (var col = 0; col < 3; col++) {
        var sx = Math.round(col * cw), sy = Math.round(row * ch);
        var sw = Math.round(cw), sh = Math.round(ch);
        var sum = [0, 0, 0], n = 0;
        var arr = new Uint8Array(sw * sh * 3);
        for (var y = 0; y < sh; y++) {
          for (var x = 0; x < sw; x++) {
            var i = ((sy + y) * w + (sx + x)) * 4;
            var j = (y * sw + x) * 3;
            arr[j] = d[i]; arr[j + 1] = d[i + 1]; arr[j + 2] = d[i + 2];
            sum[0] += d[i]; sum[1] += d[i + 1]; sum[2] += d[i + 2]; n++;
          }
        }
        means.push((sum[0] + sum[1] + sum[2]) / (3 * n));
        cells.push({ data: arr, w: sw, h: sh });
      }
    }
    var spread = Math.max.apply(null, means) - Math.min.apply(null, means);
    var pairs = [[0, 1], [1, 2], [0, 3], [1, 4], [2, 5], [3, 4], [4, 5]];
    var diffs = [];
    for (var p = 0; p < pairs.length; p++) {
      var a = cells[pairs[p][0]], b = cells[pairs[p][1]];
      var len = Math.min(a.data.length, b.data.length);
      var acc = 0;
      for (var k = 0; k < len; k++) acc += Math.abs(a.data[k] - b.data[k]);
      diffs.push(acc / len);
    }
    var meanEdge = diffs.reduce(function (s, v) { return s + v; }, 0) / diffs.length;
    return { spread: spread, meanEdge: meanEdge };
  }

  function detectImage(img) {
    var w = img.naturalWidth || img.width;
    var h = img.naturalHeight || img.height;
    var ratio = w / h;
    if (closeTo(ratio, 2.0, EQUI_TOL)) {
      return {
        kind: 'equirectangular', ratio: ratio,
        confidence: Math.abs(ratio - 2) < 0.01 ? 0.92 : 0.8,
        reason: '宽高比接近 2:1，判定为等距柱状 360° 全景图。',
        note: '会先投影成六面立方体贴图，再拼成 OptiFine 天空贴图。',
        needsUserChoice: false, suggestedFaceSize: 1024
      };
    }
    if (closeTo(ratio, 1.5, CUBE_TOL)) {
      var a = analyse3x2(img);
      var uniform = a.spread < UNIFORM_THRESHOLD && a.meanEdge < 1.5;
      if (uniform && a.meanEdge < MIN_FACE_DIFF) {
        return {
          kind: 'plain', ratio: ratio, confidence: 0.7,
          reason: '宽高比 3:2 且六格边缘几乎无缝，像是已经做好的 sky0 天空图。',
          note: '将按 3×2 六等分直接使用，只做缩放。',
          needsUserChoice: false, suggestedFaceSize: suggestFaceSize(h)
        };
      }
      return {
        kind: 'cubemap', ratio: ratio,
        confidence: a.meanEdge >= 4.0 ? 0.85 : 0.7,
        reason: '宽高比接近 3:2，判定为立方体贴图 3×2 网格。',
        note: '六格平均亮度差 ' + a.spread.toFixed(1) + '，格间平均差异 ' + a.meanEdge.toFixed(1) + '。',
        needsUserChoice: false, suggestedFaceSize: suggestFaceSize(h)
      };
    }
    return {
      kind: 'plain', ratio: ratio, confidence: 0.4,
      reason: '宽高比 ' + ratio.toFixed(3) + ':1 不是 2:1 或 3:2，无法自动判断类型。',
      note: '请在「图片类型」里手动选择，否则转换结果可能不符合预期。',
      needsUserChoice: true, suggestedFaceSize: 1024
    };
  }

  /* ---------------- 等距柱状 -> 六面 ---------------- */

  function renderFace(face, size, src, sw, sh, onBand) {
    var b = CUBE_BASIS[face];
    var ox = b.out[0], oy = b.out[1], oz = b.out[2];
    var rx = b.right[0], ry = b.right[1], rz = b.right[2];
    var dx = b.down[0], dy = b.down[1], dz = b.down[2];
    var canvas = makeCanvas(size, size);
    var g = ctx2d(canvas);
    var out = g.createImageData(size, size);
    var data = out.data;
    var inv = 2 / size;
    var rowBytes = size * 4;

    function band(y0, y1) {
      for (var y = y0; y < y1; y++) {
        var t = (y + 0.5) * inv - 1;
        var bx = ox + t * dx, by = oy + t * dy, bz = oz + t * dz;
        var p = y * rowBytes;
        for (var x = 0; x < size; x++) {
          var s = (x + 0.5) * inv - 1;
          var vx = bx + s * rx, vy = by + s * ry, vz = bz + s * rz;
          var len = Math.sqrt(vx * vx + vy * vy + vz * vz);
          vx /= len; vy /= len; vz /= len;

          var u = 0.5 + Math.atan2(vx, -vz) / TWO_PI;
          var v = 0.5 - Math.asin(vy > 1 ? 1 : (vy < -1 ? -1 : vy)) / Math.PI;

          var px = u * sw - 0.5, py = v * sh - 0.5;
          var x0 = Math.floor(px), y0 = Math.floor(py);
          var fx = px - x0, fy = py - y0;

          var x0m = x0 % sw; if (x0m < 0) x0m += sw;
          var x1m = (x0 + 1) % sw; if (x1m < 0) x1m += sw;
          var y0m = y0 < 0 ? 0 : (y0 > sh - 1 ? sh - 1 : y0);
          var y1m = y0 + 1 < 0 ? 0 : (y0 + 1 > sh - 1 ? sh - 1 : y0 + 1);

          var i00 = (y0m * sw + x0m) * 4, i10 = (y0m * sw + x1m) * 4;
          var i01 = (y1m * sw + x0m) * 4, i11 = (y1m * sw + x1m) * 4;
          var w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy);
          var w01 = (1 - fx) * fy, w11 = fx * fy;

          data[p] = src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11;
          data[p + 1] = src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11;
          data[p + 2] = src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11;
          data[p + 3] = 255;
          p += 4;
        }
      }
    }

    return { canvas: canvas, out: out, g: g, band: band };
  }

  async function equirectToFaces(img, faceSize, onProgress) {
    var w0 = img.naturalWidth || img.width;
    var h0 = img.naturalHeight || img.height;
    var srcW = Math.min(w0, MAX_SOURCE_WIDTH);
    var srcH = Math.max(2, Math.round(srcW * h0 / w0));

    var sc = makeCanvas(srcW, srcH);
    var sg = ctx2d(sc, true);
    sg.drawImage(img, 0, 0, srcW, srcH);
    var src = sg.getImageData(0, 0, srcW, srcH).data;

    var factor = (srcW >= 2 * faceSize && faceSize <= 512) ? 2 : 1;
    var work = faceSize * factor;
    var faces = {};

    for (var fi = 0; fi < FACE_ORDER.length; fi++) {
      var face = FACE_ORDER[fi];
      var r = renderFace(face, work, src, srcW, srcH);
      var step = Math.max(64, Math.min(work, 256));
      for (var y = 0; y < work; y += step) {
        r.band(y, Math.min(y + step, work));
        onProgress((fi + (y + step) / work) / FACE_ORDER.length, '正在生成' + FACE_LABELS[face] + '…');
        await tick();
      }
      r.g.putImageData(r.out, 0, 0);
      if (factor > 1) {
        var out = makeCanvas(faceSize, faceSize);
        var og = ctx2d(out);
        og.imageSmoothingEnabled = true;
        og.imageSmoothingQuality = 'high';
        og.drawImage(r.canvas, 0, 0, faceSize, faceSize);
        faces[face] = out;
      } else {
        faces[face] = r.canvas;
      }
    }
    onProgress(1, '六面生成完成');
    return { faces: faces, supersample: factor };
  }

  /* ---------------- 3x2 模板 / 普通图片 ---------------- */

  function splitSpans(total, count) {
    var spans = [];
    for (var i = 0; i < count; i++) {
      spans.push([Math.round(i * total / count), Math.round((i + 1) * total / count)]);
    }
    return spans;
  }

  function fitSquare(src, sx, sy, sw, sh, size) {
    var side = Math.min(sw, sh);
    var cx = sx + Math.floor((sw - side) / 2);
    var cy = sy + Math.floor((sh - side) / 2);
    var c = makeCanvas(size, size);
    var g = ctx2d(c);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, cx, cy, side, side, 0, 0, size, size);
    return c;
  }

  function rotated(src, size, turns) {
    if (!turns) return src;
    var c = makeCanvas(size, size);
    var g = ctx2d(c);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.translate(size / 2, size / 2);
    g.rotate(turns * Math.PI / 2);
    g.drawImage(src, -size / 2, -size / 2, size, size);
    return c;
  }

  // 官方模板：底面格需顺时针 90°，顶面格需顺时针 270°，其余保持不变。
  var TEMPLATE_TURNS = { bottom: 1, top: 3, east: 0, south: 0, west: 0, north: 0 };

  function templateToFaces(img, faceSize, onProgress) {
    var w = img.naturalWidth || img.width;
    var h = img.naturalHeight || img.height;
    if (w % 3 !== 0 || h % 2 !== 0) throw new Error('立方体贴图尺寸应为 3:2 且能被 3、2 整除，当前 ' + w + '×' + h);
    var cellW = w / 3, cellH = h / 2;
    // 格子接近正方形（差 8% 以内）就按居中裁剪处理，只有真正变形的才报错
    if (Math.abs(cellW - cellH) / Math.min(cellW, cellH) > 0.08) {
      throw new Error('立方体贴图六格不是正方形：' + w + '×' + h + '（单格 ' + cellW + '×' + cellH + '）');
    }
    var xs = splitSpans(w, 3), ys = splitSpans(h, 2);
    var cells = [];
    for (var row = 0; row < 2; row++) {
      for (var col = 0; col < 3; col++) {
        var sp = xs[col], sy = ys[row];
        var sq = fitSquare(img, sp[0], sy[0], sp[1] - sp[0], sy[1] - sy[0], faceSize);
        cells.push(sq);
      }
    }
    var faces = {};
    for (var i = 0; i < FACE_ORDER.length; i++) {
      var face = FACE_ORDER[i];
      var cellImg = cells[TEMPLATE_CELL_FOR_FACE[face]];
      faces[face] = rotated(cellImg, faceSize, TEMPLATE_TURNS[face]);
      if (onProgress) onProgress((i + 1) / 6, '正在处理' + FACE_LABELS[face] + '…');
    }
    return { faces: faces, supersample: 1 };
  }

  function plainToFaces(img, faceSize, onProgress) {
    var w = img.naturalWidth || img.width;
    var h = img.naturalHeight || img.height;
    var xs = splitSpans(w, 3), ys = splitSpans(h, 2);
    var faces = {};
    for (var row = 0; row < 2; row++) {
      for (var col = 0; col < 3; col++) {
        var face = FACE_ORDER[row * 3 + col];
        var sx = xs[col], sy = ys[row];
        faces[face] = fitSquare(img, sx[0], sy[0], sx[1] - sx[0], sy[1] - sy[0], faceSize);
        if (onProgress) onProgress((row * 3 + col + 1) / 6, '正在切分' + FACE_LABELS[face] + '…');
      }
    }
    return { faces: faces, supersample: 1 };
  }

  function composeSky(faces, size) {
    var c = makeCanvas(size * 3, size * 2);
    var g = ctx2d(c);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    for (var i = 0; i < FACE_ORDER.length; i++) {
      var row = Math.floor(i / 3), col = i % 3;
      g.drawImage(faces[FACE_ORDER[i]], col * size, row * size, size, size);
    }
    return c;
  }

  /* ---------------- 接缝检查 ---------------- */

  function norm(v) {
    var l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1e-12;
    return [v[0] / l, v[1] / l, v[2] / l];
  }

  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

  var OUT_TO_NAME = {};
  FACE_ORDER.forEach(function (f) {
    var o = CUBE_BASIS[f].out;
    OUT_TO_NAME[o[0] + ',' + o[1] + ',' + o[2]] = f;
  });

  function nameOf(vec) {
    var key = Math.round(vec[0]) + ',' + Math.round(vec[1]) + ',' + Math.round(vec[2]);
    return OUT_TO_NAME[key];
  }

  function neighborFor(face, edge) {
    var b = CUBE_BASIS[face];
    var v;
    if (edge === 'top') v = [-b.down[0], -b.down[1], -b.down[2]];
    else if (edge === 'bottom') v = b.down;
    else if (edge === 'left') v = [-b.right[0], -b.right[1], -b.right[2]];
    else v = b.right;
    return nameOf(v);
  }

  function uvOnFace(dir, face) {
    var b = CUBE_BASIS[face];
    var d = norm(dir);
    var denom = dot(d, b.out);
    if (denom <= 1e-6) return null;
    var u = 0.5 + 0.5 * dot(d, b.right) / denom;
    var v = 0.5 + 0.5 * dot(d, b.down) / denom;
    return [Math.max(0, Math.min(1, u)), Math.max(0, Math.min(1, v))];
  }

  function bilinear(data, w, h, u, v) {
    var px = u * w - 0.5, py = v * h - 0.5;
    var x0 = Math.floor(px), y0 = Math.floor(py);
    var fx = px - x0, fy = py - y0;
    var x0m = x0 < 0 ? 0 : (x0 > w - 1 ? w - 1 : x0);
    var x1m = x0 + 1 < 0 ? 0 : (x0 + 1 > w - 1 ? w - 1 : x0 + 1);
    var y0m = y0 < 0 ? 0 : (y0 > h - 1 ? h - 1 : y0);
    var y1m = y0 + 1 < 0 ? 0 : (y0 + 1 > h - 1 ? h - 1 : y0 + 1);
    var i00 = (y0m * w + x0m) * 4, i10 = (y0m * w + x1m) * 4;
    var i01 = (y1m * w + x0m) * 4, i11 = (y1m * w + x1m) * 4;
    var w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
    return [
      data[i00] * w00 + data[i10] * w10 + data[i01] * w01 + data[i11] * w11,
      data[i00 + 1] * w00 + data[i10 + 1] * w10 + data[i01 + 1] * w01 + data[i11 + 1] * w11,
      data[i00 + 2] * w00 + data[i10 + 2] * w10 + data[i01 + 2] * w01 + data[i11 + 2] * w11
    ];
  }

  function checkSeams(faces, size) {
    var arrays = {};
    FACE_ORDER.forEach(function (f) {
      var g = ctx2d(faces[f], true);
      arrays[f] = { data: g.getImageData(0, 0, size, size).data, w: size, h: size };
    });
    var N = Math.max(16, Math.min(size, 96));
    var edges = [];
    var checked = {};

    FACE_ORDER.forEach(function (face) {
      var b = CUBE_BASIS[face];
      ['top', 'bottom', 'left', 'right'].forEach(function (edge) {
        var nb = neighborFor(face, edge);
        if (!nb) return;
        var key = [face, nb].sort().join('|');
        if (checked[key]) return;
        checked[key] = true;

        var meanAcc = 0, maxDiff = 0, cnt = 0;
        for (var i = 0; i < N; i++) {
          var t = (i + 0.5) / N;
          var s = 2 * t - 1;
          var dir;
          var u, v;
          if (edge === 'top') { dir = [b.out[0] - b.down[0] + s * b.right[0], b.out[1] - b.down[1] + s * b.right[1], b.out[2] - b.down[2] + s * b.right[2]]; u = t; v = 0; }
          else if (edge === 'bottom') { dir = [b.out[0] + b.down[0] + s * b.right[0], b.out[1] + b.down[1] + s * b.right[1], b.out[2] + b.down[2] + s * b.right[2]]; u = t; v = 1; }
          else if (edge === 'left') { dir = [b.out[0] - b.right[0] + s * b.down[0], b.out[1] - b.right[1] + s * b.down[1], b.out[2] - b.right[2] + s * b.down[2]]; u = 0; v = t; }
          else { dir = [b.out[0] + b.right[0] + s * b.down[0], b.out[1] + b.right[1] + s * b.down[1], b.out[2] + b.right[2] + s * b.down[2]]; u = 1; v = t; }

          var own = bilinear(arrays[face].data, size, size, Math.min(u, 1), Math.min(v, 1));
          var nuv = uvOnFace(dir, nb);
          if (!nuv) continue;
          var other = bilinear(arrays[nb].data, size, size, nuv[0], nuv[1]);
          for (var k = 0; k < 3; k++) {
            var d = Math.abs(own[k] - other[k]);
            meanAcc += d; if (d > maxDiff) maxDiff = d; cnt++;
          }
        }
        edges.push({
          faceA: face, edgeA: edge, faceB: nb,
          meanDiff: cnt ? meanAcc / cnt : 0,
          maxDiff: maxDiff
        });
      });
    });

    var meanOfMeans = edges.length ? edges.reduce(function (s, e) { return s + e.meanDiff; }, 0) / edges.length : 0;
    var score = Math.max(0, Math.min(100, 100 - meanOfMeans * 100 / 64));
    var worst = edges.length ? edges.reduce(function (a, b) { return b.meanDiff > a.meanDiff ? b : a; }) : null;
    var level;
    if (!worst || worst.meanDiff < 2) level = '很好：相邻面衔接自然，几乎没有可见接缝。';
    else if (worst.meanDiff < 6) level = '良好：存在轻微色差，正常视角下基本看不出接缝。';
    else if (worst.meanDiff < 12) level = '一般：部分边存在可见接缝，可能是原图内容本身不连续。';
    else level = '较差：相邻面差异明显，可能出现黑边或断线，请检查图片类型与布局。';
    return { score: score, edges: edges, worst: worst, level: level };
  }

  return {
    FACE_ORDER: FACE_ORDER,
    FACE_LABELS: FACE_LABELS,
    FACE_SIZES: FACE_SIZES,
    CUBE_BASIS: CUBE_BASIS,
    makeCanvas: makeCanvas,
    ctx2d: ctx2d,
    loadImageFile: loadImageFile,
    detectImage: detectImage,
    equirectToFaces: equirectToFaces,
    templateToFaces: templateToFaces,
    plainToFaces: plainToFaces,
    composeSky: composeSky,
    checkSeams: checkSeams
  };
})();
