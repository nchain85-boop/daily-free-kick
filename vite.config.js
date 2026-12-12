import { defineConfig } from 'vite';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';

function listFiles(dir, root = dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? listFiles(p, root) : [relative(root, p).split('\\').join('/')];
  });
}

// After the build, write the precache list and a content-based build id into
// dist/sw.js so each deploy installs a fresh, complete offline copy.
function serviceWorkerManifest() {
  let outDir = 'dist';
  return {
    name: 'dfk-sw-manifest',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir;
    },
    closeBundle() {
      const swPath = join(outDir, 'sw.js');
      const files = listFiles(outDir).filter((f) => f !== 'sw.js');
      const hash = createHash('sha256');
      for (const f of files.sort()) hash.update(f).update(readFileSync(join(outDir, f)));
      const id = hash.digest('hex').slice(0, 12);
      const list = files.map((f) => `./${f}`);
      const sw = readFileSync(swPath, 'utf8')
        .replace('__BUILD_ID__', id)
        .replace('self.__PRECACHE__ || []', JSON.stringify(list));
      writeFileSync(swPath, sw);
    },
  };
}

// Relative base so the build works at https://<user>.github.io/daily-free-kick/
// and on any other static host or sub-path.
export default defineConfig({
  base: './',
  build: { target: 'es2020', assetsInlineLimit: 0 },
  plugins: [serviceWorkerManifest()],
});
