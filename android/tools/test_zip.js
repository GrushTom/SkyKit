const fs = require('fs');
const vm = require('vm');
const path = require('path');

const dir = path.join(__dirname, '..', 'assets');
const code = fs.readFileSync(path.join(dir, 'zip.js'), 'utf8');
const ctx = { TextEncoder, Blob, Date, Uint8Array, console };
vm.createContext(ctx);
vm.runInContext(code, ctx);
const ZIP = vm.runInContext('ZIP', ctx);

const entries = [
  { name: 'pack.mcmeta', data: ZIP.textToBytes('{"pack":{"pack_format":46,"description":"测试"}}\n') },
  { name: 'assets/minecraft/optifine/sky/world0/sky0.properties', data: ZIP.textToBytes('source=./sky0.png\nblend=add\n') },
  { name: 'cubemap/north.png', data: new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4]) }
];

const blob = ZIP.build(entries);
blob.arrayBuffer().then((buf) => {
  fs.writeFileSync(path.join(__dirname, 'test.zip'), Buffer.from(buf));
  console.log('zip bytes:', buf.byteLength);
});
