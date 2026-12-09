import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// "./" so the built app works from a GitHub Pages subfolder (https://kasabutler.github.io/home-butler/).
export default defineConfig({ plugins: [react()], base: './' })
