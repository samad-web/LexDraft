// Between `vite build` and prerender.mjs: guide-pdf.mjs + jsPDF as one file, dist/assets/guide-pdf-<hash>.js.
// The static pages load it only when "Download as PDF" is pressed; prerender.mjs finds it by name.
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
await build({
  configFile: false,
  logLevel: 'warn',
  root: here('.'),
  publicDir: false,
  // jsPDF's HTML and SVG drawing, not used here (they would add three more files).
  plugins: [{
    name: 'no-extras', enforce: 'pre',
    resolveId: (id) => (/^(html2canvas|dompurify|canvg)$/.test(id) ? `\0none:${id}` : null),
    load: (id) => (id.startsWith('\0none:') ? 'export default {}' : null),
  }],
  build: {
    outDir: process.argv[2] ?? here('../dist'), emptyOutDir: false, target: 'es2020', sourcemap: false,
    rollupOptions: {
      input: { 'guide-pdf': here('guide-pdf.mjs') }, preserveEntrySignatures: 'strict',
      output: { format: 'es', inlineDynamicImports: true, entryFileNames: 'assets/[name]-[hash].js' },
    },
  },
});
console.log('built guide-pdf');
