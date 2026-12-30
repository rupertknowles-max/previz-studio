import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig({
  build: { outDir: 'dist-lite' },
  plugins: [
    {
      name: 'lite-notices',
      transformIndexHtml(html) {
        // Keep third-party notices with the portable single-file app.
        const notices = ['inter', 'lucide', 'three']
          .map((name) =>
            readFileSync(new URL(`./licenses/${name}.txt`, import.meta.url), 'utf8'),
          )
          .join('\n')
        return html.replace('</head>', () => `<!--\n${notices}\n-->\n</head>`)
      },
    },
    viteSingleFile(),
  ],
})
