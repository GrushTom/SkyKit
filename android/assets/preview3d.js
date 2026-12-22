/* SkyKit Android - 3D 天空预览（原生 WebGL，无外部依赖） */
'use strict';

var Sky3D = (function () {

  var VERT = [
    'attribute vec3 aPos;',
    'attribute vec2 aUV;',
    'uniform mat4 uProj;',
    'uniform mat4 uView;',
    'varying vec2 vUV;',
    'void main() {',
    '  vUV = aUV;',
    '  gl_Position = uProj * uView * vec4(aPos, 1.0);',
    '}'
  ].join('\n');

  var FRAG = [
    'precision mediump float;',
    'uniform sampler2D uTex;',
    'varying vec2 vUV;',
    'void main() {',
    '  gl_FragColor = texture2D(uTex, vUV);',
    '}'
  ].join('\n');

  function compile(gl, type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error('着色器编译失败：' + gl.getShaderInfoLog(s));
    }
    return s;
  }

  function perspective(out, fovy, aspect, near, far) {
    var f = 1 / Math.tan(fovy / 2);
    out[0] = f / aspect; out[1] = 0; out[2] = 0; out[3] = 0;
    out[4] = 0; out[5] = f; out[6] = 0; out[7] = 0;
    out[8] = 0; out[9] = 0; out[10] = (far + near) / (near - far); out[11] = -1;
    out[12] = 0; out[13] = 0; out[14] = 2 * far * near / (near - far); out[15] = 0;
    return out;
  }

  function viewFromYawPitch(out, yaw, pitch) {
    var cy = Math.cos(pitch), sy = Math.sin(pitch);
    var fx = Math.sin(yaw) * cy, fy = sy, fz = -Math.cos(yaw) * cy;
    // right = normalize(cross(forward, worldUp))
    var rx = -fz, ry = 0, rz = fx;
    var rl = Math.sqrt(rx * rx + rz * rz) || 1;
    rx /= rl; rz /= rl;
    // up = cross(right, forward)
    var ux = ry * fz - rz * fy;
    var uy = rz * fx - rx * fz;
    var uz = rx * fy - ry * fx;
    out[0] = rx; out[4] = ry; out[8] = rz; out[12] = 0;
    out[1] = ux; out[5] = uy; out[9] = uz; out[13] = 0;
    out[2] = -fx; out[6] = -fy; out[10] = -fz; out[14] = 0;
    out[3] = 0; out[7] = 0; out[11] = 0; out[15] = 1;
    return out;
  }

  function create(canvas, faces) {
    var gl = canvas.getContext('webgl', { antialias: true, alpha: false, preserveDrawingBuffer: true })
      || canvas.getContext('experimental-webgl', { preserveDrawingBuffer: true });
    if (!gl) throw new Error('这台设备的 WebView 不支持 WebGL，请使用 2D 预览。');

    var prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('着色器链接失败');
    gl.useProgram(prog);

    var aPos = gl.getAttribLocation(prog, 'aPos');
    var aUV = gl.getAttribLocation(prog, 'aUV');
    var uProj = gl.getUniformLocation(prog, 'uProj');
    var uView = gl.getUniformLocation(prog, 'uView');
    var uTex = gl.getUniformLocation(prog, 'uTex');

    var order = SK.FACE_ORDER;
    var positions = [], uvs = [], indices = [];
    for (var fi = 0; fi < order.length; fi++) {
      var b = SK.CUBE_BASIS[order[fi]];
      var corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (var c = 0; c < 4; c++) {
        var a = corners[c][0], d = corners[c][1];
        positions.push(
          b.out[0] + a * b.right[0] + d * b.down[0],
          b.out[1] + a * b.right[1] + d * b.down[1],
          b.out[2] + a * b.right[2] + d * b.down[2]
        );
        uvs.push((a + 1) / 2, (d + 1) / 2);
      }
      var base = fi * 4;
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }

    var posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW);

    var uvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uvs), gl.STATIC_DRAW);

    var idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);

    var textures = [];
    for (var i = 0; i < order.length; i++) {
      var tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, faces[order[i]]);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      textures.push(tex);
    }

    gl.disable(gl.CULL_FACE);
    gl.disable(gl.DEPTH_TEST);
    gl.clearColor(0.05, 0.06, 0.08, 1);

    var proj = new Float32Array(16);
    var view = new Float32Array(16);
    var yaw = 0.6, pitch = 0.12;
    var auto = true;
    var raf = 0, running = false, dragging = false, lastX = 0, lastY = 0;
    var lastT = 0;

    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = Math.max(1, Math.round(canvas.clientWidth * dpr));
      var h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w; canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    }

    function draw(t) {
      if (!running) return;
      raf = requestAnimationFrame(draw);
      if (auto && !dragging) {
        var dt = lastT ? (t - lastT) / 1000 : 0.016;
        yaw += dt * 0.12;
      }
      lastT = t;

      resize();
      var aspect = canvas.width / Math.max(1, canvas.height);
      perspective(proj, Math.PI / 2.2, aspect, 0.05, 10);
      viewFromYawPitch(view, yaw, pitch);

      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog);
      gl.uniformMatrix4fv(uProj, false, proj);
      gl.uniformMatrix4fv(uView, false, view);

      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
      gl.enableVertexAttribArray(aUV);
      gl.vertexAttribPointer(aUV, 2, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
      for (var i = 0; i < textures.length; i++) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, textures[i]);
        gl.uniform1i(uTex, 0);
        gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, i * 6 * 2);
      }
    }

    function onDown(x, y) { dragging = true; lastX = x; lastY = y; }
    function onMove(x, y) {
      if (!dragging) return;
      yaw -= (x - lastX) * 0.005;
      pitch += (y - lastY) * 0.005;
      var lim = Math.PI / 2 - 0.06;
      pitch = Math.max(-lim, Math.min(lim, pitch));
      lastX = x; lastY = y;
    }
    function onUp() { dragging = false; }

    canvas.addEventListener('pointerdown', function (e) { onDown(e.clientX, e.clientY); canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', function (e) { onMove(e.clientX, e.clientY); });
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('touchstart', function (e) { if (e.touches[0]) onDown(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
    canvas.addEventListener('touchmove', function (e) { if (e.touches[0]) { onMove(e.touches[0].clientX, e.touches[0].clientY); if (e.cancelable) e.preventDefault(); } }, { passive: false });
    canvas.addEventListener('touchend', onUp);

    return {
      start: function () { if (running) return; running = true; lastT = 0; raf = requestAnimationFrame(draw); },
      stop: function () { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; },
      setAuto: function (v) { auto = !!v; },
      reset: function () { yaw = 0.6; pitch = 0.12; },
      dispose: function () {
        this.stop();
        for (var i = 0; i < textures.length; i++) gl.deleteTexture(textures[i]);
        gl.deleteBuffer(posBuf); gl.deleteBuffer(uvBuf); gl.deleteBuffer(idxBuf);
        gl.deleteProgram(prog);
      }
    };
  }

  return { create: create };
})();
