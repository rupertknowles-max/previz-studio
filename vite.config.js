import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig({
  build: { outDir: 'dist-lite' },
  plugins: [
    {
      name: 'lite-notices',
      transformIndexHtml(html) {
        // Keep project and dependency notices with the standalone HTML.
        const notices = [
          './LICENSE',
          './licenses/inter.txt',
          './licenses/lucide.txt',
          './licenses/three.txt',
        ]
          .map((path) => readFileSync(new URL(path, import.meta.url), 'utf8'))
          .join('\n')
        return html.replace('</head>', () => `<!--\n${notices}\n-->\n</head>`)
      },
    },
    viteSingleFile(),
  ],
})
