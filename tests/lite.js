import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'

// A self-contained GLB with one triangle, independent of Blender.
function triangle() {
  const positions = new Float32Array([-1, -1, 0, 1, -1, 0, 0, 1, 0])
  const json = JSON.stringify({
    asset: { version: '2.0' },
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{
      bufferView: 0, componentType: 5126, count: 3, type: 'VEC3',
      min: [-1, -1, 0], max: [1, 1, 0],
    }],
    bufferViews: [{ buffer: 0, byteLength: positions.byteLength }],
    buffers: [{ byteLength: positions.byteLength }],
  })
  const chunk = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4))
  const size = 28 + chunk.length + positions.byteLength
  return Buffer.concat([
    Buffer.from(new Uint32Array([0x46546c67, 2, size, chunk.length, 0x4e4f534a]).buffer),
    chunk,
    Buffer.from(new Uint32Array([positions.byteLength, 0x004e4942]).buffer),
    Buffer.from(positions.buffer),
  ])
}

test('Lite opens offline, captures PNGs and restores a GLB without a service', async (t) => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  t.after(() => browser.close())
  const page = await browser.newPage({ offline: true })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) errors.push(req.url())
  })
  await page.goto(new URL('../dist-lite/index.html', import.meta.url).href)
  await page.waitForSelector('#scene:enabled')
  assert.deepEqual(errors, [])
  assert.match(await page.title(), /Studio Lite/)
  assert.equal(await page.textContent('#render span'), 'Capture 4K')
  await page.click('#scene')
  assert.deepEqual(await page.locator('#menu button').allTextContents(), [
    'Desert House', 'Open GLB…',
  ])
  await page.click('#adjust')
  assert.equal(await page.isVisible('#blendHelp'), false)
  assert.equal(await page.locator('#style option[value=cycles]').count(), 0)
  assert.equal(await page.isChecked('#saveMetadata'), false)
  await page.selectOption('#resolution', '1280')
  const png = page.waitForEvent('download')
  await page.click('#render')
  const data = await readFile(await (await png).path())
  assert.equal(data.toString('ascii', 1, 4), 'PNG')
  assert.equal(data.readUInt32BE(16), 1280)
  assert.equal(data.readUInt32BE(20), Math.round(1280 / 2.39))
  await page.waitForSelector('#render:enabled')
  assert.equal(await page.textContent('#render span'), 'Capture 720p')
  await page.setInputFiles('#file', {
    name: 'Triangle.glb', mimeType: 'model/gltf-binary', buffer: triangle(),
  })
  await page.waitForSelector('#name:text("Triangle.glb")')
  await page.waitForSelector('#scene:enabled')
  await page.reload()
  await page.waitForSelector('#scene:enabled')
  assert.equal(await page.textContent('#name'), 'Triangle.glb')
  await page.selectOption('#resolution', '1280')
  const capture = page.waitForEvent('download')
  await page.keyboard.press('p')
  assert.match((await capture).suggestedFilename(), /^Triangle-.*\.png$/)
  assert.deepEqual(errors, [])
})
