import * as T from 'three'

const noise = `
float hash(vec2 p){
 vec3 p3=fract(p.xyx*.1031);
 p3+=dot(p3,p3.yzx+33.33);
 return fract((p3.x+p3.y)*p3.z);
}
float n(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float fb(vec2 p){
 float s=0.,a=.5;
 for(int i=0;i<7;i++){
 s+=a*n(p); p=mat2(1.8,1.,-1.,1.8)*p; a*=.51;
 }return s;
}`
export function lighting(scene) {
  const sun = new T.DirectionalLight(),
    ambient = new T.HemisphereLight()
  sun.castShadow = true
  Object.assign(sun.shadow.camera, {
    left: -20,
    right: 20,
    bottom: -20,
    top: 20,
    far: 110,
  })
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.normalBias = 0.024
  sun.shadow.bias = -0.00015
  const uniforms = {
    lightDir: { value: new T.Vector3() },
    day: { value: 1 },
    desert: { value: true },
    cover: { value: 0.3 },
    power: { value: 1 },
    gold: { value: 1 },
  }
  const sky = new T.Mesh(
    new T.SphereGeometry(400, 48, 32),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms,
      vertexShader: `varying vec3 v;
 void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `
 varying vec3 v;
 uniform vec3 lightDir;
 uniform float day,gold,cover,power;
 uniform bool desert;
 ${noise}
 void main(){
 vec3 d=normalize(v);
 float h=max(0.,d.y),r=distance(d,lightDir);
 vec3 top=mix(vec3(.045,.07,.16),mix(vec3(.19,.52,.81),vec3(.38,.47,.6),gold),day);
 vec3 low=mix(vec3(.21,.24,.36),mix(vec3(.88,.94,1.),vec3(1.,.63,.38),gold),day);
 vec3 c=mix(low,top,1.-exp(-h*4.7));
 vec2 p=d.xz/(h+.08);
 float clouds=fb(p*vec2(.85,2.)+fb(p*1.6));
 c=mix(c,mix(vec3(.12,.14,.21),mix(vec3(1.),vec3(1.,.76,.56),gold),day),smoothstep(.72-.83*cover,1.03-.83*cover,clouds)*smoothstep(.01,.21,h)*.8);
 c+=vec3(1.,.68,.28)*day*(.39*exp(-r*5.)+.46*exp(-r*19.));
 c+=vec3(1.,1.,.91)*day*(1.-smoothstep(.014,.015,r));
 c+=step(.998,hash(floor(d.xy*700.)))*(1.-day)*smoothstep(.08,.4,h)*.45;
 c=mix(c, mix(vec3(.085,.11,.16),vec3(.74,.77,.8),day),cover*cover);
 if(desert)for(int i=0;i<4;i++){
 float j=float(i);
 vec2 uv=d.xz*(4.+j*2.)+j*13.;
 float ridge=(fb(uv)*.182-.022)*(1.-.21*j);
 if(d.y<ridge){
 vec3 rock=mix(vec3(.06,.07,.12),mix(vec3(.38,.45,.54),vec3(.51,.32,.27),gold),day);
 float mist=.58-.152*j;
 c=mix(rock*(1.-.18*j+.4*(fb(uv*8.+vec2(0.,d.y*37.))-.5)),low,mist);
 c+=day*vec3(.55,.32,.11)*exp(-r*4.)*(1.-j*.19);
 }
 }
 gl_FragColor=vec4(pow(c,vec3(2.2))*power,1.);
 #include <colorspace_fragment>
 }`,
    }),
  )
  sky.name = 'Desert sky'
  sky.frustumCulled = false
  scene.add(sky, sun, ambient)
  return (hours, { rotation, cover, power }) => {
    const a = ((hours - 6) * Math.PI) / 12,
      y = Math.sin(a)
    const day = T.MathUtils.smoothstep(y, -0.17, 0.18)
    const gold = 1 - T.MathUtils.smoothstep(y, 0.09, 0.56)
    uniforms.lightDir.value.set(Math.cos(a) * 0.67, y, -0.74).normalize()
    uniforms.lightDir.value.applyAxisAngle(
      new T.Vector3(0, 1, 0),
      T.MathUtils.degToRad(rotation),
    )
    uniforms.cover.value = cover
    uniforms.power.value = power
    uniforms.day.value = day
    uniforms.gold.value = gold
    sun.position.copy(uniforms.lightDir.value).multiplyScalar(50)
    sun.intensity = day * (3.1 + gold * 1.1) * power * (1 - cover * cover)
    sun.color.set(0xfffaf2).lerp(new T.Color(0xffac62), gold)
    ambient.color.set(0xadc7ff).lerp(new T.Color(0xffdfc9), gold * day)
    ambient.groundColor.set(0x554e4b).lerp(new T.Color(0xe5a882), day)
    ambient.color.lerp(new T.Color(0xd3d7df), cover * cover)
    ambient.intensity = (0.16 + day * (1.28 + 0.36 * cover)) * power
    return {
      direction: uniforms.lightDir.value.toArray(),
      energy: sun.intensity,
      cover,
      sunColor: sun.color.toArray(),
      skyColor: ambient.color.toArray(),
      ambient: ambient.intensity,
    }
  }
}
export function poolShader(shader) {
  return {
    ...shader,
    fragmentShader: shader.fragmentShader
      .replace('void main()', noise + '\nvoid main()')
      .replace(
        'vec4 base = texture2DProj( tDiffuse, vUv );',
        `
 vec2 uv=vUv.xy/vUv.w;
 float ripple=fb(uv*vec2(105.,440.))-.5;
 uv+=ripple*vec2(.009,.045);
 vec4 base=texture2D(tDiffuse,uv);
 `,
      )
      .replace(
        'blendOverlay( base.rgb, color )',
        'base.rgb*vec3(.55,.68,.74)+vec3(.004,.058,.066)*(.8+ripple)',
      ),
  }
}
