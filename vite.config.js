import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        launcher: fileURLToPath(new URL('./index.html', import.meta.url)),
        play: fileURLToPath(new URL('./play.html', import.meta.url)),
        audioDesk: fileURLToPath(new URL('./audio-desk.html', import.meta.url)),
        weaponViewer: fileURLToPath(new URL('./weapon-viewer.html', import.meta.url)),
        soldierViewer: fileURLToPath(new URL('./soldier-viewer.html', import.meta.url)),
      },
    },
  },
});
