import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { chromium } from 'playwright'

test('Lite opens a Blender scene, captures locally and restores saved cameras', async (t) => {
  const server = spawn(
    process.env.PYTHON || 'python3',
    ['-I', 'lite_server.py', '--port', '0'],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  )
  t.after(() => server.kill())
  const output = createInterface({ input: server.stdout })
  const { value: url } = await output[Symbol.asyncIterator]().next()
  const { origin } = new URL(url)
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(60000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (req) => {
    if (req.method() === 'POST' && req.url() !== origin + '/api/convert')
      errors.push(req.url())
  })
  await page.addInitScript(() => { window.showOpenFilePicker = undefined })
  await page.goto(origin)
  await page.waitForSelector('#scene:enabled')
  const rejected = await page.request.post(origin + '/api/convert', {
    headers: { Origin: 'https://example.com', 'X-Stillframe': '1' },
  })
  assert.equal(rejected.status(), 403)
  const invalid = await page.request.post(origin + '/api/convert', {
    headers: { Origin: origin, 'X-Stillframe': '1' },
    data: 'invalid scene',
  })
  assert.equal(invalid.status(), 400)
  await page.click('#scene')
  const picker = page.waitForEvent('filechooser')
  await page.getByText('Open .blend…', { exact: true }).click()
  await (await picker).setFiles('samples/Courtyard.blend')
  await page.waitForSelector('#name:text("Courtyard.blend")')
  await page.waitForSelector('#scene:enabled')
  await page.keyboard.press('v')
  await page.fill('#cameraName', 'Courtyard wide')
  await page.click('#saveCamera')
  await page.waitForSelector('.recall')
  assert.equal(await page.isVisible('#batchPanel'), false)
  await page.click('#adjust')
  await page.selectOption('#resolution', '1280')
  assert.equal(await page.textContent('#render span'), 'Capture 720p')
  assert.equal(await page.locator('#style option[value=cycles]').count(), 0)
  await page.click('#lightSettings summary')
  await page.selectOption('#lightingMode', 'original')
  const download = page.waitForEvent('download')
  await page.click('#render')
  const image = await download
  assert.match(image.suggestedFilename(), /^Courtyard-.*\.png$/)
  const data = await readFile(await image.path())
  assert.equal(data.readUInt32BE(16), 1280)
  await page.reload()
  await page.waitForSelector('#name:text("Courtyard.blend")')
  await page.waitForSelector('#scene:enabled')
  assert.equal(await page.textContent('.cameraName'), 'Courtyard wide')
  assert.deepEqual(errors, [])
})
