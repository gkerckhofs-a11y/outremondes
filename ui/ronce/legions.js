import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { liveryFor } from './ships.js'

// Each formation is a single tabletop piece. The number of figurines is decorative.
export function makeLegion(house = 'valdrenn', crest, detailed = true) {
  const palette = liveryFor(house)
  const green = house === 'valdrenn'
  const silver = house === 'varkhan' || house === 'kryos'
  const root = new T.Group()
  root.name = 'Légion'
  const buckets = new Map()
  const finish = (color, metalness = 0.18, roughness = 0.49, glow = 0.09) =>
    new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: glow, metalness, roughness })
  const steel = finish(0x243241, 0.54, 0.35)
  const boot = finish(0x101924, 0.27, 0.39)
  const bronze = finish(0x906039, 0.58, 0.34)
  const gold = finish(silver ? 0xbacbd2 : 0xe4ac52, 0.53, 0.29, 0.15)
  const gilt = finish(silver ? 0xf2f6ec : 0xffdf8f, 0.42, 0.27, 0.25)
  const livery = finish(palette.coat, 0.16, 0.59, 0.19)
  const fabric = finish(palette.cape, 0.09, 0.63, 0.24)
  const ivory = finish(0xffecd0, 0.24, 0.46, 0.14)
  const chest = green || house === 'aelys' || silver ? ivory : steel
  const glow = new T.MeshBasicMaterial({ color: palette.halo })
  const eye = new T.MeshBasicMaterial({ color: palette.eye })
  const up = new T.Vector3(0, 1, 0)
  const V = (p) => new T.Vector3(...p)
  const cyl = (top, bottom, h, n = 10) => new T.CylinderGeometry(top, bottom, h, n)
  const bead = new T.SphereGeometry(1, 8, 6)
  const block = new T.BoxGeometry()
  let basis = new T.Matrix4()
  const inlay = detailed ? null : new T.MeshPhongMaterial({ vertexColors: true, shininess: 27 })

  // Batch by finish instead of allocating draw calls per button, plume, or uniform.
  function add(shape, mat, at = [0, 0, 0], scale = [1, 1, 1], rot = [0, 0, 0]) {
    const geo = shape.index ? shape.toNonIndexed() : shape.clone()
    geo.deleteAttribute('uv')
    const q = rot.isQuaternion ? rot : new T.Quaternion().setFromEuler(new T.Euler(...rot))
    const matrix = new T.Matrix4().compose(V(at), q, V(scale)).premultiply(basis)
    geo.applyMatrix4(matrix)
    if (inlay) {
      const colors = new Float32Array(geo.attributes.position.count * 3)
      for (let i = 0; i < colors.length; i += 3) mat.color.toArray(colors, i)
      geo.setAttribute('color', new T.BufferAttribute(colors, 3))
      mat = inlay
    }
    if (!buckets.has(mat)) buckets.set(mat, [])
    buckets.get(mat).push(geo)
  }
  const ell = (mat, at, s) => add(bead, mat, at, s)
  const box = (mat, at, s, rot) => add(block, mat, at, s, rot)
  const upright = (mat, x, y, z, r, h, t = r, n = 12) => add(cyl(t, r, h, n), mat, [x, y, z])
  function rod(mat, a, b, r, t = r, n = 8) {
    const from = V(a),
      to = V(b),
      diff = to.clone().sub(from)
    const geo = cyl(t, r, diff.length(), n)
    add(
      geo,
      mat,
      from.lerp(to, 0.5).toArray(),
      [1, 1, 1],
      new T.Quaternion().setFromUnitVectors(up, diff.normalize()),
    )
  }
  function star(mat, x, y, z, R, N = 8) {
    const path = new T.Shape()
    for (let i = 0; i < 2 * N; i++) {
      const a = (i * Math.PI) / N,
        r = i % 2 ? R * 0.34 : i % 4 ? R * 0.74 : R
      const dx = Math.cos(a) * r,
        dy = Math.sin(a) * r
      i ? path.lineTo(dx, dy) : path.moveTo(dx, dy)
    }
    path.closePath()
    add(
      new T.ExtrudeGeometry(path, { depth: 0.012, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 1 }),
      mat,
      [x, y, z - 0.006],
    )
  }
  const pole = -0.666,
    bar = 3.43,
    width = 1.878
  const roll = (mat, lo, hi, r0, r1 = r0) =>
    upright(mat, 0, (lo + hi) * 0.5, 0, r0, hi - lo, r1, detailed ? 72 : 18)
  if (!detailed) {
    // At map scale keep a two-draw-call silhouette with the same footprint and
    // independent, legible cloth. No strength information is used at either LOD.
    roll(boot, 0, 0.12, 1.71, 1.79)
    roll(gold, 0.12, 0.17, 1.79)
    roll(livery, 0.17, 0.27, 1.79, 1.68)
    roll(steel, 0.27, 0.3, 1.68)
    for (const [x, z] of [
      [-0.31, -0.74],
      [-0.31, 0.74],
      [0.6, -0.45],
      [0.6, 0.45],
      [1, 0],
    ]) {
      for (const s of [-1, 1]) {
        box(boot, [x + 0.067 * s, 0.5, z + 0.091 * s], [0.14, 0.42, 0.132], [0, 0, 0.19 * s])
        box(chest, [x + 0.042, 0.996, z + 0.223 * s], [0.14, 0.37, 0.132], [0, 0, 0.21])
      }
      upright(fabric, x, 0.94, z, 0.27, 0.52, 0.22, 6)
      upright(gold, x, 1.2, z, 0.24, 0.066, 0.24, 5)
      upright(steel, x, 1.35, z, 0.12, 0.26, 0.16, 6)
      upright(gilt, x, 1.51, z, 0.17, 0.06, 0.17, 5)
      rod(gilt, [x + 0.08, 1.55, z], [x - 0.17, 1.66, z], 0.05, 0.015, 4)
    }
    upright(gold, pole, 1.99, 0, 0.06, 3.38, 0.05, 6)
    upright(gilt, pole, 3.68, 0, 0.145, 0.26, 0.01, 6)
    rod(gold, [pole - 1.1, bar, 0], [pole + 1.1, bar, 0], 0.05, 0.05, 6)
  } else {
    // Dark rolled metal, enamel, brass knurling and a luminous inset.
    roll(boot, 0, 0.056, 1.67, 1.77)
    roll(bronze, 0.056, 0.084, 1.77, 1.79)
    roll(gold, 0.084, 0.098, 1.79, 1.775)
    roll(steel, 0.098, 0.189, 1.743)
    roll(glow, 0.12, 0.143, 1.75)
    roll(gold, 0.189, 0.218, 1.792, 1.763)
    roll(livery, 0.218, 0.268, 1.743, 1.66)
    roll(gilt, 0.268, 0.281, 1.659, 1.63)
    roll(steel, 0.281, 0.29, 1.625)
    roll(bronze, 0.29, 0.296, 1.47)
    roll(boot, 0.296, 0.299, 1.455)
    for (let i = 0; i < 72; i++) {
      const a = (2 * Math.PI * i) / 72
      const radius = 1.553
      const x = Math.cos(a),
        z = Math.sin(a)
      if (i % 6 === 0) {
        box(gold, [x * radius, 0.294, z * radius], [0.1, 0.014, 0.1], [0, Math.PI / 4 - a, 0])
        box(glow, [x * radius, 0.307, z * radius], [0.047, 0.015, 0.047], [0, Math.PI / 4 - a, 0])
        box(bronze, [x * 1.751, 0.143, z * 1.751], [0.069, 0.093, 0.088], [0, -a, 0])
      } else {
        box(
          i % 3 ? bronze : gilt,
          [x * radius, 0.293, z * radius],
          [i % 3 ? 0.06 : 0.105, 0.012, 0.02],
          [0, -a, 0],
        )
      }
    }

    // Distinct poses, cast shoulder plates, high collars and folded court mantles.
    function figure(x, z, s, yaw, index, captain = false) {
      basis
        .makeRotationY(yaw)
        .scale(new T.Vector3(s, s, s))
        .setPosition(x, 0.299, z)
      const gait = index % 2 ? 1 : -1
      const forward = captain ? 0.067 : 0.093
      ell(steel, [0.005, 0.014, 0], [0.245, 0.022, 0.171])
      for (const side of [-1, 1]) {
        const footX = side * gait * forward
        const footZ = 0.083 * side
        const knee = [footX * 0.66 + 0.03, 0.258, 0.074 * side]
        rod(green ? steel : livery, [0, 0.47, 0.058 * side], knee, 0.071, 0.058)
        rod(boot, knee, [footX, 0.073, footZ], 0.057, 0.042)
        upright(gold, knee[0], 0.265, knee[2], 0.062, 0.026)
        upright(bronze, footX, 0.102, footZ, 0.048, 0.024)
        ell(boot, [footX + 0.034, 0.061, footZ], [0.102, 0.058, 0.06])
        // A paneled cloak fanning out behind each figure.
        rod(fabric, [-0.094, 0.717, 0.102 * side], [-0.256 - 0.021 * gait, 0.27, 0.184 * side], 0.062, 0.044)
        rod(gold, [-0.111, 0.722, 0.105 * side], [-0.273 - 0.021 * gait, 0.275, 0.194 * side], 0.011, 0.012, 5)
      }
      for (let j = -1; j < 2; j++) {
        rod(j === 0 ? livery : fabric, [-0.098, 0.691, 0.057 * j], [-0.305, 0.277, 0.091 * j], 0.077, 0.106)
      }
      rod(gold, [-0.281, 0.218, -0.148], [-0.281, 0.218, 0.148], 0.011)
      upright(livery, 0, 0.46, 0, 0.169, 0.145, 0.116)
      upright(gold, 0, 0.394, 0, 0.17, 0.018, 0.167)
      upright(chest, 0, 0.618, 0, 0.111, 0.264, 0.155)
      upright(boot, 0, 0.508, 0, 0.123, 0.051)
      box(gold, [0.119, 0.508, 0], [0.027, 0.049, 0.062])
      upright(gold, 0, 0.754, 0, 0.109, 0.055, 0.116)
      for (const q of [0.56, 0.627, 0.689]) box(gold, [0.131 + (q - 0.56) * 0.15, q, 0], [0.013, 0.018, 0.152])
      rod(green ? livery : fabric, [0.141, 0.732, 0.076], [0.127, 0.534, -0.085], 0.021, 0.016, 5)
      for (const side of [-1, 1]) {
        const elbow = [-0.025, 0.575, 0.185 * side]
        const wrist = [0.077 + side * gait * 0.058, 0.453, 0.183 * side]
        rod(livery, [0, 0.69, 0.156 * side], elbow, 0.063, 0.056)
        rod(chest, elbow, wrist, 0.054, 0.04)
        rod(gold, wrist, [wrist[0] - 0.02, 0.484, wrist[2]], 0.052, 0.05)
        ell(boot, [wrist[0] + 0.015, 0.423, wrist[2]], [0.05, 0.061, 0.041])
        upright(gold, 0, 0.695, 0.157 * side, 0.091, 0.058, 0.08, 9)
        ell(gilt, [0, 0.725, 0.157 * side], [0.105, 0.039, 0.096])
      }
      basis.multiply(new T.Matrix4().makeRotationY(captain ? 0 : ((index % 3) - 1) * 0.125))
      // Gilt shako, wraparound visor, ribbon of light and swept plume.
      ell(boot, [0.018, 0.835, 0], [0.114, 0.112, 0.102])
      upright(bronze, 0.02, 0.821, 0, 0.103, 0.057, 0.112)
      ell(steel, [0.082, 0.854, 0], [0.066, 0.039, 0.097])
      ell(eye, [0.127, 0.857, 0], [0.027, 0.012, 0.072])
      upright(gold, 0.012, 0.897, 0, 0.137, 0.025, 0.136)
      upright(captain ? gold : steel, 0.006, 0.967, 0, 0.107, 0.116, 0.117)
      upright(gold, 0.006, 1.023, 0, 0.119, 0.024, 0.115)
      box(gilt, [0.115, 0.963, 0], [0.015, 0.11, 0.031])
      for (const side of [-1, 1]) ell(gold, [0.021, 0.855, 0.098 * side], [0.029, 0.046, 0.017])
      const plume = new T.CubicBezierCurve3(
        V([0.049, 1.037, 0]),
        V([0.054, 1.238, 0]),
        V([-0.141, 1.194, 0]),
        V([-0.213, 1.034, 0]),
      )
      const pen = new T.TubeGeometry(plume, 10, 0.05, 7, false)
      const points = pen.attributes.position
      for (let i = 0; i < points.count; i++) {
        const u = Math.floor(i / 8) / 10
        const center = plume.getPointAt(u)
        const point = new T.Vector3().fromBufferAttribute(points, i)
        point
          .sub(center)
          .multiplyScalar(0.13 + 0.9 * Math.sin((u * 0.9 + 0.1) * Math.PI))
          .add(center)
        points.setXYZ(i, point.x, point.y, point.z)
      }
      pen.computeVertexNormals()
      add(pen, captain ? ivory : gilt)
      upright(gold, 0.046, 1.06, 0, 0.033, 0.059, 0.044, 8)
      if (captain) {
        rod(fabric, [-0.037, 1.124, 0.004], [-0.161, 1.239, 0.004], 0.044, 0.013)
        ell(gilt, [0.087, 0.992, 0.005], [0.065, 0.048, 0.047])
      }
      basis.identity()
    }
    let n = 0
    for (const z of [-0.745, 0, 0.745]) {
      for (const x of [-0.745, 0.022, 0.795]) {
        if (z === 0 && x < 0) continue
        const leader = x > 0.5 && z === 0
        figure(x + (leader ? 0.258 : 0), z, leader ? 1.165 : 1 + (n % 3) * 0.024, -z * 0.24, n++, leader)
      }
    }

    upright(bronze, pole, 0.393, 0, 0.211, 0.19, 0.132)
    upright(gold, pole, 0.487, 0, 0.142, 0.037, 0.122)
    upright(gold, pole, 2.025, 0, 0.046, 3.148, 0.034)
    for (const y of [0.6, 0.75, 1.3, 1.5, bar + 0.06]) upright(gilt, pole, y, 0, 0.059, 0.046)
    add(new T.TorusGeometry(0.117, 0.012, 6, 24), gold, [pole, 3.65, 0])
    star(gilt, pole, 3.65, 0, 0.162)
    ell(glow, [pole, 3.65, 0], [0.04, 0.04, 0.038])
    rod(gold, [pole - 1.1, bar, 0], [pole + 1.1, bar, 0], 0.031, 0.031, 10)
    for (const d of [-1, 1]) {
      const x = pole + d * 1.057
      ell(gilt, [x, bar, 0], [0.069, 0.057, 0.057])
      rod(gilt, [x, bar, 0], [x + 0.117 * d, bar, 0], 0.047, 0.001, 8)
      rod(gold, [x, bar, 0], [x + 0.031 * d, bar - 0.484, 0], 0.008)
      ell(gilt, [x + 0.031 * d, bar - 0.508, 0], [0.033, 0.042, 0.033])
      upright(gold, x + 0.031 * d, bar - 0.624, 0, 0.061, 0.177, 0.024)
      for (const sign of [-1, 1]) {
        const path = new T.QuadraticBezierCurve3(
          V([pole, bar + 0.11, 0.022 * sign]),
          V([pole + 0.38 * d, bar - 0.32, 0.139 * sign]),
          V([x, bar, 0.032 * sign]),
        )
        add(new T.TubeGeometry(path, 15, 0.01, 4, false), gilt)
      }
    }
    for (let i = 0; i <= 7; i++) upright(gold, pole + (i / 7 - 0.5) * width * 0.966, bar - 0.037, 0, 0.028, 0.139)
  }
  for (const [mat, parts] of buckets) {
    const merged = mergeGeometries(parts, false)
    const mesh = new T.Mesh(merged, mat)
    mesh.castShadow = mesh.receiveShadow = true
    root.add(mesh)
    for (const part of parts) part.dispose()
  }

  // Thin, two-sided silk. The shield is read from the front on both sides.
  const cloth = new T.ShaderMaterial({
    uniforms: {
      t: { value: 0 },
      seal: { value: crest || null },
      hasSeal: { value: !!crest },
      field: { value: new T.Color(palette.field) },
      depthColor: { value: new T.Color(palette.hem) },
      thread: { value: new T.Color(palette.thread) },
    },
    side: T.FrontSide,
    vertexShader: `
    varying vec2 v;
    varying float fold;
    uniform float t;
    void main(){
      v=vec2(uv.x,1.-uv.y);
      float u=v.x-.5,b=v.y;
      float A=13.*u+2.*b+1.45*t,B=25.*u-3.1*b+t;
      float sway=.7*sin(A)+.26*sin(B);
      float hem=abs(u)*2.;
      float point=.18*(1.-hem)+.24*smoothstep(.72,1.,hem);
      float flex=smoothstep(.03,.24,abs(u));
      float sleeve=.067*(1.-smoothstep(.012,.07,abs(u)));
      vec3 p=vec3(u*1.878-.096*b*b*(1.+.42*sin(t*1.91))*flex, -b*(1.68+point)+.046*b*sway,
          normal.z*(.001+sleeve)+flex*((.023+.112*b)*sway+.073*b*sin(t+u*3.)));
      fold=1.+(.16+.16*b)*cos(A)+.125*cos(B)+sleeve;
      if(normal.z<0.)v.x=1.-v.x;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,
    fragmentShader: `
    varying vec2 v;
    varying float fold;
    uniform sampler2D seal;
    uniform bool hasSeal;
    uniform vec3 field,depthColor,thread;
    void main(){
      vec2 q=v;
      vec2 a=abs(q-.5);
      float d=.5-max(a.x,a.y);
      float aa=max(.001,fwidth(d)*.5);
      float border=1.-smoothstep(.012-aa,.012+aa,d);
      float line=1.-smoothstep(.003-aa,.003+aa,abs(d-.044));
      float inside=1.-smoothstep(.003-aa,.003+aa,abs(d-.078));
      vec3 color=mix(field,depthColor,smoothstep(.31,.68,length(a)));
      vec2 motif=abs(fract(q*vec2(13.,14.))-.5);
      float loom=1.-smoothstep(.018,.056,abs(motif.x+motif.y-.39));
      color+=field*(.09*loom);
      color=mix(color,depthColor,1.-smoothstep(.061,.08,d));
      vec2 curl=vec2(a.x-.383,a.y-.368);
      float embroider=1.-smoothstep(.045,.054,abs(curl.x)+abs(curl.y));
      float stud=1.-smoothstep(.016,.023,length(curl));
      float stitch=1.-smoothstep(.010,.017,abs(d-.027)+.085*min(motif.x,motif.y));
      color=mix(color,thread,max(max(border,max(line,.76*inside)),max(embroider-stud,stitch)));
      vec2 c=(q-vec2(.5,.478))/vec2(.634,.714)+.5;
      if(hasSeal && min(c.x,c.y)>=0. && max(c.x,c.y)<=1.){
        vec4 herald=texture2D(seal,vec2(c.x,1.-c.y));
        color=mix(color,herald.rgb,herald.a);
      }
      color=color*fold+thread*.06*max(fold-1.,0.);
      gl_FragColor=vec4(color,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  })
  // Two cloth panels meet at the edges and leave a sleeve around the staff.
  const front = new T.PlaneGeometry(width, 2, detailed ? 48 : 12, detailed ? 30 : 6).translate(0, -1, 0)
  const back = front.clone()
  for (let i = 0; i < back.attributes.normal.count; i++) back.attributes.normal.setZ(i, -1)
  const indices = back.index.array
  for (let j = 0; j < indices.length; j += 3) [indices[j + 1], indices[j + 2]] = [indices[j + 2], indices[j + 1]]
  const fabricGeometry = mergeGeometries([front, back], false)
  fabricGeometry.boundingBox = new T.Box3(V([-1.11, -2, -0.25]), V([1, 0, 0.25]))
  fabricGeometry.boundingSphere = fabricGeometry.boundingBox.getBoundingSphere(new T.Sphere())
  const flag = new T.Mesh(fabricGeometry, cloth)
  flag.position.set(pole, bar - 0.065, 0)
  root.add(flag)
  root.userData.animate = (t) => {
    cloth.uniforms.t.value = t + (green ? 0 : 1.074)
  }
  return root
}
