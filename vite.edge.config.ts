/** Kokoaa palvelinosan yhdeksi tiedostoksi Netlify Edgeä varten. Käyttämätön kirjastokoodi jää pois, joten se käynnistyy nopeasti. */
import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  ssr: { target: 'webworker', noExternal: true, resolve: { conditions: ['deno', 'worker', 'module', 'import', 'default'] } },
  build: {
    ssr: 'server/edge.ts',
    outDir: 'dist-edge',
    target: 'es2022',
    minify: true,
    rolldownOptions: { output: { entryFileNames: 'api.js' } },
  },
});
