/* 极简 ZIP 写入器（STORE，无压缩）。
 * PNG 本身已压缩，直接存储体积几乎不变，且省去引入 deflate 依赖。
 */
'use strict';

var ZIP = (function () {

  var TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(buf) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < buf.length; i++) c = TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function dosTime(d) {
    return ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF;
  }
  function dosDate(d) {
    return (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF;
  }

  function writer(size) {
    var buf = new Uint8Array(size);
    var p = 0;
    return {
      u16: function (v) { buf[p++] = v & 0xFF; buf[p++] = (v >>> 8) & 0xFF; },
      u32: function (v) {
        buf[p++] = v & 0xFF; buf[p++] = (v >>> 8) & 0xFF;
        buf[p++] = (v >>> 16) & 0xFF; buf[p++] = (v >>> 24) & 0xFF;
      },
      bytes: function (b) { buf.set(b, p); p += b.length; },
      done: function () { return buf; }
    };
  }

  function encodeName(name) {
    return new TextEncoder().encode(name);
  }

  /** entries: [{name: string, data: Uint8Array}] -> Blob */
  function build(entries) {
    var now = new Date();
    var time = dosTime(now), date = dosDate(now);
    var parts = [];
    var central = [];
    var offset = 0;

    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      var name = encodeName(e.name);
      var data = e.data;
      var crc = crc32(data);

      var local = writer(30 + name.length);
      local.u32(0x04034b50);
      local.u16(20);        // version needed
      local.u16(0x0800);    // UTF-8 flag
      local.u16(0);         // method: store
      local.u16(time);
      local.u16(date);
      local.u32(crc);
      local.u32(data.length);
      local.u32(data.length);
      local.u16(name.length);
      local.u16(0);
      local.bytes(name);

      var localBytes = local.done();
      parts.push(localBytes);
      parts.push(data);

      var cd = writer(46 + name.length);
      cd.u32(0x02014b50);
      cd.u16(20);           // version made by
      cd.u16(20);           // version needed
      cd.u16(0x0800);
      cd.u16(0);
      cd.u16(time);
      cd.u16(date);
      cd.u32(crc);
      cd.u32(data.length);
      cd.u32(data.length);
      cd.u16(name.length);
      cd.u16(0);
      cd.u16(0);
      cd.u16(0);
      cd.u16(0);
      cd.u32(0);            // external attrs
      cd.u32(offset);
      cd.bytes(name);
      central.push(cd.done());

      offset += localBytes.length + data.length;
    }

    var cdSize = central.reduce(function (s, b) { return s + b.length; }, 0);
    var end = writer(22);
    end.u32(0x06054b50);
    end.u16(0);
    end.u16(0);
    end.u16(entries.length);
    end.u16(entries.length);
    end.u32(cdSize);
    end.u32(offset);
    end.u16(0);

    return new Blob(parts.concat(central, [end.done()]), { type: 'application/zip' });
  }

  function textToBytes(text) {
    return new TextEncoder().encode(text);
  }

  return { build: build, crc32: crc32, textToBytes: textToBytes };
})();
