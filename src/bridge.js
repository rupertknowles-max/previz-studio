export const canOpenBlend =
  location.hostname === '127.0.0.1' &&
  !!document.querySelector('meta[name="lite-blender"]')

// The Lite launcher converts a disposable copy and returns no persistent job.
export async function convertBlend(file) {
  if (file.size > 512 * 1024 ** 2)
    throw Error('The .blend file exceeds the 512 MiB import limit.')
  let response
  try {
    response = await fetch('/api/convert', {
      method: 'POST',
      headers: { 'X-Stillframe': '1' },
      body: file,
      redirect: 'error',
    })
  } catch {
    throw Error('Reopen Start PreViz Studio Lite.command and try again.')
  }
  if (!response.ok) throw Error(await response.text())
  const length = Number(response.headers.get('X-Metadata-Length'))
  const data = await response.blob()
  if (!length || length >= data.size) throw Error('Incomplete Blender preview.')
  return {
    source: JSON.parse(await data.slice(0, length).text()),
    buffer: await data.slice(length).arrayBuffer(),
  }
}
