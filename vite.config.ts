/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import scaledDesktop from './postcss-scaled-desktop.ts'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Version ordinateur réduite en plein écran sur téléphone (voir le plugin).
  css: { postcss: { plugins: [scaledDesktop()] } },
  // Nécessaire pour GitHub Pages : https://USER.github.io/ma-collection-pokemon/
  base: process.env.BASE_PATH || '/',
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
