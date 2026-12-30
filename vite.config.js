import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig(({ mode }) => {
  const lite = mode === 'lite'
  return {
    build: { outDir: lite ? 'dist-lite' : 'dist' },
    plugins: [
      {
        name: 'studio-edition',
        transformIndexHtml(html) {
          const action = lite ? 'Capture' : 'Render'
          html = html
            .replaceAll(
              '%STUDIO_NAME%',
              lite ? 'PreViz Studio Lite' : 'PreViz Studio',
            )
            .replaceAll('%ACTION%', action)
            .replaceAll('%action%', action.toLowerCase())
          if (!lite) return html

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
  }
})
