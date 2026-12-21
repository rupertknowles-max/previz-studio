import * as T from 'three'
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js'

// Blender lights are stored in glTF axes, before the navigation transform.
export function setupSet(obj, metadata) {
  const transparent = new Set(metadata.transparent)
  obj.traverse((mesh) => {
    if (!mesh.isMesh) return
    for (const mat of [mesh.material].flat()) {
      if (!transparent.has(mat.name)) continue
      mat.visible = false
      mesh.castShadow = false
    }
  })
  const rig = new T.Group()
  const scale = obj.scale.x
  const lights = metadata.lights || []
  if (!T.UniformsLib.LTC_FLOAT_1 && lights.some((l) => l.kind === 'AREA'))
    RectAreaLightUniformsLib.init()
  for (const spec of lights) {
    const { kind, energy, width, height } = spec
    const colour = new T.Color().fromArray(spec.colour)
    const intensity = (energy * scale ** 2) / (4 * Math.PI)
    let light
    if (kind === 'AREA') {
      const w = Math.max(0.01, Math.abs(width)),
        h = Math.max(0.01, Math.abs(height))
      light = new T.RectAreaLight(
        colour,
        energy / (Math.PI * w * h),
        w * scale,
        h * scale,
      )
    } else if (kind === 'SUN') light = new T.DirectionalLight(colour, energy)
    else if (kind === 'SPOT')
      light = new T.SpotLight(colour, intensity, 0, spec.angle, spec.blend)
    else light = new T.PointLight(colour, intensity)
    light.position.fromArray(spec.position)
    const [w, x, y, z] = spec.rotation
    light.quaternion.set(x, y, z, w)
    if (light.target) {
      light.target.position.set(0, 0, -1)
      light.add(light.target)
    }
    rig.add(light)
  }
  // A small fill stands in for bounced light in the real-time view.
  rig.add(new T.AmbientLight(0xffffff, 0.38))
  obj.add(rig)
  obj.rig = rig
  rig.visible = false
}

export function createPreview(renderer, scene) {
  const target = new T.WebGLRenderTarget(1, 1, {
    type: renderer.extensions.has('EXT_color_buffer_float')
      ? T.HalfFloatType
      : T.UnsignedByteType,
    depthTexture: new T.DepthTexture(1, 1),
  })
  const clay = new T.MeshStandardMaterial({
    color: 0xd9d4cc,
    side: T.DoubleSide,
  })
  const flat = new Map()
  function unlit(mat) {
    if (!flat.has(mat))
      flat.set(
        mat,
        new T.MeshBasicMaterial({
          color: mat.color ?? mat.uniforms?.color?.value ?? 0xffffff,
          side: mat.side,
          visible: mat.visible,
          map: mat.map,
          alphaTest: mat.alphaTest,
          vertexColors: mat.vertexColors,
        }),
      )
    return flat.get(mat)
  }
  const uniforms = {
    frame: { value: target.texture },
    depths: { value: target.depthTexture },
    clipping: { value: new T.Vector2() },
    pixel: { value: new T.Vector2() },
    contrast: { value: 1 },
    occlusion: { value: false },
    depthRange: { value: 0 },
    flatColour: { value: false },
  }
  const quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: `
      varying vec2 coord;
      void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `
      varying vec2 coord;
      uniform sampler2D frame, depths;
      uniform vec2 clipping, pixel;
      uniform float contrast, depthRange;
      uniform bool occlusion, flatColour;
      float distanceAt(vec2 p){
        float d=texture2D(depths,p).x;
        return clipping.x*clipping.y/mix(clipping.y,clipping.x,d);
      }
      void main(){
        float z=distanceAt(coord);
        if(depthRange>0.){
          gl_FragColor=vec4(vec3(clamp(1.-z/depthRange,0.,1.)),1.);
          return;
        }
        vec3 c=texture2D(frame,coord).rgb;
        if(!flatColour){
          if(occlusion && z < clipping.y*.99){
            float occ=0.;
            for(int i=0;i<12;i++){
              float a=float(i)*2.4;
              vec2 offset=vec2(cos(a),sin(a))*pixel*(2.+float(i));
              float delta=(z-distanceAt(coord+offset))/z;
              occ+=smoothstep(.003,.025,delta)*(1.-smoothstep(.04,.18,delta));
            }
            c*=1.-.055*occ;
          }
          c=AgXToneMapping(c);
        }
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
        if(!flatColour) gl_FragColor.rgb=(gl_FragColor.rgb-.5)*contrast+.5;
      }`,
    }),
  )
  quad.frustumCulled = false
  const ortho = new T.OrthographicCamera()
  const sky = scene.getObjectByName('Desert sky')
  const background = new T.Color(0x24262b)
  function draw(obj, camera, options) {
    const { style, exposure, contrast, ao, original, range } = options
    const changed = []
    const oldBackground = scene.background
    const oldSky = sky.visible
    const oldTone = renderer.toneMapping
    const oldExposure = renderer.toneMappingExposure
    const lights = scene.children.filter((o) => o.isLight)
    try {
      if (obj.rig) obj.rig.visible = original
      lights.forEach((light) => (light.visible = !original))
      sky.visible = oldSky && !original && style !== 'flat' && style !== 'depth'
      if (!sky.visible) scene.background = background
      if (['clay', 'flat', 'depth'].includes(style))
        obj.traverse((mesh) => {
          if (!mesh.isMesh) return
          const material = mesh.material
          changed.push([mesh, material])
          const replace = (m) =>
            !m.visible ? m : style === 'flat' ? unlit(m) : clay
          mesh.material = Array.isArray(material)
            ? material.map(replace)
            : replace(material)
        })
      const { width, height } = renderer.domElement
      target.setSize(width, height)
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
      renderer.setRenderTarget(null)
      uniforms.clipping.value.set(camera.near, camera.far)
      uniforms.pixel.value
        .set(1 / width, 1 / height)
        .multiplyScalar(Math.max(width, height) / 1920)
      uniforms.contrast.value = contrast
      uniforms.occlusion.value = ao
      uniforms.depthRange.value = style === 'depth' ? range * obj.scale.x : 0
      uniforms.flatColour.value = style === 'flat'
      renderer.toneMapping = T.AgXToneMapping
      renderer.toneMappingExposure = 2 ** exposure
      renderer.render(quad, ortho)
    } finally {
      renderer.setRenderTarget(null)
      renderer.toneMapping = oldTone
      renderer.toneMappingExposure = oldExposure
      for (const [mesh, material] of changed) mesh.material = material
      scene.background = oldBackground
      sky.visible = oldSky
      if (obj.rig) obj.rig.visible = false
      lights.forEach((light) => (light.visible = true))
    }
  }
  function clear() {
    flat.forEach((m) => m.dispose())
    flat.clear()
  }
  return { draw, clear }
}
