import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: { plugins: [externalizeDepsPlugin()] },
  preload: { plugins: [externalizeDepsPlugin()] },
  renderer: {
    resolve: { alias: { '@': resolve('src/renderer/src') } },
    // electron-vite does not minify on its own. For a locally running app that
    // is no load-time issue, but a smaller bundle starts faster and makes later
    // size problems visible.
    build: { minify: 'esbuild', sourcemap: true },
    plugins: [react()]
  }
})
