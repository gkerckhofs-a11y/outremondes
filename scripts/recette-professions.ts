import { chromium, expect, type BrowserContext } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { randomBytes, randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { TOTP, Secret } from 'otpauth'
import { pool, one } from '../lib/db'
import { available, personalAccount } from '../lib/economy-ledger'
import { professionFixture, greffe } from '../tests/campagne-professions'
import { passwordHash } from '../lib/auth'
import { migrate } from '../lib/setup'
import { closeTestPool, startCluster, freePort } from '../tests/cluster'
import { makeFixtureActor, amber, a0, type FixtureActor } from '../tests/campagne-terrestre'
import { diplomaticCredentialsPath, houseActsPath } from '../lib/palace-routes'
import { passageOfficePath } from '../lib/passage-notices'
const cluster = await startCluster(), port = await freePort(), base = 'http://127.0.0.1:' + port
Object.assign(process.env, { CAMPAIGN_KIND: 'test', DATABASE_URL: cluster.url, APP_URL: base, NEXT_TELEMETRY_DISABLED: '1', MAIL_MODE: 'file' })
let server: ReturnType<typeof spawn> | undefined, browser: Awaited<ReturnType<typeof chromium.launch>> | undefined
const checks: string[] = []
function checked(label: string) { checks.push(label); console.log('✓ ' + label) }
try {
  await migrate()
  const f = await professionFixture()
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(port)], { stdio: 'ignore', env: process.env })
  await expect.poll(async () => {
    try {
      return (await fetch(base)).status
    }
    catch {
      return 0
    }
  }, { timeout: 30000 }).toBe(200)
  if (process.argv.includes('--visite')) {
    const roles: [
      string,
      FixtureActor
    ][] = [['artiste', f.artist], ['cartographe', f.cartographer], ['maitre', f.scholar], ['temoin', f.peer], ['ambre', f.lord], ['opale', f.other], ['regie', f.staff]]
    let staffSecret = ''
    console.log('Campagne éphémère des Verrières · ' + base + '/jeu/professions')
    console.log('Les comptes ci-dessous appartiennent uniquement à cette démonstration locale.')
    for (const [role, a] of roles) {
      const email = role + '@verrieres.example', pw = randomBytes(15).toString('base64url'), secret = a.elevated ? new Secret().base32 : null
      await pool().query('UPDATE accounts SET email=$2,hash=$3,otp_secret=$4 WHERE id=$1', [a.id, email, await passwordHash(pw), secret])
      console.log(email + '   ' + pw)
      if (secret)
        staffSecret = secret
    }
    const reader = createInterface({ input: process.stdin, output: process.stdout })
    const showCode = () => console.log('Code temporaire de la régie · ' + new TOTP({ secret: staffSecret }).generate())
    showCode()
    console.log('Entrée renouvelle le code de régie. Ctrl+C ferme la campagne et efface les données d’essai.')
    reader.on('line', showCode)
    await Promise.race([once(process, 'SIGINT'), once(process, 'SIGTERM'), once(reader, 'close')])
    reader.close()
  }
  else {
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined, args: ['--disable-dev-shm-usage'] })
    async function visit(a: FixtureActor, width: number): Promise<BrowserContext> {
      const pw = randomBytes(24).toString('base64url'), secret = a.elevated ? new Secret().base32 : null
      await pool().query('UPDATE accounts SET hash=$1,otp_secret=$2 WHERE id=$3', [await passwordHash(pw), secret, a.id])
      const ctx = await browser!.newContext({ baseURL: base, viewport: { width, height: width === 390 ? 844 : 900 }, locale: 'fr-BE' })
      const login = await ctx.request.post('/action/connexion', { headers: { origin: base, accept: 'application/json' }, form: { email: a.id + '@example.test', password: pw, code: secret ? new TOTP({ secret }).generate() : '' } })
      expect((await login.json()).ok).toBe(true)
      return ctx
    }
    const adm = await visit(f.staff, 1440), carto = await visit(f.cartographer, 390), art = await visit(f.artist, 390), master = await visit(f.scholar, 1440), third = await visit(f.peer, 390)
    const p = await carto.newPage(), q = await art.newPage(), g = await adm.newPage(), m = await master.newPage(), r = await third.newPage()
    const screen = process.env.OUTRECIEL_CAPTURES
    async function capture(page: typeof p, name: string, anchor: string) {
      if (!screen)
        return
      await mkdir(screen, { recursive: true })
      const subject = page.getByText(anchor, { exact: true }).first()
      await subject.scrollIntoViewIfNeeded()
      if ((page.viewportSize()?.width || 0) <= 600)
        await subject.evaluate(element => window.scrollTo(0, window.scrollY + element.getBoundingClientRect().top - 85))
      await sharp(await page.screenshot({ animations: 'disabled' })).webp({ quality: 79 }).toFile(join(screen, name + '.webp'))
    }
    const desk = '/jeu/professions', tab = (v: string) => desk + '?vue=' + v
    await p.goto('/jeu')
    await p.getByRole('navigation',{name:'Mes raccourcis'}).getByRole('link',{name:'Mon bureau de métier'}).click()
    await expect(p.getByRole('heading',{name:'Mes autres actions et dossiers'})).toBeVisible()
    await expect(p.getByRole('heading',{name:'Bureau des Explorateurs',exact:true})).toBeVisible()
    await expect(p.locator('#bureau-metier').getByRole('link',{name:'Études cartographiques',exact:true})).toBeVisible()
    await expect(p.locator('#bureau-metier').getByRole('link',{name:'Proposer mes services',exact:true})).toHaveAttribute('href',/competence=CARTOGRAPHIE/)
    await expect(p.locator('#actions-metier').getByRole('link',{name:'Œuvres et prestige',exact:true})).toBeVisible()
    await m.goto('/personnage?onglet=carriere')
    await expect(m.getByRole('heading',{name:'Mes autres actions et dossiers'})).toBeVisible()
    await expect(m.getByRole('heading',{name:'Cabinet des recherches',exact:true})).toBeVisible()
    await expect(m.locator('#bureau-metier').getByRole('link',{name:'Recherches et établissements',exact:true})).toBeVisible()
    await expect(m.locator('#actions-metier').getByRole('link',{name:'Œuvres et prestige',exact:true})).toHaveCount(0)
    await expect(m.locator('#bureau-metier').getByRole('link',{name:'Œuvres et prestige',exact:true})).toHaveCount(0)
    await p.locator('#bureau-metier').getByRole('link',{name:'Proposer mes services',exact:true}).click()
    await expect(p.locator('#mes-services details[open]')).toHaveCount(1)
    await expect(p.getByRole('button',{name:'Mettre à jour mon offre'})).toBeVisible()
    await expect(p.locator('#mes-services option[value="CARTOGRAPHIE"]')).toHaveCount(0)
    await p.goto(tab('annuaire')+'&proposer=1&type=service&competence=MEDECINE#mes-services')
    await expect(p.locator('#mes-services details[open]')).toHaveCount(0)
    await p.goto('/personnage?onglet=carriere')
    checked('Étal · réouverture de l’offre existante et compétence non acquise ignorée')
    await p.getByRole('navigation',{name:'Dans cette rubrique du personnage'}).getByRole('link',{name:'Annuaire',exact:true}).click()
    await expect(p.getByRole('heading', { level:1, name: 'Annuaire' })).toBeVisible()
    await p.getByRole('combobox', { name: 'Compétence', exact: true }).selectOption('ARTS')
    await p.getByRole('button', { name: 'Filtrer' }).click()
    await expect(p.getByRole('heading', { name: 'Ariane des Verrières' })).toBeVisible()
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await capture(p, 'annuaire-mobile', 'Trouver un professionnel')
    checked('Téléphone de 390 px · annuaire accessible depuis le terminal, filtré par compétence')
    const privateTitle = 'Élégie confidentielle des Verrières', proof = 'Manuscrit remis à la cartographe'
    await p.getByText('Passer commande', { exact: true }).click()
    const terms=p.locator('.form-options').filter({hasText:'Droits de publication'})
    await expect(terms).not.toHaveAttribute('open','')
    await terms.locator('summary').click()
    await expect(terms.getByLabel('Droits de publication')).toHaveValue('Remise privée au commanditaire')
    await terms.locator('summary').click()
    const order=p.locator('form.work-form').filter({has:terms})
    const sendOrder=order.getByRole('button',{name:'Proposer la commande'})
    const description=order.locator('textarea[name="livrable"]')
    const cost=order.locator('input[name="prix"]')
    await sendOrder.click()
    await expect(description).toBeFocused()
    await expect(description).toHaveAccessibleDescription('Renseignez ce champ.')
    await description.fill('a'.repeat(1000))
    await expect(order.locator('label[data-limit]')).toHaveAttribute('data-count','1000 / 1000')
    await description.fill(privateTitle)
    await expect(order.locator('label[data-limit]')).toHaveCount(0)
    await terms.locator('summary').click()
    await terms.locator('input').fill('')
    await terms.locator('summary').click()
    await sendOrder.click()
    await expect(terms.locator('input')).toBeFocused()
    await terms.locator('input').fill('Remise privée au commanditaire')
    await terms.locator('summary').click()
    await cost.fill('-1')
    await sendOrder.click()
    await expect(cost).toHaveAccessibleDescription('Minimum autorisé · 0')
    await expect(description).toHaveValue(privateTitle)
    for(const width of [320,390]){
      await p.setViewportSize({width,height:844})
      expect(await order.evaluate(form=>form.scrollWidth<=form.clientWidth+1&&
        Array.from(form.querySelectorAll('input,textarea,select,button')).every(el=>{
          const rect=el.getBoundingClientRect()
          return !rect.width||rect.height>=44&&rect.right<=innerWidth
        }))).toBe(true)
    }
    if(screen)await order.screenshot({path:join(screen,'saisie-mobile.png')})
    checked('Saisie mobile · erreurs, volet fermé, limites, conservation des saisies et cibles tactiles')
    await p.getByLabel('Prix convenu en crédits').fill('2')
    await p.getByLabel('Engagement du prestataire').selectOption('cycle')
    await expect(order.locator('.work-error,[aria-invalid=true]')).toHaveCount(0)
    const guard=await order.evaluate(form=>{
      const first=form.dispatchEvent(new SubmitEvent('submit',{bubbles:true,cancelable:true}))
      const second=form.dispatchEvent(new SubmitEvent('submit',{bubbles:true,cancelable:true}))
      const message=form.querySelector('.work-status')?.textContent
      window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))
      return {first,second,message,ready:!form.hasAttribute('aria-busy')}
    })
    expect(guard).toEqual({first:true,second:false,message:'Envoi en cours…',ready:true})
    checked('Envoi · deuxième événement bloqué et formulaire réactivé au retour')
    await sendOrder.click()
    await q.goto(tab('commandes'))
    await expect(q.getByRole('heading', { name: privateTitle })).toBeVisible()
    await q.getByRole('button', { name: 'Signer et réserver mon action' }).click()
    await q.getByLabel('Livrable ou preuve de remise').fill(proof)
    await q.getByRole('button', { name: 'Remettre le travail' }).click()
    await p.goto(tab('commandes'))
    await p.getByRole('button', { name: 'Confirmer la remise pour la clôture' }).click()
    await expect(p.getByText(/2 crédits · confirmée/)).toBeVisible()
    checked('Commande sur mobile · signature du prestataire, remise, accusé du commanditaire et séquestre')
    await r.goto(tab('commandes'))
    expect(await r.content()).not.toContain(privateTitle)
    expect(await r.content()).not.toContain(proof)
    expect((await third.request.get('/regie/professions')).status()).toBe(404)
    checked('Commande et greffe privés pour un tiers, y compris dans le HTML')
    await q.goto(tab('annuaire') + '&type=formation')
    await q.getByText('Demander une formation', { exact: true }).click()
    await q.getByLabel('Ce que je souhaite apprendre').fill('Comparer les sceaux des deux actes')
    await q.getByRole('button', { name: 'Envoyer ma demande' }).click()
    await m.goto(tab('parcours'))
    await m.getByRole('button', { name: 'Accepter l’élève' }).click()
    await m.getByLabel('Travail réalisé avec l’élève').fill('Les deux sceaux sont identifiés et datés.')
    await m.getByRole('button', { name: 'Attester la formation' }).click()
    await q.goto(tab('parcours'))
    await q.getByRole('button', { name: 'Confirmer que j’ai suivi la formation' }).click()
    await expect(q.getByText(/à distance · confirmée/)).toBeVisible()
    await q.getByRole('button', { name: 'Acquérir la compétence avec trois marques' }).click()
    await expect(q.getByText(/Trois marques de trois cycles distincts/i)).toBeVisible()
    await capture(q, 'apprentissage-mobile', 'Mes formations')
    checked('Formation à distance sur deux appareils, double confirmation et contrôle des marques')
    const clue = 'Trois feuilles du même atlas portent une marque en filigrane.', secretFinding = 'Les trois vues dessinent le relevé de la station des Iris.'
    await p.goto(tab('expeditions'))
    await expect(p.getByText(clue)).toBeVisible()
    expect(await p.content()).not.toContain(secretFinding)
    await r.goto(tab('expeditions'))
    expect(await r.content()).not.toContain(clue)
    checked('Indice pour les lecteurs autorisés et révélation future absente du navigateur')
    await g.goto('/regie/professions')
    await expect(g.getByRole('heading', { name: 'Greffe des professions' })).toBeVisible()
    const cell = randomUUID(), invite = randomUUID(), privateHistory = 'Le carnet de velours repose dans la bibliothèque des Iris.'
    await greffe(f.staff, { operation: 'fonder-cellule', id: cell, nom: 'Les lecteurs du velours', acte: 'Fiction créée pour la recette.' })
    await greffe(f.staff, { operation: 'inviter-cellule', id: invite, cellule: cell, personne: f.artist.person, invitation: 'Recevrez-vous un pli du Conservatoire ?', histoire: privateHistory })
    await q.goto(tab('plis'))
    expect(await q.content()).not.toContain(privateHistory)
    await q.getByLabel('Votre réponse').selectOption('accepter')
    await q.getByRole('button', { name: 'Répondre à l’invitation' }).click()
    await expect(q.getByText(privateHistory)).toBeVisible()
    await r.goto(tab('plis') + '&id=' + invite)
    expect(await r.content()).not.toContain(privateHistory)
    expect(await r.content()).not.toContain('Les lecteurs du velours')
    await q.getByText('Mettre fin à ma participation').click()
    await Promise.all([
      q.waitForEvent('framenavigated', frame => frame === q.mainFrame()),
      q.getByRole('button', { name: 'Quitter le cercle' }).click(),
    ])
    await q.waitForLoadState('load')
    expect(await q.content()).not.toContain(privateHistory)
    checked('Pli scellé · consentement avant lecture, confidentialité face aux URL devinées et retrait')
    await q.goto(tab('salons'))
    await q.getByText('Recevoir mes invités dans un salon', { exact: true }).click()
    await q.getByLabel('Titre du support').fill('Lecture des Iris sous verre')
    await q.getByLabel('Description commune aux invités').fill('Une carte repose sous verre.')
    await q.getByLabel('Provenance', { exact: true }).fill('Salon de la campagne locale')
    await q.getByText('Note de lecture 1', { exact: true }).click()
    await q.locator('[name=competence1]').selectOption('CARTOGRAPHIE')
    await q.locator('[name=note1]').fill('La marge indique le méridien des Iris.')
    await q.getByRole('button', { name: 'Préparer le support local' }).click()
    await q.getByRole('link', { name: 'Lecture des Iris sous verre' }).click()
    await q.getByText('Invitations du salon', { exact: true }).click()
    await q.getByLabel('Invité du salon').selectOption(f.cartographer.person)
    await q.getByRole('button', { name: 'Adresser l’invitation' }).click()
    await p.goto(tab('annuaire'))
    const professionalNav=p.getByRole('navigation',{name:'Dans cette rubrique du personnage'})
    await expect(professionalNav.getByRole('link',{name:'Annuaire',exact:true})).toHaveAttribute('aria-current','page')
    await professionalNav.getByRole('link', { name: 'Mon bureau', exact: true }).click()
    await expect(p.getByRole('heading',{name:'Mes autres actions et dossiers',exact:true})).toBeVisible()
    await expect(p.getByRole('heading',{name:'Mes responsabilités dans ma Maison',exact:true})).toBeVisible()
    await p.getByRole('link',{name:'Salons et lectures',exact:true}).click()
    await p.getByRole('link', { name: 'Lecture des Iris sous verre' }).click()
    await p.getByRole('link', { name: 'Ouvrir ma fiche à imprimer' }).click()
    await expect(p.getByText('La marge indique le méridien des Iris.')).toBeVisible()
    await expect(p.getByRole('button', { name: 'Imprimer ma fiche' })).toBeVisible()
    expect((await third.request.get(p.url())).status()).toBe(404)
    checked('Salon animé par les joueurs, navigation mobile et lecture imprimable réservée à l’invité')
    for (const [v, title] of [['guildes', 'Affiliations'], ['arts', 'Jardins des Arts'], ['sciences', 'Écoles, comptoirs et laboratoires'], ['chapitres', 'Chapitre des Ordres']]) {
      await r.goto(tab(v))
      await expect(r.locator('main')).toContainText(title, { ignoreCase: true })
      expect(await r.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    }
    checked('Navigation sans débordement sur les écrans de guilde, d’arts, de sciences et de chevalerie')
    // Un nouveau spécialiste et un mandataire existant, sans engager de ressources.
    const engineer=await makeFixtureActor(amber,'Ingénieure du chantier de recette',['INGENIERIE','ATELIER','ANALYSE'])
    await pool().query("UPDATE people SET profession='INGENIEUR_ARTISAN' WHERE id=$1",[engineer.person])
    const engineerContext=await visit(engineer,390),prepare=await engineerContext.newPage(),review=await carto.newPage()
    await review.setViewportSize({width:1440,height:900})
    try{
      await prepare.goto('/personnage?onglet=carriere')
      await prepare.getByRole('link',{name:'Préparer ou examiner les actes d’intendance',exact:true}).click()
      await expect(prepare).toHaveURL(base+houseActsPath)
      await expect(prepare.getByRole('heading',{name:'Actes à signer',exact:true})).toBeVisible()
      await prepare.getByText('Préparer un ouvrage',{exact:true}).click()
      await prepare.locator('form:has(input[name="type"][value="construction"]) select[name="fief"]').selectOption(a0)
      await prepare.locator('form:has(input[name="type"][value="construction"]) select[name="modèle"]').selectOption('entrepôt/entrepôt')
      await prepare.getByLabel('Objet du projet et justification').fill('Mémoire privée de la halle de recette.')
      await prepare.getByRole('button',{name:'Enregistrer le brouillon privé'}).click()
      await expect(prepare.getByText('Construire un entrepôt · Calcédoine · brouillon',{exact:true})).toBeVisible()
      const doc=await one(pool(),'SELECT id FROM house_act_drafts_v64 WHERE author_person=$1',[engineer.person])
      expect(doc?.id).toBeTruthy()
      const selector='#acte-'+doc!.id
      await review.goto(houseActsPath)
      await expect(review.locator(selector)).toHaveCount(0)
      await prepare.locator(selector+' > summary').click()
      await expect(prepare.locator(selector).getByRole('button',{name:'Signer et inscrire l’acte'})).toHaveCount(0)
      await prepare.locator(selector).getByRole('button',{name:'Transmettre à l’intendance'}).click()
      await expect(prepare.getByText('Construire un entrepôt · Calcédoine · transmis',{exact:true})).toBeVisible()
      await review.reload()
      await review.locator(selector+' > summary').click()
      await expect(review.locator(selector)).toContainText('Mémoire privée de la halle de recette.')
      await expect(review.locator(selector).getByRole('button',{name:'Signer et inscrire l’acte'})).toBeVisible()
      await review.locator(selector).getByText('Demander une correction ou refuser',{exact:true}).click()
      await review.locator(selector).getByLabel('Motif de la décision').fill('Le dossier nécessite un plan.')
      await review.locator(selector).getByRole('button',{name:'Demander une correction',exact:true}).click()
      await prepare.reload()
      await prepare.locator(selector+' > summary').click()
      await expect(prepare.locator(selector)).toContainText('Le dossier nécessite un plan.')
      expect(await prepare.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)
      expect(await review.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)
      await prepare.locator(selector).getByRole('button',{name:'Retirer mon dossier'}).click()
      await expect(prepare.getByText('Construire un entrepôt · Calcédoine · retiré',{exact:true})).toBeVisible()
      checked('Actes d’intendance · brouillon privé mobile, transmission, correction et retrait sans dépense')
    }finally{await engineerContext.close();await review.close()}
    // Lettres de créance : un vrai Conseil émet, le représentant seul reçoit
    // les instructions (avec l'autorité). Le registre public ne livre pas le secret.
    const lordContext=await visit(f.lord,1440),lordPage=await lordContext.newPage()
    try{
      const official='Mission officielle des Verrières',instructions='Instructions privées de la mission de recette'
      await lordPage.goto(diplomaticCredentialsPath)
      const form=lordPage.locator('form:has(input[name="operation"][value="délivrer"])')
      await form.locator('select[name="destinataire"]').selectOption(f.cartographer.person)
      await form.locator('select[name="maison"]').selectOption('essai-opale')
      await form.locator('input[name="objet"]').fill(official)
      await form.locator('textarea[name="instructions"]').fill(instructions)
      await form.locator('input[name="confirmer"]').check()
      await form.getByRole('button',{name:'Délivrer la lettre'}).click()
      await expect(lordPage.getByText(official,{exact:true})).toBeVisible()
      await p.goto(diplomaticCredentialsPath)
      await p.getByText('Objectifs et instructions confidentiels',{exact:true}).click()
      await expect(p.getByText(instructions,{exact:true})).toBeVisible()
      await expect(p.getByRole('button',{name:'Révoquer',exact:true})).toHaveCount(0)
      await r.goto(diplomaticCredentialsPath)
      await expect(r.getByText(official,{exact:true})).toBeVisible()
      expect(await r.content()).not.toContain(instructions)
      expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)
      await lordPage.locator('form:has(input[name="operation"][value="révoquer"]) input[name="confirmer"]').check()
      await lordPage.getByRole('button',{name:'Révoquer',exact:true}).click()
      await p.reload()
      await expect(p.getByText(/révoquée · auprès de/)).toBeVisible()
      checked('Diplomatie · lettre publique, instructions privées et révocation, sur mobile et ordinateur')
    }finally{await lordContext.close()}
    // Les mondes du réseau fondateur existent sur la base de recette et les
    // voyages sont ouverts pour ce cycle. Aucune réservation n'est créée ici.
    const navigator=await makeFixtureActor('valdrenn','Navigateur de recette',['NAVIGATION','CARTOGRAPHIE','LOGISTIQUE'])
    await pool().query("UPDATE people SET profession='NAVIGATEUR_PASSEUR' WHERE id=$1",[navigator.person])
    // Enable the test snapshot explicitly if the fixture does not enable travel.
    await pool().query(`INSERT INTO individual_cycle_modules(cycle,module,parameters)
      VALUES(1,'voyages','{"tarifLocal":1,"tarifPorte":1,"minutesLocal":10,"minutesPorte":15}')
      ON CONFLICT(cycle,module) DO NOTHING`)
    const navigatorContext=await visit(navigator,390),navigation=await navigatorContext.newPage()
    try{
      await navigation.goto('/personnage?onglet=carriere')
      await navigation.getByRole('link',{name:'Bureau des Passeurs',exact:true}).click()
      await navigation.locator('select[name="depart"]').selectOption('ilyne')
      await navigation.locator('select[name="destination"]').selectOption('ronce')
      await navigation.getByRole('button',{name:'Comparer les itinéraires'}).click()
      const form=navigation.locator('form:has(input[name="operation"][value="publier"])')
      await form.locator('select[name="diffusion"]').selectOption('invitation')
      await form.locator('select[name="destinataire"]').selectOption(f.artist.person)
      await form.locator('textarea[name="note"]').fill('Rendez-vous privé des Passeurs de recette')
      await form.locator('input[name="confirmer"]').check()
      await form.getByRole('button',{name:'Diffuser l’avis de traversée'}).click()
      await expect(navigation.getByText('Rendez-vous privé des Passeurs de recette',{exact:true})).toBeVisible()
      await q.goto(passageOfficePath)
      await expect(q.getByText('Rendez-vous privé des Passeurs de recette',{exact:true})).toBeVisible()
      await r.goto(passageOfficePath)
      expect(await r.content()).not.toContain('Rendez-vous privé des Passeurs de recette')
      await expect(navigation.getByRole('button',{name:'Homologuer',exact:true})).toHaveCount(0)
      expect(await navigation.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)
      expect(await one(pool(),'SELECT id FROM civil_journeys WHERE person=$1',[f.artist.person])).toBeUndefined()
      await navigation.getByRole('button',{name:'Retirer cet avis'}).click()
      await q.reload()
      expect(await q.content()).not.toContain('Rendez-vous privé des Passeurs de recette')
      checked('Passeurs · proposition de traversée sur invitation, confidentialité, retrait et absence de billet automatique')
    }finally{await navigatorContext.close()}
    await g.goto('/regie/economie')
    await g.getByRole('button', { name: 'Geler le cycle 1' }).click()
    await g.getByRole('link', { name: 'Simuler la clôture du cycle 1' }).click()
    await expect(g.getByText(/Activités professionnelles · 1 commandes?/)).toBeVisible()
    expect(await available(pool(), personalAccount(f.artist.person), 'C')).toBe(3)
    await capture(g, 'bilan-regie', 'Publier le bilan du cycle 1')
    await g.getByRole('button', { name: 'Publier le bilan du cycle 1' }).click()
    await q.goto(tab('commandes'))
    await expect(q.getByText(/2 crédits · réglée/)).toBeVisible()
    expect(await available(pool(), personalAccount(f.artist.person), 'C')).toBe(5)
    checked('Régie sur ordinateur · gel, simulation sans débit et règlement unique à la publication')
    console.log(checks.length + ' parcours et contrôles vérifiés.')
  }
}
finally {
  await browser?.close()
  if (server && server.exitCode === null) {
    const exited = new Promise(r => server!.once('exit', r))
    server.kill('SIGTERM')
    await Promise.race([exited, wait(3000)])
  }
  await closeTestPool(pool())
  await cluster.stop()
}
