// すべてを1つのHTMLにまとめる：  node build.mjs  →  dist/anatomy-fit.html
import { readFileSync as rd, writeFileSync, mkdirSync } from 'node:fs';
const root = new URL('.', import.meta.url), t = p => rd(new URL(p, root), 'utf8');
const font = rd(new URL('fonts/YuseiMagic.woff2', root)).toString('base64');
let html = t('index.html');
html = html.replace('<link rel="stylesheet" href="css/style.css">', () => `<style>\n${t('css/style.css').replace('../fonts/YuseiMagic.woff2', () => `data:font/woff2;base64,${font}`)}</style>`);
html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, p) => `<script>\n${t(p)}</script>`);
mkdirSync(new URL('dist/', root), { recursive: true });
writeFileSync(new URL('dist/anatomy-fit.html', root), html);
console.log('dist/anatomy-fit.html', (html.length / 1024).toFixed(0) + 'KB');
