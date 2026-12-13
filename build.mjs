// Build: bundle src/main.js (three.js incluso) dentro un unico index.html autosufficiente.
// Uso:  node build.mjs          -> build minificata (consegna)
//       node build.mjs --dev    -> build leggibile (debug, numeri di riga utili)
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const dev = process.argv.includes('--dev');

const result = await build({
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true,
  minify: !dev,
  format: 'iife',
  target: 'es2020',
  write: false,
  legalComments: 'none',
  logLevel: 'warning',
  define: { 'process.env.NODE_ENV': dev ? '"development"' : '"production"' },
});

let js = result.outputFiles[0].text;
// Evita di chiudere lo <script> per errore se il bundle contiene la sequenza "</script"
js = js.replace(/<\/script/gi, '<\\/script');

const tpl = fs.readFileSync(path.join(root, 'src/template.html'), 'utf8');
if (!tpl.includes('<!--BUNDLE-->')) throw new Error('Segnaposto <!--BUNDLE--> mancante nel template');
const html = tpl.replace('<!--BUNDLE-->', () => `<script>\n${js}\n</script>`);

fs.writeFileSync(path.join(root, 'index.html'), html);
const kb = (Buffer.byteLength(html) / 1024).toFixed(0);
console.log(`index.html scritto (${kb} KB, ${dev ? 'dev' : 'minificato'})`);
