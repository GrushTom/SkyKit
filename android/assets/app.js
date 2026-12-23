/* SkyKit Android - 界面与导出逻辑 */
'use strict';

(function () {

  var $ = function (id) { return document.getElementById(id); };

  var MC_PACK_FORMAT = {
    '1.21.4': 46, '1.21': 34, '1.20.2': 18, '1.20': 15, '1.19.4': 13,
    '1.18.2': 9, '1.16.5': 6, '1.12.2': 3, '1.8.9': 1
  };

  var MODERN = { dir: 'assets/minecraft/optifine/sky/world0', tex: 'sky0.png', prop: 'sky0.properties' };
  var LEGACY = { dir: 'assets/minecraft/mcpatcher/sky/world0', tex: 'sky1.png', prop: 'sky1.properties' };

  var ALWAYS_ON_TIMES = ['05:00', '06:00', '04:00', '05:00'];

  var state = {
    img: null,
    fileName: '',
    detection: null,
    kind: 'auto',
    faceSize: 1024,
    result: null,
    view: '2d',
    viewer: null,
    autoRotate: true,
    busy: false
  };

  /* ---------------- 小工具 ---------------- */

  var toastTimer = 0;
  function toast(msg, isErr) {
    var el = $('toast');
    el.textContent = msg;
    el.className = 'toast show' + (isErr ? ' err' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = 'toast'; }, isErr ? 4200 : 2400);
  }

  function humanSize(n) {
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(2) + ' MB';
  }

  function fmtTime(t) {
    if (!/^\d{2}:\d{2}$/.test(t || '')) return null;
    var p = t.split(':');
    var h = parseInt(p[0], 10), m = parseInt(p[1], 10);
    if (h < 0 || h > 23 || m < 0 || m > 59) return null;
    return t;
  }

  function segSelect(container, attr, value) {
    var btns = container.querySelectorAll('button');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('on', btns[i].getAttribute(attr) === String(value));
    }
  }

  /* ---------------- 导入 ---------------- */

  async function onFile(file) {
    if (!file) return;
    if (!/^image\//.test(file.type) && !/\.(png|jpe?g|webp)$/i.test(file.name)) {
      toast('请选择 PNG / JPG / WebP 图片', true);
      return;
    }
    try {
      var img = await SK.loadImageFile(file);
    } catch (e) {
      toast(e.message, true);
      return;
    }
    state.img = img;
    state.fileName = file.name || 'image';
    state.result = null;
    stopViewer();
    $('btnExport').disabled = true;
    $('cardPreview').classList.add('hidden');
    $('cardSky').classList.add('hidden');
    $('cardPack').classList.add('hidden');

    var w = img.naturalWidth, h = img.naturalHeight;
    var det = SK.detectImage(img);
    state.detection = det;

    var thumbUrl = URL.createObjectURL(file);
    $('srcThumb').onload = function () { URL.revokeObjectURL(thumbUrl); };
    $('srcThumb').src = thumbUrl;
    $('srcThumb').classList.remove('hidden');

    var kindLabel = {
      equirectangular: '360° 全景图 (2:1)',
      cubemap: '立方体贴图 (3:2)',
      plain: '普通图片 (3×2 六等分)'
    }[det.kind];

    var html = '<div class="line"><b>' + escapeHtml(file.name) + '</b> · ' + humanSize(file.size) + '</div>';
    html += '<div class="line">尺寸 ' + w + '×' + h + ' · 比例 ' + det.ratio.toFixed(3) + ':1</div>';
    html += '<div class="line">识别为：<b>' + kindLabel + '</b>（置信度 ' + Math.round(det.confidence * 100) + '%）</div>';
    html += '<div class="line">' + escapeHtml(det.reason) + '</div>';
    if (det.note) html += '<div class="line">' + escapeHtml(det.note) + '</div>';
    $('fileMeta').innerHTML = html;
    $('fileMeta').classList.remove('hidden');

    $('detectTag').textContent = det.needsUserChoice ? '需手动选择类型' : kindLabel;
    $('detectTag').className = 'tag ' + (det.needsUserChoice ? 'warn' : 'ok');

    if (det.needsUserChoice) {
      state.kind = 'auto';
      segSelect($('kindSeg'), 'data-kind', 'auto');
    } else if (det.kind && det.kind !== 'auto') {
      state.kind = det.kind;
      segSelect($('kindSeg'), 'data-kind', det.kind);
    }
    var suggested = det.suggestedFaceSize;
    if (SK.FACE_SIZES.indexOf(suggested) >= 0) {
      state.faceSize = suggested;
      segSelect($('sizeSeg'), 'data-size', suggested);
    }
    $('btnConvert').disabled = false;
    updateKindHint();
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function updateKindHint() {
    var hints = {
      auto: '自动检测：2:1 判为全景，3:2 判为立方体贴图，其余按普通图片处理。',
      equirectangular: '360° 全景图：图片左中右为经度 360°，中线为地平线，中心经线朝北。',
      cubemap: '官方 3×2 立方体贴图模板：六格朝向不同，会自动旋转对齐 OptiFine 天空。',
      plain: '普通图片：按 3×2 六等分依次对应 底面/顶面/东面/南面/西面/北面，不旋转。'
    };
    $('kindHint').textContent = hints[state.kind] || hints.auto;
  }

  /* ---------------- 转换 ---------------- */

  function setProgress(p, text) {
    $('prog').classList.remove('hidden');
    $('progBar').style.width = Math.round(p * 100) + '%';
    if (text) $('progText').textContent = text;
  }

  async function convert() {
    if (!state.img || state.busy) return;
    state.busy = true;
    // 先释放上一次的结果，避免连续转换时内存峰值翻倍
    state.result = null;
    stopViewer();
    $('btnConvert').disabled = true;
    $('btnExport').disabled = true;
    setProgress(0.02, '准备中…');

    try {
      var kind = state.kind === 'auto' ? (state.detection ? state.detection.kind : 'plain') : state.kind;
      if (state.kind === 'auto' && state.detection && state.detection.needsUserChoice) {
        throw new Error('无法自动判断图片类型，请在「图片类型」里手动选择。');
      }

      var size = state.faceSize;
      var out;
      if (kind === 'equirectangular') {
        setProgress(0.05, '正在把 360° 全景图投影成六面…');
        out = await SK.equirectToFaces(state.img, size, function (p, msg) {
          setProgress(0.05 + p * 0.72, msg);
        });
      } else if (kind === 'cubemap') {
        setProgress(0.2, '正在解析 3×2 立方体贴图模板…');
        out = SK.templateToFaces(state.img, size);
      } else {
        setProgress(0.2, '正在按 3×2 六等分切图…');
        out = SK.plainToFaces(state.img, size);
      }

      setProgress(0.82, '正在拼接天空贴图…');
      await new Promise(function (r) { setTimeout(r, 16); });
      var sky = SK.composeSky(out.faces, size);

      setProgress(0.9, '正在检查六面接缝…');
      await new Promise(function (r) { setTimeout(r, 16); });
      var seam = SK.checkSeams(out.faces, size);

      state.result = { kind: kind, faceSize: size, faces: out.faces, sky: sky, seam: seam, supersample: out.supersample };

      setProgress(1, '转换完成');
      renderPreview();
      $('cardPreview').classList.remove('hidden');
      $('cardSky').classList.remove('hidden');
      $('cardPack').classList.remove('hidden');
      $('btnExport').disabled = false;
      $('cardPreview').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      toast(e && e.message ? e.message : String(e), true);
      $('progText').textContent = '转换失败';
      $('progBar').style.width = '0%';
    } finally {
      state.busy = false;
      $('btnConvert').disabled = false;
      setTimeout(function () { $('prog').classList.add('hidden'); }, 1200);
    }
  }

  /* ---------------- 预览 ---------------- */

  function renderPreview() {
    var r = state.result;
    if (!r) return;

    var c2d = $('sky2d');
    c2d.width = r.sky.width;
    c2d.height = r.sky.height;
    var g = c2d.getContext('2d');
    g.clearRect(0, 0, c2d.width, c2d.height);
    g.drawImage(r.sky, 0, 0);

    var seam = r.seam;
    $('seamTag').textContent = '接缝评分 ' + seam.score.toFixed(1);
    $('seamTag').className = 'tag ' + (seam.score >= 90 ? 'ok' : (seam.score >= 70 ? '' : 'warn'));

    var worst = seam.worst;
    var html = '<div><b>接缝评分 ' + seam.score.toFixed(1) + '/100</b> · ' + escapeHtml(seam.level) + '</div>';
    if (worst) {
      html += '<div>最明显的接缝：' + SK.FACE_LABELS[worst.faceA] + ' ↔ ' + SK.FACE_LABELS[worst.faceB] +
        '（平均差异 ' + worst.meanDiff.toFixed(1) + '，最大 ' + worst.maxDiff.toFixed(0) + '）</div>';
    }
    html += '<div>天空总图 ' + r.sky.width + '×' + r.sky.height + ' · 单面 ' + r.faceSize + 'px' +
      (r.supersample > 1 ? ' · ' + r.supersample + '× 超采样' : '') + '</div>';
    $('seamBox').innerHTML = html;

    if (state.view === '3d') startViewer();
  }

  function startViewer() {
    if (!state.result) return;
    stopViewer();
    try {
      state.viewer = Sky3D.create($('sky3d'), state.result.faces);
      state.viewer.setAuto(state.autoRotate);
      state.viewer.start();
    } catch (e) {
      toast(e.message, true);
      setView('2d');
    }
  }

  function stopViewer() {
    if (state.viewer) {
      try { state.viewer.dispose(); } catch (e) { }
      state.viewer = null;
    }
  }

  function setView(view) {
    state.view = view;
    segSelect($('viewSeg'), 'data-view', view);
    $('view2d').classList.toggle('hidden', view !== '2d');
    $('view3d').classList.toggle('hidden', view !== '3d');
    if (view === '3d') startViewer(); else stopViewer();
  }

  /* ---------------- 导出 ---------------- */

  function currentLayout() {
    return $('mcVersion').value === '1.8.9' ? LEGACY : MODERN;
  }

  function buildProperties(layout) {
    var useFade = $('fade').checked;
    var lines = ['# OptiFine 自定义天空配置（由 SkyKit 生成）'];
    var times;
    if (useFade) {
      times = [$('fadeInStart').value, $('fadeInEnd').value, $('fadeOutStart').value, $('fadeOutEnd').value];
      for (var i = 0; i < 4; i++) {
        if (!fmtTime(times[i])) throw new Error('时间格式必须是 hh:mm（24 小时制）');
      }
      lines.push('# 时间格式：hh:mm（24 小时制），按日出/日落淡入淡出。');
    } else {
      times = ALWAYS_ON_TIMES;
      lines.push('# 已关闭昼夜淡入淡出：使用“全天可见”时间，天空在 06:00-04:00 保持完全可见，');
      lines.push('# 04:00-06:00 为黎明柔和过渡（OptiFine 要求四段时长之和为 24000，无法做到严格 24h 恒亮）。');
    }
    var speed = parseFloat($('speed').value);
    lines.push('source=./' + layout.tex);
    lines.push('blend=' + $('blend').value);
    lines.push('rotate=' + ($('rotate').checked ? 'true' : 'false'));
    lines.push('speed=' + String(speed));
    lines.push('startFadeIn=' + times[0]);
    lines.push('endFadeIn=' + times[1]);
    lines.push('startFadeOut=' + times[2]);
    lines.push('endFadeOut=' + times[3]);
    lines.push('');
    return lines.join('\n');
  }

  function buildReadme(name, layout, version, faceSize) {
    var legacyNote = layout === LEGACY
      ? ['注意：本资源包面向 Minecraft 1.8.9，使用 OptiFine 旧版 sky 目录，', '天空文件编号从 sky1 开始（sky0.* 不会被 1.8.9 读取）。']
      : [];
    return [
      name,
      '',
      '这是一个 Minecraft Java 版 OptiFine 自定义天空资源包，由 SkyKit 安卓版生成。',
      '',
      '安装方法：',
      '1. 把本 ZIP 放进 .minecraft/resourcepacks/（手机端为 FCL/PojavLauncher 的 resourcepacks 目录）；',
      '2. 启动游戏，在 选项 → 资源包 中启用并置顶；',
      '3. 安装 OptiFine，并在 视频设置 → 质量 → 自定义天空 中开启。',
      '',
      '文件说明：',
      '  ' + layout.dir + '/' + layout.tex + '  天空六面贴图（3 列 × 2 行）',
      '  ' + layout.dir + '/' + layout.prop + '  天空参数',
      '  cubemap/*.png  六个独立面（方便二次编辑，游戏不读取）',
      '',
      '目标版本：Minecraft ' + version + '，pack_format ' + MC_PACK_FORMAT[version] + '，单面 ' + faceSize + 'px。',
      '格子顺序：底面、顶面、东面 / 南面、西面、北面。'
    ].concat(legacyNote, ['', '由 SkyKit 生成（移植自 GrushTom/mcSkyOverlayMaker，MIT）。']).join('\n');
  }

  function canvasToBytes(canvas) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (!blob) { reject(new Error('PNG 编码失败')); return; }
        blob.arrayBuffer().then(function (buf) { resolve(new Uint8Array(buf)); }, reject);
      }, 'image/png');
    });
  }

  async function buildZip() {
    var r = state.result;
    if (!r) throw new Error('请先转换图片');

    var name = ($('packName').value || '').trim() || 'MySkyPack';
    var desc = ($('packDesc').value || '').trim() || name;
    var version = $('mcVersion').value;
    var layout = currentLayout();
    var packFormat = MC_PACK_FORMAT[version] || 46;

    var entries = [];

    var mcmeta = { pack: { pack_format: packFormat, description: desc } };
    entries.push({ name: 'pack.mcmeta', data: ZIP.textToBytes(JSON.stringify(mcmeta, null, 2) + '\n') });
    entries.push({ name: 'README.txt', data: ZIP.textToBytes(buildReadme(name, layout, version, r.faceSize)) });

    setDockNote('正在编码天空贴图…');
    var skyBytes = await canvasToBytes(r.sky);
    entries.push({ name: layout.dir + '/' + layout.tex, data: skyBytes });

    entries.push({ name: layout.dir + '/' + layout.prop, data: ZIP.textToBytes(buildProperties(layout)) });

    if ($('exportFaces').checked) {
      for (var i = 0; i < SK.FACE_ORDER.length; i++) {
        var face = SK.FACE_ORDER[i];
        setDockNote('正在编码' + SK.FACE_LABELS[face] + '…');
        entries.push({ name: 'cubemap/' + face + '.png', data: await canvasToBytes(r.faces[face]) });
      }
    }

    setDockNote('正在打包 ZIP…');
    var blob = ZIP.build(entries);
    return { blob: blob, name: name.replace(/[\\/:*?"<>|]/g, '_') + '.zip', size: blob.size };
  }

  function setDockNote(text) { $('dockNote').textContent = text; }

  function bytesToBase64(bytes) {
    var s = '';
    var CH = 0x8000;
    for (var i = 0; i < bytes.length; i += CH) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    }
    return btoa(s);
  }

  function hasBridge() {
    return typeof window.Android !== 'undefined' && window.Android && typeof window.Android.saveBegin === 'function';
  }

  async function saveBlob(blob, fileName) {
    if (!hasBridge()) {
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = fileName;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      return '浏览器下载';
    }
    if (!window.Android.saveBegin(fileName)) throw new Error('无法创建文件，请检查存储权限');
    var CH = 256 * 1024;
    for (var pos = 0; pos < blob.size; pos += CH) {
      var buf = new Uint8Array(await blob.slice(pos, pos + CH).arrayBuffer());
      if (!window.Android.saveChunk(bytesToBase64(buf))) throw new Error('写入文件失败');
      setDockNote('正在写入 ' + Math.min(100, Math.round((pos + CH) / blob.size * 100)) + '%…');
      await new Promise(function (r) { setTimeout(r, 0); });
    }
    var path = window.Android.saveEnd();
    if (!path) throw new Error('保存失败');
    return path;
  }

  async function exportPack() {
    if (!state.result || state.busy) return;
    var btn = $('btnExport');
    state.busy = true;
    btn.disabled = true;
    btn.textContent = '正在生成…';
    try {
      var out = await buildZip();
      setDockNote('正在保存 ' + humanSize(out.size) + '…');
      var where = await saveBlob(out.blob, out.name);
      setDockNote('已保存：' + where);
      toast('已保存 ' + out.name + '（' + humanSize(out.size) + '）');
      if (hasBridge() && window.Android.shareLast) window.Android.shareLast();
    } catch (e) {
      setDockNote('导出失败');
      toast(e && e.message ? e.message : String(e), true);
    } finally {
      state.busy = false;
      btn.disabled = false;
      btn.textContent = '生成资源包 ZIP';
    }
  }

  /* ---------------- 事件绑定 ---------------- */

  function bind() {
    $('file').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (f) onFile(f);
      e.target.value = '';
    });

    $('kindSeg').addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      state.kind = b.getAttribute('data-kind');
      segSelect($('kindSeg'), 'data-kind', state.kind);
      updateKindHint();
    });

    $('sizeSeg').addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      state.faceSize = parseInt(b.getAttribute('data-size'), 10);
      segSelect($('sizeSeg'), 'data-size', state.faceSize);
    });

    $('viewSeg').addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      setView(b.getAttribute('data-view'));
    });

    $('btnConvert').addEventListener('click', convert);
    $('btnExport').addEventListener('click', exportPack);

    $('btnAuto').addEventListener('click', function () {
      state.autoRotate = !state.autoRotate;
      this.textContent = state.autoRotate ? '暂停旋转' : '继续旋转';
      if (state.viewer) state.viewer.setAuto(state.autoRotate);
    });

    $('btnResetView').addEventListener('click', function () {
      if (state.viewer) state.viewer.reset();
    });

    $('speed').addEventListener('input', function () {
      $('speedVal').textContent = this.value;
    });

    $('fade').addEventListener('change', function () {
      $('times').classList.toggle('hidden', !this.checked);
    });

    $('mcVersion').addEventListener('change', function () {
      var v = this.value;
      $('layoutHint').textContent = v === '1.8.9'
        ? '1.8.9 使用 OptiFine 旧版布局：mcpatcher/sky/world0/sky1.png 与 sky1.properties。'
        : '使用 OptiFine 现代布局：optifine/sky/world0/sky0.png 与 sky0.properties。';
    });

    document.addEventListener('visibilitychange', function () {
      if (!state.viewer) return;
      if (document.hidden) state.viewer.stop(); else state.viewer.start();
    });
  }

  // 调试钩子：仅用于自动化测试，不参与界面逻辑。
  window.__skykit = { state: state, onFile: onFile, convert: convert, buildZip: buildZip };

  document.addEventListener('DOMContentLoaded', function () {
    bind();
    $('layoutHint').textContent = '使用 OptiFine 现代布局：optifine/sky/world0/sky0.png 与 sky0.properties。';
    updateKindHint();
    segSelect($('kindSeg'), 'data-kind', 'auto');
    segSelect($('sizeSeg'), 'data-size', 1024);
    segSelect($('viewSeg'), 'data-view', '2d');
    $('speedVal').textContent = '1';
  });
})();
