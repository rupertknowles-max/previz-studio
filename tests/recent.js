import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import pkg from '../package.json' with { type: 'json' }

test('packaged Blender and GLB recent files, auto-resume, project backup and render', async (t) => {
  const root = process.env.PREVIZ_ROOT
  const browser = await chromium.launch({
    args: ['--enable-unsafe-swiftshader'],
  })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1100, height: 750 } })
  page.setDefaultTimeout(60000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const ready = () => page.waitForSelector('#scene:enabled')
  async function checkScene(name) {
    await ready()
    assert.equal(await page.textContent('#name'), name)
  }
  async function recent(name) {
    await page.click('#scene')
    await page.locator('.recentFile button').filter({ hasText: name }).click()
    await checkScene(name)
  }
  await page.goto(process.env.PREVIZ_URL)
  await ready()
  const preview = page.waitForResponse(/\/preview\.glb$/)
  await page.setInputFiles('#file', join(root, 'samples', 'Courtyard.blend'))
  const glb = await (await preview).body()
  await checkScene('Courtyard.blend')
  await page.keyboard.press('v')
  await page.fill('#cameraName', 'Entrance')
  await page.fill('#cameraNotes', 'Hold for two beats')
  await page.click('#saveCamera')
  await page.waitForSelector('.recall')
  await page.setInputFiles('#file', {
    name: 'Imported.glb',
    mimeType: 'model/gltf-binary',
    buffer: glb,
  })
  await checkScene('Imported.glb')
  assert.equal(await page.locator('.recall').count(), 0)
  await page.reload()
  await checkScene('Imported.glb')
  await recent('Courtyard.blend')
  assert.equal(await page.textContent('.cameraName'), 'Entrance')
  await recent('Imported.glb')
  await recent('Courtyard.blend')
  await page.reload()
  await checkScene('Courtyard.blend')
  await page.click('#adjust')
  await page.selectOption('#resolution', '1280')
  await page.click('#projectFiles summary')
  await page.click('#saveProject')
  await ready()
  const status = await page.textContent('#projectStatus')
  assert.match(status, /^Saved to Projects\//)
  const file = join(root, status.slice('Saved to '.length))
  const data = JSON.parse(await readFile(file, 'utf8'))
  assert.equal(data.cameras.views[0].notes, 'Hold for two beats')
  await page.setInputFiles('#projectFile', file)
  await page.click('#confirmRestore')
  await ready()
  assert.match(await page.textContent('#projectStatus'), /^Restored /)
  assert.equal((await readdir(join(file, '..', 'Backups'))).length, 1)
  await page.keyboard.press('p')
  await ready()
  const directory = join(root, 'Renders', 'Courtyard', '001')
  const files = await readdir(directory)
  assert.equal(files.length, 2)
  const metadata = JSON.parse(
    await readFile(
      join(
        directory,
        files.find((f) => f.endsWith('.json')),
      ),
      'utf8',
    ),
  )
  assert.equal(metadata.version, pkg.version)
  assert.equal(metadata.camera.name, 'Entrance')
  assert.ok(files.includes(metadata.image))
  await page.click('#scene')
  assert.equal(await page.locator('.recentFile').count(), 2)
  await page
    .locator('.recentFile')
    .filter({ hasText: 'Courtyard.blend' })
    .locator('.forget')
    .click()
  await page.waitForFunction(
    () => document.querySelectorAll('.recentFile').length === 1,
  )
  await page.reload()
  await checkScene('Desert House')
  assert.deepEqual(errors, [])
})
