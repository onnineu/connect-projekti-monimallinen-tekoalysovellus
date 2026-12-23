import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Kokoaa sivun yhteen tiedostoon: tyylit, fontit ja koodi tulevat HTML:n sisään. */
function singleFile(): Plugin {
  return {
    name: 'single-file',
    enforce: 'post',
    generateBundle(_, bundle) {
      const page = bundle['claude.html'];
      if (page?.type !== 'asset') throw new Error('claude.html puuttuu');
      let html = String(page.source);
      for (const [name, file] of Object.entries(bundle)) {
        if (file === page) continue;
        const before = html;
        if (file.type === 'chunk') {
          // Claude hylkää sivun, jossa on U+FFFD sellaisenaan. Markdown-kirjasto käyttää sitä merkkijonoissa.
          const code = file.code.replaceAll('</script', '<\\/script').replaceAll('<!--', '<\\!--').replaceAll('\uFFFD', '\\uFFFD');
          html = html.replace(new RegExp(`<script[^>]*src="[^"]*${name}"[^>]*></script>`), () => `<script type="module">${code}</script>`);
        } else {
          html = html.replace(new RegExp(`<link[^>]*href="[^"]*${name}"[^>]*>`), () => `<style>${String(file.source)}</style>`);
        }
        if (html === before) throw new Error(`Tiedostoa ${name} ei voitu upottaa`);
        delete bundle[name];
      }
      page.source = html;
      page.fileName = 'index.html';
    },
  };
}

/** Claudessa julkaistava versio. Ajetaan komennolla npm run build:claude. */
export default defineConfig({
  mode: 'claude',
  plugins: [react(), tailwindcss(), singleFile()],
  build: {
    target: 'es2022',
    outDir: 'dist-claude',
    copyPublicDir: false,
    assetsInlineLimit: 10_000_000,
    cssCodeSplit: false,
    modulePreload: { polyfill: false },
    chunkSizeWarningLimit: 1000,
    rolldownOptions: { input: 'claude.html' },
  },
});
