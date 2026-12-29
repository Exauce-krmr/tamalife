import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

// Small plugin: reloads the page when a Blade view (.blade.php) is edited
const bladeReload = () => ({
  name: 'blade-reload',
  handleHotUpdate({ file, server }) {
    if (file.endsWith('.blade.php')) {
      server.ws.send({ type: 'full-reload' });
      return [];
    }
  },
});

// Port of the Vite server (same value as VITE_PORT in .env)
const port = Number(process.env.VITE_PORT || 5173);

export default defineConfig({
  plugins: [tailwindcss(), bladeReload()],

  // Development server ("node" container)
  server: {
    host: '0.0.0.0',
    port,
    strictPort: true,
    origin: `http://localhost:${port}`,
    cors: true,
  },

  // Vitest: the unit tests of the modules that need no page (npm test). The browser tests stay in tests/browser/.
  test: {
    include: ['tests/js/**/*.test.mjs'],
    environment: 'node',
  },

  // Les fichiers de public/ sont servis tels quels par PHP : Vite ne doit pas les recopier dans public/build.
  publicDir: false,

  // Production build => public/build (read by the tama_vite() PHP function)
  build: {
    outDir: 'public/build',
    emptyOutDir: true,
    manifest: true,
    rollupOptions: {
      input: {
        app: 'resources/js/pages/app.js',
        game: 'resources/js/pages/game.js',
        inventory: 'resources/js/pages/inventory.js',
        petcreate: 'resources/js/pages/pet-create.js',
        entry: 'resources/js/pages/entry.js',
        place: 'resources/js/pages/place.js',
      },
    },
  },
});
