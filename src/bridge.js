// Only send a Blender file to the local service that served this page.
class ConnectionError extends Error {}

export function showConnectionHelp(error) {
  if (!(error instanceof ConnectionError)) return false
  const dialog = document.querySelector('#connection')
  dialog.querySelector('p').textContent = error.message
  if (!dialog.open) dialog.showModal()
  return true
}

async function localFetch(path, options) {
  try {
    return await fetch(path, {
      ...options,
      redirect: 'error',
      cache: 'no-store',
    })
  } catch (cause) {
    throw new ConnectionError(
      'PreViz Studio lost contact with the local Blender service. Check that its terminal window is still running.',
      { cause },
    )
  }
}

export async function request(path, body, keepalive = false) {
  const response = await localFetch(
    path,
    body === undefined
      ? {}
      : {
          method: 'POST',
          keepalive,
          body,
          headers: {
            'X-Stillframe': '1',
            'Content-Type':
              typeof body === 'string'
                ? 'application/json'
                : 'application/octet-stream',
          },
        },
  )
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw new ConnectionError(
      'This page is missing the PreViz Studio Blender service.',
    )
  const data = await response.json()
  if (!response.ok)
    throw Error(
      typeof data.detail === 'string'
        ? data.detail
        : 'Invalid camera settings.',
    )
  return data
}

export async function previewBuffer(url) {
  const preview = await localFetch(url)
  if (!preview.ok) throw Error('Preview unavailable. Reopen your Blender file.')
  return preview.arrayBuffer()
}

export async function job(path, body, status) {
  if (
    !['127.0.0.1', 'localhost'].includes(location.hostname) ||
    location.protocol === 'file:'
  )
    throw new ConnectionError(
      'This standalone preview cannot open .blend files. Use the Blender-enabled package on your computer.',
    )
  if (body instanceof Blob && body.size > 512 * 1024 ** 2)
    throw Error('The .blend file exceeds the 512 MiB import limit.')
  const health = await request('/api/health')
  if (!['PreViz Studio', 'Stillframe'].includes(health.service))
    throw new ConnectionError(
      'This page is missing the PreViz Studio Blender service.',
    )
  if (health.blender === false)
    throw new ConnectionError(
      'The local service cannot find Blender. Install Blender in Applications and restart PreViz Studio.',
    )
  const { id } = await request(path, body)
  for (;;) {
    const info = await request('/api/jobs/' + id)
    if (info.status === 'done') return { id, ...info }
    if (info.status === 'error') throw Error(info.error)
    status(info.status)
    await new Promise((resolve) => setTimeout(resolve, 800))
  }
}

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
