import { chromium, expect, type Page, type BrowserContext } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { setTimeout as wait } from 'node:timers/promises'
import { randomBytes, randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { Secret, TOTP } from 'otpauth'
import { pool, transaction, type Fields } from '../lib/db'
import { encounterAction } from '../lib/encounter-actions'
import { localTime } from '../ui/encounter-common'
import { passwordHash } from '../lib/auth'
import { migrate } from '../lib/setup'
import { professionFixture } from '../tests/campagne-professions'
import { type FixtureActor } from '../tests/campagne-terrestre'
import { startCluster, closeTestPool, freePort } from '../tests/cluster'
const cluster = await startCluster(),
  port = await freePort(),
  base = 'http://127.0.0.1:' + port
Object.assign(process.env, {
  CAMPAIGN_KIND: 'test',
  DATABASE_URL: cluster.url,
  APP_URL: base,
  NEXT_TELEMETRY_DISABLED: '1',
  MAIL_MODE: 'file',
})
let server: ReturnType<typeof spawn> | undefined,
  browser: Awaited<ReturnType<typeof chromium.launch>> | undefined
const time = (min: number) => localTime(new Date(Date.now() + min * 60000))
const name = 'Le Bal des verrières',
  address = 'Vestibule privé de l’Orangerie',
  clue = 'Le registre des Sept Verrières',
  secretNote = 'Le filigrane date du premier règne.'
const publicText = 'Sous le sceau de la duchesse, trois feuillets attendent leurs lecteurs.'
const checks: string[] = []
function checked(label: string) {
  checks.push(label)
  console.log('✓ ' + label)
}
async function capture(p: Page, file: string) {
  const dir = process.env.OUTRECIEL_CAPTURES
  if (!dir) return
  await mkdir(dir, { recursive: true })
  await sharp(await p.screenshot({ animations: 'disabled' }))
    .webp({ quality: 79 })
    .toFile(join(dir, file + '.webp'))
}
async function auth(a: FixtureActor, width: number): Promise<BrowserContext> {
  const password = randomBytes(16).toString('base64url'),
    secret = a.elevated ? new Secret().base32 : null
  await pool().query('UPDATE accounts SET hash=$2,otp_secret=$3 WHERE id=$1', [
    a.id,
    await passwordHash(password),
    secret,
  ])
  const ctx = await browser!.newContext({
    baseURL: base,
    viewport: { width, height: width < 600 ? 844 : 900 },
    locale: 'fr-BE',
  })
  const r = await ctx.request.post('/action/connexion', {
    headers: { origin: base, accept: 'application/json' },
    form: {
      email: a.id + '@example.test',
      password,
      code: secret ? new TOTP({ secret }).generate() : '',
    },
  })
  expect((await r.json()).ok).toBe(true)
  return ctx
}
const act = (a: FixtureActor, operation: string, fields: Fields) =>
  transaction((db) => encounterAction(db, a, { operation, requete: randomUUID(), ...fields }))
try {
  await migrate()
  const f = await professionFixture()
  server = spawn(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(port)],
    { stdio: 'ignore', env: process.env }
  )
  await expect
    .poll(
      async () => {
        try {
          return (await fetch(base)).status
        } catch {
          return 0
        }
      },
      { timeout: 30000 }
    )
    .toBe(200)
  if (process.argv.includes('--visite')) {
    const dest = await act(f.artist, 'nouvelle', {
        titre: name,
        format: 'Bal',
        debut: time(-10),
        fin: time(150),
        texte: publicText,
        pratique: address,
        portee: 'cartons',
        admission: 'directe',
      }),
      id = new URL(dest, base).searchParams.get('rencontre')!
    await act(f.artist, 'publier', { rencontre: id, version: '1' })
    for (const a of [f.scholar, f.peer]) {
      await act(f.artist, 'inviter', { rencontre: id, destinataire: a.id })
      await act(a, 'répondre', { rencontre: id, choix: 'accepté' })
    }
    await act(f.artist, 'support', {
      rencontre: id,
      niveau: 'A',
      titre: clue,
      description: publicText,
      source: 'Archives ducales',
      competence1: 'ARCHIVES',
      note1: secretNote,
    })
    console.log('Rencontre privée des Verrières · ' + base + dest)
    for (const [role, a] of [
      ['hote', f.artist],
      ['lecteur', f.scholar],
      ['arbitre', f.peer],
      ['regie', f.staff],
    ] as const) {
      const email = role + '@verrieres.example',
        pw = randomBytes(15).toString('base64url'),
        seed = a.elevated ? new Secret().base32 : null
      await pool().query('UPDATE accounts SET email=$2,hash=$3,otp_secret=$4 WHERE id=$1', [
        a.id,
        email,
        await passwordHash(pw),
        seed,
      ])
      console.log(role + ' · ' + email + ' · ' + pw + (seed ? ' · clé TOTP temporaire ' + seed : ''))
    }
    const reader = createInterface({ input: process.stdin, output: process.stdout })
    console.log('Ctrl-C pour fermer cette campagne éphémère.')
    await Promise.race([once(process, 'SIGINT'), once(process, 'SIGTERM'), once(reader, 'close')])
    reader.close()
  } else {
    browser = await chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
      args: ['--disable-dev-shm-usage'],
    })
    const host = await auth(f.artist, 390),
      guest = await auth(f.scholar, 390),
      third = await auth(f.other, 390),
      regie = await auth(f.staff, 1440)
    const h = await host.newPage(),
      g = await guest.newPage(),
      z = await third.newPage(),
      r = await regie.newPage()
    await h.goto('/jeu/politique?vue=saison')
    await h.getByRole('link', { name: 'Préparer un carnet de rencontre', exact: true }).click()
    await h.getByLabel('Nom de la rencontre').fill(name)
    await h.getByLabel('Texte du carton').fill(publicText)
    await h.getByLabel('Début à Bruxelles').fill(time(-15))
    await h.getByLabel('Fin à Bruxelles').fill(time(100))
    await h.getByLabel('Adresse exacte et instructions des invités confirmés').fill(address)
    await h.getByRole('button', { name: 'Préparer le brouillon' }).click()
    await expect(h.getByRole('heading', { name, exact: true })).toBeVisible()
    await h.getByRole('button', { name: 'Publier dans la Saison mondaine' }).click()
    await h.getByLabel('Invité à contacter').selectOption(f.scholar.id)
    await h.getByRole('button', { name: 'Envoyer le carton', exact: true }).click()
    await expect(h.locator('strong').filter({ hasText: 'Lysandre des Archives' })).toBeVisible()
    const id = new URL(h.url()).searchParams.get('rencontre')!,
      event = '/jeu/rencontres?rencontre=' + id
    checked('Hôte sur mobile : calendrier, brouillon, publication et carton personnel')
    await g.goto('/jeu/politique?vue=saison')
    await g.getByRole('link', { name: 'Ouvrir la rencontre' }).click()
    expect(await g.content()).not.toContain(address)
    await g.getByRole('button', { name: 'Accepter le carton' }).click()
    await expect(g.locator('p').filter({ hasText: address }).first()).toBeVisible()
    await expect(g.getByRole('navigation', { name: 'Rubriques de la rencontre' })).toBeVisible()
    expect(await g.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await capture(g, 'carton-mobile')
    checked('Invité sur mobile : adresse masquée avant réponse, carnet utilisable à 390 px')
    await guest.setOffline(true)
    await expect(g.getByText(/Connexion interrompue/)).toBeVisible()
    await guest.setOffline(false)
    await expect(g.getByText(/Connexion interrompue/)).toHaveCount(0)
    await h.getByRole('link', { name: 'Indices', exact: true }).click()
    await h.getByText('Créer un indice local', { exact: true }).click()
    await h.getByLabel('Titre du support', { exact: true }).fill(clue)
    await h.getByLabel('Texte commun de l’indice').fill(publicText)
    await h.getByLabel('Provenance dans le récit').fill('Archives ducales')
    await h.getByText('Lecture réservée 1', { exact: true }).click()
    await h.getByLabel('Compétence nécessaire').first().selectOption('ARCHIVES')
    await h.getByLabel('Texte réservé à cette compétence').first().fill(secretNote)
    await h.getByRole('button', { name: 'Créer l’indice', exact: true }).click()
    await h.getByRole('link', { name: 'Imprimer les indices communs' }).click()
    await expect(h.getByRole('heading', { name: 'Planches communes à distribuer' })).toBeVisible()
    expect(await h.content()).not.toContain(secretNote)
    await h.emulateMedia({ media: 'print' })
    const paper = await h.pdf({ format: 'A4' })
    expect(paper.subarray(0, 4).toString()).toBe('%PDF')
    await h.emulateMedia({ media: 'screen' })
    // Sur mobile, la barre fixe peut masquer le bas du carton après l’aperçu papier.
    const printedCode = h.locator('.gn-qr svg')
    await printedCode.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    const qr = await printedCode.screenshot(),
      dest = await h.locator('.gn-qr a').getAttribute('href')
    expect(dest).toBeTruthy()
    await capture(h, 'fiche-a-imprimer')
    checked(
      'Planche A4 du carton : véritable QR, texte commun, aucune lecture privée dans la réponse HTML'
    )
    await g.goto('/jeu/rencontres')
    await g.getByText('Photographier un support ou un sceau de présence', { exact: true }).click()
    await g
      .locator('input[type=file]')
      .setInputFiles({ name: 'carton.png', mimeType: 'image/png', buffer: qr })
    await expect(g.getByRole('heading', { name: clue })).toBeVisible()
    await expect(g.getByText(secretNote, { exact: false })).toBeVisible()
    await g.goto('/jeu/rencontres')
    await g.getByLabel('Code du support').fill(new URL(dest!).searchParams.get('code')!)
    await g.getByRole('button', { name: 'Lire le code' }).click()
    await expect(g.getByRole('heading', { name: clue })).toBeVisible()
    await capture(g, 'lecture-mobile')
    await z.goto(dest!)
    await expect(z.getByText('Ce support est indisponible pour votre personnage.')).toBeVisible()
    expect(await z.content()).not.toContain(secretNote)
    expect(await z.content()).not.toContain(clue)
    const anon = await browser.newContext({ baseURL: base })
    const ap = await anon.newPage()
    await ap.goto(dest!)
    expect(new URL(ap.url()).searchParams.get('suite')).toBe(
      new URL(dest!).pathname + new URL(dest!).search
    )
    await anon.close()
    checked(
      'Photo du QR et saisie du code : même lecture, refus d’un tiers et lien conservé à la connexion'
    )
    await h.goto(event + '&vue=atelier')
    await h.getByText('Proposer une carte de rôle', { exact: true }).click()
    await h.getByLabel('Interprète pressenti').selectOption(f.scholar.id)
    await h.getByLabel('Présentation en scène').selectOption('identité masquée')
    await h.getByLabel('Nom de scène').fill('La dame de l’Équinoxe')
    await h
      .getByLabel('Indication privée pour l’interprète')
      .fill('Une lettre venue du pavillon de verre.')
    await h.getByRole('button', { name: 'Proposer le rôle personnel' }).click()
    await g.goto(event + '&vue=atelier')
    await g.getByRole('button', { name: 'Prendre ce rôle pour la scène' }).click()
    await expect(g.getByText('La dame de l’Équinoxe · identité masquée')).toBeVisible()
    await h.reload()
    expect(await h.content()).not.toContain('Une lettre venue du pavillon de verre.')
    checked(
      'Rôle secondaire en salon : proposition personnelle, consentement et nom de scène sans exposition du brief'
    )
    await g.goto(event)
    await g.getByText('Consignes et interruption du jeu', { exact: true }).click()
    await g.getByRole('button', { name: 'Suspendre le jeu' }).click()
    await expect(
      g.getByText('STOP JEU · rencontre suspendue. La reprise sera annoncée par la régie.')
    ).toBeVisible()
    await g.getByText('Consignes et interruption du jeu', { exact: true }).click()
    await g.getByLabel('Signalement confidentiel à la régie').fill('Signal privé du test de réception.')
    await g.getByRole('button', { name: 'Envoyer à la régie' }).click()
    await h.goto(event)
    expect(await h.content()).not.toContain('Signal privé du test de réception.')
    await r.goto('/regie')
    await r.getByRole('link', { name: 'Rencontres et missions', exact: true }).click()
    await r.getByRole('link', { name, exact: true }).click()
    await expect(r.getByText('Signal privé du test de réception.')).toBeVisible()
    await r.getByLabel('Motif de la reprise').fill('Les invités sont de nouveau disponibles.')
    await r.getByRole('button', { name: 'Autoriser la reprise' }).click()
    await expect(r.getByText(/suivi des dossiers/)).toBeVisible()
    await capture(r, 'regie-rencontre')
    checked('Interruption du jeu, signalement confidentiel et reprise par la régie sur ordinateur')
    await act(f.artist, 'inviter', { rencontre: id, destinataire: f.peer.id })
    await act(f.peer, 'répondre', { rencontre: id, choix: 'accepté' })
    const witness = await auth(f.peer, 390),
      w = await witness.newPage()
    await r.getByText('Préparer un modèle de mission', { exact: true }).click()
    await r.getByLabel('Titre du modèle').fill('Lecture du pli ducal')
    await r.getByLabel('Brief de mission').fill('Présenter le tirage des deux sceaux.')
    await r.getByLabel('Preuve attendue').fill('Deux numéros concordants.')
    await r.getByLabel('Source et référence de la mission').fill('Ordonnance des Verrières')
    await r.getByRole('button', { name: 'Signer le modèle' }).click()
    await h.goto(event + '&vue=missions')
    await h.getByText('Proposer une mission', { exact: true }).click()
    await h.getByLabel('Modèle de mission').selectOption({ label: 'Lecture du pli ducal' })
    await h.getByLabel('Participant pressenti').selectOption(f.scholar.id)
    await h
      .getByLabel('Proposition et alternative par écrit')
      .fill('Présenter le pli ou en déposer une lecture écrite.')
    await h.getByRole('button', { name: 'Soumettre la proposition' }).click()
    await g.goto(event + '&vue=missions')
    await g.getByRole('button', { name: 'Accepter ma mission' }).click()
    await r.goto('/regie/rencontres?rencontre=' + id)
    await r.getByLabel('Référent indépendant').selectOption(f.peer.id)
    await r.getByRole('button', { name: 'Prévalider la mission' }).click()
    await w.goto(event + '&vue=missions')
    await w.getByRole('button', { name: 'Ouvrir la mission' }).click()
    await w
      .getByLabel('Faits constatés et référence de la preuve')
      .fill('Les deux cartes portent le même sceau.')
    await w.getByRole('button', { name: 'Soumettre le rapport au greffe' }).click()
    await r.reload()
    await r.getByLabel('Preuve vérifiée et décision').fill('Registre comparé au dépôt du Conservatoire.')
    await r.getByRole('button', { name: 'Reconnaître le résultat' }).click()
    await g.reload()
    await expect(g.getByText('reconnue', { exact: true })).toBeVisible()
    await g.getByRole('heading', { name: 'Lecture du pli ducal' }).scrollIntoViewIfNeeded()
    await capture(g, 'mission-reconnue')
    await r.getByText('Rectifier un acte reconnu', { exact: true }).click()
    await r.getByLabel('Décision de correction').selectOption('précision')
    await r.getByLabel('Motif de la rectification').fill('La référence du plumier a été vérifiée.')
    await r.getByLabel('Preuve rectifiée ou point à réexaminer').fill('Folio authentifié, pièce 14.')
    await r.getByRole('button', { name: 'Consigner la rectification' }).click()
    await g.reload()
    await expect(g.getByText(/Rectification 1 · précision/)).toBeVisible()
    checked(
      'Mission sur mobile et ordinateur : choix du joueur, mandat indépendant, rapport puis reconnaissance au greffe'
    )
    await h.goto(event)
    await h.getByText('Clôture et annulation', { exact: true }).click()
    await h.getByLabel('Compte rendu de la rencontre').fill('Le registre retourne à la duchesse.')
    await h.getByRole('button', { name: 'Clore la rencontre', exact: true }).click()
    await expect(h.getByText(/Compte rendu · Le registre/)).toBeVisible()
    await g.goto(dest!)
    await expect(g.getByText('Ce support est indisponible pour votre personnage.')).toBeVisible()
    checked('Clôture par l’hôte et expiration effective de la lecture privée')
    console.log(checks.length + ' parcours et contrôles vérifiés.')
  }
} finally {
  await browser?.close()
  if (server && server.exitCode === null) {
    const exited = once(server, 'exit')
    server.kill('SIGTERM')
    await Promise.race([exited, wait(3000)])
  }
  await closeTestPool(pool())
  await cluster.stop()
}
