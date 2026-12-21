import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

// Keep the same lint scope while bounding the native linter's peak memory.
const require = createRequire(import.meta.url);
const lint = path.join(path.dirname(require.resolve('oxlint/package.json')), 'bin', 'oxlint');
const entries = readdirSync('src', { withFileTypes: true });
const sourcePattern = /\.[cm]?[jt]sx?$/;
const containsSource = (directory) => readdirSync(directory, { withFileTypes: true }).some((entry) =>
  entry.isDirectory() ? containsSource(path.join(directory, entry.name)) : entry.isFile() && sourcePattern.test(entry.name));
const sourceFiles = entries.filter((entry) => entry.isFile() && sourcePattern.test(entry.name))
  .map((entry) => path.join('src', entry.name));
const groups = [
  ...(containsSource('apps') ? [expandSources('apps')] : []),
  ...(sourceFiles.length ? [sourceFiles] : []),
  ...entries.filter((entry) => entry.isDirectory() && containsSource(path.join('src', entry.name)))
    .map((entry) => expandSources(path.join('src', entry.name))),
  ...(containsSource('scripts') ? [expandSources('scripts')] : []),
  ...(containsSource('tools') ? [expandSources('tools')] : []),
  ['vite.config.ts'],
];

let failed = false;
function lintFiles(group) {
  return spawnSync(process.execPath, [lint, ...group], {
    stdio: 'inherit', env: { ...process.env, RAYON_NUM_THREADS: process.env.RAYON_NUM_THREADS ?? '1' },
  });
}

function expandSources(entry) {
  const children = readdirSync(entry, { withFileTypes: true });
  return children.flatMap((child) => {
    const next = path.join(entry, child.name);
    if (child.isDirectory()) return ['node_modules', '.git', '.cache', 'dist', 'coverage'].includes(child.name) ? [] : expandSources(next);
    return child.isFile() && sourcePattern.test(child.name) ? [next] : [];
  });
}

for (const group of groups) {
  const files = group.flatMap((entry) => sourcePattern.test(entry) ? [entry] : expandSources(entry));
  for (let index = 0; index < files.length; index += 1) {
    const retry = lintFiles(files.slice(index, index + 1));
    if (retry.error) console.error(retry.error);
    if (retry.status !== 0) {
      failed = true;
      console.error(`Oxlint failed for ${files[index]} (status ${retry.status ?? 'null'}).`);
    }
  }
}
if (failed) process.exitCode = 1;
