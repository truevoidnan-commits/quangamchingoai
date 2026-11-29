import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'reader-font-licenses',
      apply: 'build',
      generateBundle() {
        for (const family of ['literata', 'patrick-hand']) {
          const license = new URL(`./src/assets/fonts/${family}/OFL.txt`, import.meta.url)
          this.emitFile({
            type: 'asset',
            fileName: `fonts/${family}/OFL.txt`,
            source: readFileSync(license),
          })
        }
      },
    },
  ],
  base: './',
  build: {
    cssCodeSplit: true,
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-supabase': ['@supabase/supabase-js'],
          'vendor-jszip': ['jszip'],
          'vendor-pdf': ['pdfjs-dist'],
        },
      },
    },
  },
  server: {
    host: true,
    port: 3000,
    open: false,
  },
})
