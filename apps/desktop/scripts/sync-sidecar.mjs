// Copies the freshly built Python sidecar into the Tauri bundle resources.
//
// Why this exists: `tauri.conf.json` bundles `resources/backend/**/*`, but that folder is a *copy*
// of `python-backend/dist/sky-backend`. Forgetting the copy ships an installer whose sidecar is
// older than the frontend — the symptom is `源码与 sidecar 版本不一致` / `unknown method` at runtime
// (this actually happened in 0.5.5). The build hook now runs this script, so the bundle can only
// ever contain the sidecar that was built last.

import { cp, rm, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, "..");
const repoRoot = path.resolve(appRoot, "..", "..");
const source = path.join(repoRoot, "python-backend", "dist", "sky-backend");
const target = path.join(appRoot, "src-tauri", "resources", "backend");

const sourceExe = path.join(source, "sky-backend.exe");

if (!existsSync(sourceExe)) {
  console.error(
    `[sync-sidecar] 找不到 ${sourceExe}\n` +
      "            请先构建 sidecar：\n" +
      "            .\\.venv\\Scripts\\python.exe -m PyInstaller --noconfirm \\\n" +
      "              --distpath python-backend\\dist --workpath python-backend\\build \\\n" +
      "              python-backend\\sky-backend.spec",
  );
  process.exit(1);
}

await rm(target, { recursive: true, force: true });
await cp(source, target, { recursive: true });

const { size } = await stat(path.join(target, "sky-backend.exe"));
console.log(`[sync-sidecar] ${path.relative(repoRoot, target)} <- python-backend/dist/sky-backend (exe ${size} B)`);
