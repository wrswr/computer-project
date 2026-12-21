import { readFile } from 'node:fs/promises';
import '../tools/playtest-study-core.js';

const files = process.argv.slice(2).filter((argument) => argument !== '--');
if (!files.length) {
  console.error('Usage: node scripts/report-playtest-study.mjs <session.json> [...]');
  process.exitCode = 1;
} else {
  try {
    const sessions = await Promise.all(files.map(async (file) => JSON.parse(await readFile(file, 'utf8'))));
    console.log(JSON.stringify(globalThis.PCWorldStudy.summarize(sessions), null, 2));
  } catch (error) {
    console.error('Study report failed:', error.message);
    process.exitCode = 1;
  }
}
