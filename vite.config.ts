/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Nécessaire pour GitHub Pages : https://USER.github.io/ma-collection-pokemon/
  base: process.env.BASE_PATH || '/',
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
