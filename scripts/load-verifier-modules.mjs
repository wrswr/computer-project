
import { build } from 'vite';
import path from 'node:path';

// Bundle the verifier's pure TypeScript graph in memory. This avoids Vite's
// development SSR RPC transport, which can stall while resolving large graphs.
export async function loadVerifierModules(entries) {
  const virtualId = 'virtual:pc-world-verifier';
  const resolvedId = String.fromCharCode(0) + virtualId;
  const source = entries.map((entry, index) => {
    const file = path.resolve('.' + entry).split(String.fromCharCode(92)).join('/');
    return 'export * as m' + index + ' from ' + JSON.stringify(file) + ';';
  }).join(String.fromCharCode(10));
  const result = await build({
    configFile: false, logLevel: 'silent',
    plugins: [{ name: 'pc-world-verifier-entry',
      resolveId(id) { if (id === virtualId) return resolvedId; },
      load(id) { if (id === resolvedId) return source; },
    }],
    ssr: { noExternal: true },
    build: { ssr: true, write: false, minify: false,
      rollupOptions: { input: virtualId, output: { format: 'es', codeSplitting: false } } },
  });
  const outputs = (Array.isArray(result) ? result : [result]).flatMap(bundle => bundle.output);
  const chunks = outputs.filter(output => output.type === 'chunk');
  if (chunks.length !== 1) throw new Error('Expected one verifier bundle, received ' + chunks.length);
  const module = await import('data:text/javascript;base64,' + Buffer.from(chunks[0].code).toString('base64'));
  return entries.map((_, index) => module['m' + index]);
}

