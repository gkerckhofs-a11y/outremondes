import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PACKAGE, assetLinks} from './assetlinks.mjs'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const pwa = JSON.parse(read('../public/manifest.webmanifest'))
const gradle = read('./app/build.gradle')
const manifest = read('./app/src/main/AndroidManifest.xml')
const strings = read('./app/src/main/res/values/strings.xml')
test('Android reprend le Nexus, la marque et le domaine de la PWA', () => {
  assert.match(strings, /<string name="app_name">Outreciel<\/string>/)
  assert.ok(strings.includes('https://outreciel.be' + pwa.start_url))
  assert.ok(strings.includes(pwa.theme_color))
  assert.ok(manifest.includes('android:host="outreciel.be"'))
  assert.ok(manifest.includes('android:autoVerify="true"'))
  assert.ok(manifest.includes('customtabs'))
  assert.ok(!manifest.includes('WebView'))
  assert.ok(pwa.icons.some(i => i.src === '/outreciel-512.png' && i.sizes === '512x512'))
  const icon = readFileSync(new URL('../public/outreciel-512.png', import.meta.url))
  assert.equal(icon.readUInt32BE(16), 512)
  assert.equal(icon.readUInt32BE(20), 512)
})
test('API 36, paquet identique à Digital Asset Links, pas de permissions métier', () => {
  assert.match(gradle, /targetSdk 36/)
  assert.match(gradle, /compileSdk 36/)
  assert.ok(gradle.includes("applicationId '" + PACKAGE + "'"))
  assert.ok(!manifest.includes('<uses-permission'))
})
test('l’association exige une empreinte SHA-256, sans valeur fictive par défaut', () => {
  for (const bad of [undefined, '', 'fake', 'AA:BB', Array(32).fill('00').join(':')]) {
    assert.throws(() => assetLinks(bad))
  }
  const fingerprint = Array.from({length: 32}, (_, i) => i.toString(16).padStart(2, '0')).join(':')
  const links = assetLinks(fingerprint)
  assert.equal(links[0].target.package_name, PACKAGE)
  assert.deepEqual(links[0].target.sha256_cert_fingerprints, [fingerprint.toUpperCase()])
  assert.deepEqual(links[0].relation, ['delegate_permission/common.handle_all_urls'])
})

test('Android Browser Helper déclare le composant de gestion des données requis au démarrage (régression 1.0.0)', () => {
  const activity = manifest.match(/<activity\s+android:name="com\.google\.androidbrowserhelper\.trusted\.ManageDataLauncherActivity"[\s\S]*?<\/activity>/)?.[0]
  assert.ok(activity, 'Composant manquant : plantage au lancement avec Android Browser Helper 2.8.0')
  assert.match(activity, /android:exported="false"/)
  assert.match(activity, /android:enabled="true"/)
  assert.match(activity, /android\.support\.customtabs\.trusted\.MANAGE_SPACE_URL/)
  assert.match(activity, /android:value="@string\/launch_url"/)
})
