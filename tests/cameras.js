import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'

let browser
before(async () => {
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
})
after(() => browser?.close())

// Serve the built app entirely in-process. Never touch a user's server or files.
const origin = 'http://127.0.0.1:8123/'
const html = await readFile(new URL('../dist/index.html', import.meta.url))
async function setup(t) {
  const context = await browser.newContext({
    viewport: { width: 1000, height: 680 },
  })
  context.setDefaultTimeout(15000)
  const errors = []
  context.on('page', (page) =>
    page.on('pageerror', (error) => errors.push(error)),
  )
  t.after(async () => {
    await context.close()
    assert.deepEqual(errors, [])
  })
  await context.route('**/*', (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/')
      return route.fulfill({ body: html, contentType: 'text/html' })
    if (path === '/api/health')
      return route.fulfill({ json: { exports: true } })
    if (path === '/api/guides')
      return route.fulfill({ json: { id: 'test', output: 'Renders/Test/001' } })
    if (path.startsWith('/api/guides/test/'))
      return route.fulfill({ json: { saved: true } })
    return route.abort()
  })
  return async (init, data) => {
    const page = await context.newPage()
    if (init) await page.addInitScript(init, data)
    await page.goto(origin)
    await ready(page)
    return page
  }
}

const ready = (p) => p.waitForSelector('#scene:enabled')
const names = (p) => p.locator('.cameraName').allTextContents()
async function start(p) {
  await p.keyboard.press('v')
  await p.waitForSelector('#cameraEditor[open]')
}
async function submit(p) {
  await p.click('#saveCamera')
  await p.waitForSelector('#cameraEditor', { state: 'hidden' })
}
async function reload(p) {
  await p.reload()
  await ready(p)
}

test('concurrent creation, stale edits, deletion and sequence continuity', async (t) => {
  const open = await setup(t)
  const a = await open()
  const b = await open()
  await start(a)
  await start(b)
  await a.fill('#cameraName', 'First')
  await submit(a)
  await submit(b)
  await a.waitForSelector('.shot:nth-child(2)')
  assert.deepEqual(await names(a), ['Camera 02', 'First'])
  assert.deepEqual(await names(b), await names(a))
  await a.locator('.editNotes').first().click()
  await b.locator('.editNotes').first().click()
  await a.fill('#cameraName', 'Updated')
  await submit(a)
  await b.fill('#cameraNotes', 'Preserve this draft')
  await b.click('#saveCamera')
  await b.waitForSelector('#cameraEditor .cameraError:not(:empty)')
  assert.equal(await b.inputValue('#cameraNotes'), 'Preserve this draft')
  await b.click('#cameraEditor .cancel')
  assert.deepEqual(await names(b), ['Updated', 'First'])
  await b.locator('.remove').first().click()
  await a.locator('.editNotes').first().click()
  await a.fill('#cameraNotes', 'New notes')
  await submit(a)
  await b.click('#confirmDelete')
  await b.waitForSelector('#deleteCamera .cameraError:not(:empty)')
  await b.click('#deleteCamera .cancel')
  await b.locator('.remove').first().click()
  await b.click('#confirmDelete')
  await a.waitForSelector('.shot:nth-child(2)', { state: 'detached' })
  await reload(a)
  assert.deepEqual(await names(a), ['First'])
  await start(a)
  assert.equal(await a.inputValue('#cameraName'), 'Camera 03')
  await start(b)
  await Promise.all([submit(a), submit(b)])
  for (const page of [a, b]) {
    await page.waitForSelector('.shot:nth-child(3)')
    assert.deepEqual(await names(page), ['Camera 04', 'Camera 03', 'First'])
  }
})

test('equivalent orientations keep the selected shot and metadata after reload', async (t) => {
  const open = await setup(t)
  const p = await open()
  await p.click('#positionToggle')
  await p.fill('#yaw', '270')
  await p.press('#yaw', 'Tab')
  await p.click('#cameras')
  await p.click('#save')
  await p.fill('#cameraName', 'Turn')
  await p.fill('#cameraNotes', 'Hold for two beats')
  await submit(p)
  await p.click('#save')
  await submit(p)
  await p.locator('.recall').last().click()
  await p.evaluate(() => {
    const el = document.querySelector('#resolution')
    el.value = '1280'
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await reload(p)
  await p.waitForSelector('.recall[aria-current=true]')
  assert.equal(await p.inputValue('#yaw'), '-90')
  assert.equal(
    await p.locator('.recall[aria-current=true]').getAttribute('title'),
    'Turn',
  )
  await p.click('#grid')
  const enabled = (await p.getAttribute('#grid', 'aria-pressed')) === 'true'
  const submitted = p.waitForRequest(origin + 'api/guides')
  await p.click('#render')
  const plan = (await submitted).postDataJSON()
  const frame = plan.frames['1-viewport']
  assert.equal(frame.composition.viewportOverlays.enabled, enabled)
  assert.equal(frame.render.longEdge, 1280)
  assert.equal(frame.lighting.timeOfDay, await p.textContent('output'))
  const camera = frame.camera
  assert.equal(plan.cameraNames[1], 'Turn')
  assert.equal(camera.notes, 'Hold for two beats')
  assert.equal(camera.name, 'Turn')
  assert.equal(camera.number, 1)
  assert.equal(
    camera.id,
    await p.evaluate(
      () =>
        JSON.parse(localStorage.getItem('stillframe.adjust.v1:house')).pose
          .selectedCamera,
    ),
  )
  await ready(p)
  await p.fill('#yaw', '-89.5')
  await p.waitForSelector('.recall[aria-current=true]', { state: 'detached' })
})

test('legacy migration preserves thumbnails, selection, notes and numbering exactly once', async (t) => {
  const open = await setup(t)
  const image = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs='
  const q = await open((image) => {
    if (sessionStorage.seeded) return
    sessionStorage.seeded = 'yes'
    const view = {
      number: 4,
      image,
      name: 'Door',
      notes: 'Cut here',
      position: [1, 2, 3],
      rotation: [0, 0, 0, 'YXZ'],
      lens: 35,
      aspect: '2.39:1',
    }
    localStorage.setItem(
      'stillframe.cameras.v1:house',
      JSON.stringify({
        next: 8,
        views: [{ ...view, number: 6, name: 'Other' }, view],
      }),
    )
    localStorage.setItem('stillframe.panel.v1', 'cameras')
    localStorage.setItem(
      'stillframe.adjust.v1:house',
      JSON.stringify({
        pose: {
          selectedCamera: 4,
          position: [1, 2, 3],
          rotation: [0, 0, 0, 1],
          lens: 35,
          aspect: '2.39:1',
        },
      }),
    )
  }, image)
  assert.equal(
    await q.evaluate(() => localStorage.getItem('stillframe.cameras.v1:house')),
    null,
  )
  await reload(q)
  assert.deepEqual(await names(q), ['Other', 'Door'])
  assert.equal(
    await q.locator('.recall[aria-current=true]').getAttribute('title'),
    'Door',
  )
  assert.equal(await q.locator('.recall img').last().getAttribute('src'), image)
  await q.locator('.editNotes').last().click()
  assert.equal(await q.inputValue('#cameraNotes'), 'Cut here')
  await q.click('#cameraEditor .cancel')
  await q.click('#save')
  assert.equal(await q.inputValue('#cameraName'), 'Camera 08')
})

test('an aborted transaction keeps the draft and allows retry without skipping a number', async (t) => {
  const open = await setup(t)
  const p = await open()
  await start(p)
  await p.fill('#cameraNotes', 'Keep me')
  await p.evaluate(() => {
    const add = IDBObjectStore.prototype.add
    IDBObjectStore.prototype.add = function (...args) {
      IDBObjectStore.prototype.add = add
      const request = add.apply(this, args)
      request.onsuccess = () => this.transaction.abort()
      return request
    }
  })
  await p.click('#saveCamera')
  await p.waitForSelector('#cameraEditor .cameraError:not(:empty)')
  assert.equal(await p.inputValue('#cameraNotes'), 'Keep me')
  assert.deepEqual(await names(p), [])
  await submit(p)
  await reload(p)
  assert.deepEqual(await names(p), ['Camera 01'])
  await p.click('.editNotes')
  assert.equal(await p.inputValue('#cameraNotes'), 'Keep me')
})

test('failed migration leaves legacy data intact and allows retry', async (t) => {
  const open = await setup(t)
  const p = await open(() => {
    localStorage.setItem('stillframe.panel.v1', 'cameras')
    localStorage.setItem(
      'stillframe.cameras.v1:house',
      JSON.stringify({ next: 7, views: [] }),
    )
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'sequences') {
        IDBObjectStore.prototype.put = put
        throw new DOMException('Storage full', 'QuotaExceededError')
      }
      return put.apply(this, args)
    }
  })
  await p.waitForSelector('#cameraWarning')
  assert.equal(await p.isDisabled('#save'), true)
  assert.equal(
    await p.evaluate(
      () =>
        JSON.parse(localStorage.getItem('stillframe.cameras.v1:house')).next,
    ),
    7,
  )
  await p.click('#retryCameras')
  await p.click('#save')
  assert.equal(await p.inputValue('#cameraName'), 'Camera 07')
})

test('project save, restore, model warning and rollback protection', async (t) => {
  const open = await setup(t)
  const p = await open()
  await p.click('#help')
  await p.waitForSelector('#shortcuts[open]')
  await p.click('#close')
  let saved, backup
  await p.route('**/api/projects*', (route) => {
    const req = route.request()
    if (req.url().includes('?backup')) backup = req.postDataJSON()
    else saved = req.postDataJSON()
    return route.fulfill({ json: { path: 'Projects/Test/Test.previz.json' } })
  })
  await start(p)
  await p.fill('#cameraName', 'Entry')
  await p.fill('#cameraNotes', 'Door opens')
  await submit(p)
  await p.click('#adjust')
  await p.click('#projectFiles summary')
  await p.click('#saveProject')
  await ready(p)
  assert.equal(saved.cameras.views[0].name, 'Entry')
  assert.equal(saved.cameras.views[0].notes, 'Door opens')
  const upload = (data) =>
    p.setInputFiles('#projectFile', {
      name: 'Test.previz.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(data)),
    })
  await upload({ ...saved, cameras: { next: 1, views: [{}] } })
  await ready(p)
  assert.match(await p.textContent('#projectStatus'), /Invalid project/)
  assert.equal(backup, undefined)
  saved.model.name = 'Earlier revision'
  saved.settings.fields.resolution = '1280'
  saved.settings.pose.lens = 50
  await upload(saved)
  await p.waitForSelector('#restoreProject[open]')
  assert.match(await p.textContent('#restoreMessage'), /Different model/)
  const b = await open()
  await start(b)
  await submit(b)
  await p.click('#confirmRestore')
  await ready(p)
  assert.match(await p.textContent('#projectStatus'), /another tab/)
  assert.equal((await names(p)).length, 2)
  await upload(saved)
  await p.click('#confirmRestore')
  await ready(p)
  assert.equal(backup.cameras.views.length, 2)
  assert.deepEqual(await names(p), ['Entry'])
  await reload(p)
  assert.equal(await p.inputValue('#resolution'), '1280')
  assert.equal(await p.textContent('#lens span'), '50 mm')
  assert.deepEqual(await names(p), ['Entry'])
})
