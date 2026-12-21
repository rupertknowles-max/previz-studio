export function aspectRatio(aspect) {
  const [a, b] = aspect.split(':')
  return a / b
}

export function verticalFov(lens, ratio) {
  return (2 * Math.atan(18 / (lens * ratio)) * 180) / Math.PI
}
