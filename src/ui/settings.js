const $ = (s) => document.querySelector(s)
export function updateLightLabels(fields) {
  for (const id of ['sunTurn', 'cover', 'power'])
    $('label[for="' + id + '"] span').textContent =
      fields[id] + (id === 'sunTurn' ? '°' : '%')
}

const guide = $('#guide'),
  mask = $('#mask')
const matte = $('#matte')
function gridLines(offset) {
  const lines = offset === 50 ? [50] : [offset, 100 - offset]
  return lines.map((v) => 'M' + v + ' 0V100 M0 ' + v + 'H100').join(' ')
}
const layouts = {
  off: '',
  thirds: gridLines(100 / 3),
  gold: gridLines(38.1966),
  center: gridLines(50),
  diagonal: 'M0 0L100 100M100 0L0 100',
}
export function overlays({ ratio, viewer }) {
  const target = +viewer.mask || ratio
  const x = 50 * Math.max(0, 1 - target / ratio),
    y = 50 * Math.max(0, 1 - ratio / target)
  matte.style.inset = y + '% ' + x + '%'
  $('#lines').setAttribute('d', layouts[viewer.guide])
  $('#safeLines').setAttribute(
    'd',
    viewer.safe ? 'M5 5H95V95H5Z M10 10H90V90H10Z' : '',
  )
  $('#corners').hidden = $('#cross').hidden = !viewer.finder
  $('#grid').ariaPressed = String(!matte.hidden)
  $('#grid').title = matte.hidden ? 'Show overlays (G)' : 'Hide overlays (G)'
  $('#overlayNote').textContent = matte.hidden
    ? 'Overlays hidden. Press G to show them.'
    : 'Overlays only appear in the viewport.'
}
export function setupSettings(updateLight, updateGuides) {
  const sliders = document.querySelectorAll('#sunSettings input[type=range]')
  for (const el of sliders) el.oninput = updateLight
  for (const el of [mask, guide, $('#safe'), $('#finder')])
    el.onchange = updateGuides
  $('#grid').onclick = () => {
    matte.hidden = !matte.hidden
    updateGuides()
  }
}
