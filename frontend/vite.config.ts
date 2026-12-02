import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  // Tailwind v4 compiles index.css (@theme, @apply, utilities) through its Vite plugin.
  plugins: [react(), tailwindcss()],
})
