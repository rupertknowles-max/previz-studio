export const $ = (s) => document.querySelector(s)
export const menu = $('#menu')
export const inspector = $('#inspector')
export const sidebar = $('#shots')
export const panelKey = 'stillframe.panel.v1'
let timer
export function notify(message) {
  clearTimeout(timer)
  $('#toast').hidden = false
  $('#toast').textContent = message
  timer = setTimeout(() => ($('#toast').hidden = true), 3500)
}
export function progress(text) {
  $('#progress').hidden = !text
  $('#progress').textContent = text || ''
}
export function download(blob, filename) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
