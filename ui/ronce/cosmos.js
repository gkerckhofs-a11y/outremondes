import * as T from 'three'
export const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
  PI = Math.PI,
  tau = 2 * PI
export const clamp = (v, l = 0, h = 1) => Math.min(h, Math.max(l, v)),
  mix = (a, b, u) => a + (b - a) * u
export function ease(a, b, value) {
  const f = clamp((value - a) / (b - a))
  return f * f * (3 - 2 * f)
}
let seed = 51327
export function rand() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
}
function gradient(stops) {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d'),
    d = g.createRadialGradient(128, 128, 0, 128, 128, 128)
  for (const [at, tone] of stops) d.addColorStop(at, tone)
  g.fillStyle = d
  g.fillRect(0, 0, 256, 256)
  return new T.CanvasTexture(c)
}
let texture
function glint() {
  return (texture ??= gradient([
    [0, '#fff'],
    [0.065, '#fff9'],
    [0.19, '#fff4'],
    [0.45, '#fff1'],
    [1, '#fff0'],
  ]))
}
export function halo(parent, pos, size, color, power = 0.85, flat = 1) {
  const s = new T.Sprite(
    new T.SpriteMaterial({
      map: glint(),
      color,
      depthWrite: false,
      blending: T.AdditiveBlending,
      transparent: true,
      opacity: power,
    }),
  )
  s.position.copy(pos)
  s.scale.set(size, size * flat, 1)
  parent.add(s)
  return s
}
export function line(parent, points, color, alpha = 0.7) {
  const mesh = new T.Line(
    new T.BufferGeometry().setFromPoints(points),
    new T.LineBasicMaterial({
      color,
      transparent: true,
      opacity: alpha,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  parent.add(mesh)
  return mesh
}
export function ring(parent, r, y, color = 0xdda55b, alpha = 0.62, start = 0, end = tau) {
  const pts = Array.from({ length: 151 }, (_, i) => {
    const a = mix(start, end, i / 150)
    return V(Math.cos(a) * r, y, Math.sin(a) * r)
  })
  return line(parent, pts, color, alpha)
}
export function orbitalDial(parent, r, y, alpha = 1) {
  const dial = new T.Group()
  dial.position.y = y
  parent.add(dial)
  for (const f of [0.92, 1, 1.065]) ring(dial, r * f, 0, 0xffd69a, (f == 1 ? 0.66 : 0.25) * alpha)
  const pts = []
  for (let i = 0; i < 180; i++) {
    const a = (i / 180) * tau,
      s = Math.sin(a),
      c = Math.cos(a),
      q = i % 15 === 0 ? 0.077 : i % 5 === 0 ? 0.032 : 0.01
    pts.push(V(c * r, 0, s * r), V(c * r * (1 + q), 0, s * r * (1 + q)))
  }
  const ticks = new T.LineSegments(
    new T.BufferGeometry().setFromPoints(pts),
    new T.LineBasicMaterial({ color: 0xffda8b, transparent: true, opacity: 0.8 * alpha }),
  )
  dial.add(ticks)
  return dial
}
export function stars(scene) {
  const geom = new T.BufferGeometry(),
    pts = [],
    rgb = []
  for (let i = 0; i < 3600; i++) {
    const a = rand() * tau,
      b = rand() * 2 - 1,
      q = Math.sqrt(1 - b * b),
      r = 80 + rand() * 40
    pts.push(Math.sin(a) * q * r, b * r, Math.cos(a) * q * r)
    const c = new T.Color(rand() < 0.18 ? 0xffdda3 : rand() < 0.25 ? 0x84bfff : 0xe9f3ff).multiplyScalar(
      0.1 + rand() ** 3 * 1.1,
    )
    rgb.push(c.r, c.g, c.b)
  }
  geom.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
  geom.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  const star = new T.Points(
    geom,
    new T.PointsMaterial({
      vertexColors: true,
      size: 0.35,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      blending: T.AdditiveBlending,
      map: glint(),
    }),
  )
  scene.add(star)
  return star
}
export function planet(tex, palette) {
  const uniforms = {
    sea: { value: new T.Vector3(...(palette?.[0] ?? [0.105, 0.04, 0.066])) },
    soil: { value: new T.Vector3(...(palette?.[1] ?? [0.69, 0.245, 0.095])) },
    ice: { value: new T.Vector3(...(palette?.[2] ?? [0.985, 0.715, 0.46])) },
    alt: { value: tex.relief },
    lit: { value: tex.ombrage },
    water: { value: tex.humidite },
    clouds: { value: tex.nuages },
    turn: { value: 0 },
  }
  const surface = new T.Mesh(
    new T.SphereGeometry(1, 112, 72),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: `varying vec3 n; varying vec3 v; varying vec2 uv0;
 void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;v=-p.xyz;uv0=uv;gl_Position=projectionMatrix*p;}`,
      fragmentShader: `varying vec3 n; varying vec3 v; varying vec2 uv0;
 uniform vec3 sea, soil, ice;uniform sampler2D alt,lit,water,clouds; uniform float turn;
 void main(){
 vec3 N=normalize(n),V=normalize(v),L=normalize(vec3(-.77,.68,.03));
 vec2 p=uv0+vec2(turn,0.);
 float h=texture2D(alt,p).r;
 float moisture=texture2D(water,p).r;
 float hill=texture2D(lit,p).r;
 float wisps=texture2D(clouds,vec2(p.x+turn*.28,1.-p.y)).r;
 float fine=texture2D(lit,p*3.1).r-.5;
 float m=h+(moisture-.5)*.11+fine*.09;
 vec3 earth=mix(sea,soil,smoothstep(.2,.52,m));
 earth=mix(earth,ice,smoothstep(.51,.68,m));
 earth=mix(earth,vec3(1.,.93,.75),smoothstep(.71,.91,m));
 earth*=clamp(1.0+(hill-.5)*2.8+fine*.6,.38,1.46);
 earth=mix(earth,vec3(1.,.87,.71),.58*smoothstep(.15,.92,wisps));
 float day=dot(N,L),rim=pow(1.-max(0.,dot(N,V)),2.9);
 vec3 c=earth*(.07+.98*pow(max(day,0.),.58))+vec3(.016,.036,.088);
 c+=vec3(.79,.18,.036)*smoothstep(-.25,.04,day)*(1.-smoothstep(.04,.31,day))*.17;
 c+=rim*mix(vec3(.055,.108,.216),vec3(1.26,.74,.5),smoothstep(-.25,.58,day));
 gl_FragColor=vec4(c,1.);
}`,
    }),
  )
  const atm = new T.Mesh(
    new T.SphereGeometry(1.067, 96, 60),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.BackSide,
      blending: T.AdditiveBlending,
      vertexShader: `varying vec3 n;varying vec3 v;void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;v=-p.xyz;gl_Position=projectionMatrix*p;}`,
      fragmentShader: `varying vec3 n;varying vec3 v;void main(){vec3 N=normalize(n);float d=max(0.,-dot(N,normalize(v)));float day=smoothstep(-.65,.55,dot(N,normalize(vec3(-.73,.65,.0))));gl_FragColor=vec4(mix(vec3(.24,.54,1.),vec3(1.,.48,.24),day),smoothstep(.05,.4,d)*(.13+.7*day));}`,
    }),
  )
  surface.add(atm)
  return {
    mesh: surface,
    rotate(t) {
      uniforms.turn.value = 0.21 + t * 0.0045
    },
  }
}
export function engineTrails(ship) {
  const jets = []
  for (const [x, z, r] of [
    [-4.65, 0, 0.37],
    [-4.45, 1.7, 0.22],
    [-4.45, -1.7, 0.22],
  ]) {
    const jet = new T.Mesh(
      new T.ConeGeometry(r, 1, 16, 1, true),
      new T.ShaderMaterial({
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        side: T.DoubleSide,
        vertexShader: `varying float f;void main(){f=uv.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `varying float f;void main(){gl_FragColor=vec4(mix(vec3(.54,.91,1.),vec3(.06,.43,.98),f*3.),.46*pow(1.-f,2.));}`,
      }),
    )
    jet.rotation.z = PI / 2
    jet.position.set(x - 1, 0, z)
    ship.add(jet)
    jets.push({ jet, x, r })
    halo(ship, V(x - 0.22, 0, z), r * 9, 0x52ceff, 0.98)
  }
  return (t) =>
    jets.forEach(({ jet, x, r }, i) => {
      let l = (r * 9 + 1.5) * (1 + 0.075 * Math.sin(t * 21 + i))
      jet.position.x = x - l / 2
      jet.scale.y = l
    })
}
