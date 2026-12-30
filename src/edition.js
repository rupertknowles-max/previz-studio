export const lite = import.meta.env.MODE === 'lite'
export const action = lite ? 'Capture' : 'Render'
export const localService =
  !lite && ['127.0.0.1', 'localhost'].includes(location.hostname)
