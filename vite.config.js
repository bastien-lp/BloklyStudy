import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Deployed on GitHub Pages behind the custom domain https://bloklystudy.app/
  // (the old https://bastien-lp.github.io/BloklyStudy/ address redirects there).
  // The site is served from the domain root, so the base is '/'.
  // Files from public/ referenced in JS still go through `asset()`
  // (src/lib/assets.js), so a future sub-path only needs this value changed.
  base: '/',
})
