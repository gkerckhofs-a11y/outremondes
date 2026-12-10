import { reserveCup,settleCup } from './chapter-cups'
import { field, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { available, economyTest, openForOrders, post } from './economy-ledger'
import { commandRight } from './war-command'
import { chapters, knightAt, amount, current, escrow, hasMandate, mayContact, payerFor, profile, stillPayer, uuid, type Professional } from './professional'
async function invest(db: Db, a: Actor, person: string, chapter: string, act: string, source: string, visibility: string) {
  const existing = await one(db, 'SELECT * FROM pro_knights WHERE person=$1', [person])
  if (existing) {
    requireThat(existing.act === act && existing.chapter === chapter, 'investiture', 'Un autre acte chevaleresque existe.')
    return
  }
  const prior = await one(db, "SELECT a.person,r.status FROM nobility_acts a LEFT JOIN nobility_recognitions r ON r.source=a.id AND r.person=a.person AND r.kind='MERIT' WHERE a.act_type='KNIGHTHOOD' AND a.id=$1", [act])
  if (prior)
    requireThat(prior.person === person && prior.status === 'ACTIVE', 'investiture', 'La reconnaissance chevaleresque antérieure doit être active et désigner ce titulaire.')
  else {
    requireThat(!await one(db, "SELECT 1 FROM nobility_acts a JOIN nobility_recognitions r ON r.source=a.id AND r.kind='MERIT' AND r.status='ACTIVE' WHERE a.person=$1 AND a.act_type='KNIGHTHOOD'", [person]), 'investiture', 'Sélectionnez l’acte de chevalerie déjà reconnu pour ce titulaire.')
    await db.query("INSERT INTO nobility_acts(id,act_type,person,signer,attest) VALUES($1,'KNIGHTHOOD',$2,$3,$4)", [act, person, a.id, source])
    await db.query("INSERT INTO nobility_recognitions(person,kind,source,visibility) VALUES($1,'MERIT',$2,$3)", [person, act, visibility])
  }
  await db.query('INSERT INTO pro_knights VALUES($1,$2,$3)', [person, chapter, act])
}
export async function chapterStaff(db: Db, a: Actor, f: Fields) {
  await permit(db, a, 'régie')
  requireThat(await economyTest(db), 'campagne', 'Campagne d’essai requise.')
  if (f.operation === 'constater-honneur') {
    const n = await openForOrders(db, Number(f.cycle)), person = uuid(f.personne)
    requireThat(await profile(db, person), 'personnage', 'Personnage indisponible.')
    await db.query(`INSERT INTO pro_honors VALUES($1,$2,$3,$4,$5) ON CONFLICT(cycle,person) DO UPDATE SET seals=excluded.seals,source=excluded.source,registrar=excluded.registrar`, [n, person, amount(f.sceaux), field(f, 'acte', 350), a.id])
    return
  }
  const id = uuid(f.id), source = field(f, 'acte', 500)
  if (f.operation === 'adoubement') {
    const v = await one(db, 'SELECT * FROM pro_novices WHERE id=$1', [id])
    requireThat(v && ['examen', 'adoubé'].includes(v.state), 'adoubement', 'Un dossier d’adoubement examiné est nécessaire.')
    if (v.state === 'adoubé')
      return
    const judges = await rows(db, 'SELECT knight FROM pro_knight_reviews WHERE novice=$1 ORDER BY knight', [id])
    let mentor = false, independent = false
    for (const j of judges)
      if (await knightAt(db, j.knight, v.chapter)) {
        if (j.knight === v.mentor)
          mentor = await hasMandate(db, j.knight, 'maître-chevalier', v.chapter)
        else if (j.knight !== v.person)
          independent = true
      }
    requireThat(mentor && independent && v.recorded_seals >= 3 && await profile(db, v.person), 'adoubement', 'Les deux avis habilités et le constat d’honneur à la demande sont nécessaires.')
    await invest(db, a, v.person, v.chapter, id, source, v.visibility)
    await db.query("UPDATE pro_novices SET state='adoubé',revision=revision+1 WHERE id=$1", [id])
    return
  }
  const chapter = f.chapitre
  requireThat(Object.hasOwn(chapters, chapter), 'chapitre', 'Choisissez un des quatre Ordres reconnus.')
  if (f.operation === 'investiture-attestée') {
    const person = uuid(f.personne)
    requireThat(await profile(db, person), 'investiture', 'Titulaire indisponible.')
    await invest(db, a, person, chapter, f.precedent ? uuid(f.precedent) : id, source, 'PRIVATE')
  }
  else {
    requireThat(f.operation === 'inscrire-relique' && ['lame', 'armure'].includes(f.type), 'relique', 'Type de relique inconnu.')
    const name = field(f, 'nom', 160), prev = await one(db, 'SELECT * FROM pro_relics WHERE id=$1', [id])
    if (prev) {
      requireThat(prev.name === name && prev.chapter === chapter && prev.kind === f.type && prev.origin === source, 'relique', 'Autre provenance déjà enregistrée.')
      return
    }
    await db.query('INSERT INTO pro_relics VALUES($1,$2,$3,$4,$5)', [id, chapter, f.type, name, source])
  }
}
export async function novitiate(db: Db, p: Professional, f: Fields) {
  const n = await openForOrders(db, Number(f.cycle)), id = uuid(f.id), v = await one(db, 'SELECT * FROM pro_novices WHERE id=$1', [id])
  if (f.operation === 'demander-noviciat') {
    const chapter = f.chapitre, mentor = uuid(f.maitre)
    requireThat(Object.hasOwn(chapters, chapter) && p.id !== mentor && await mayContact(db, p.id, mentor) && await knightAt(db, mentor, chapter)
      && await hasMandate(db, mentor, 'maître-chevalier', chapter) && !await one(db, "SELECT 1 FROM nobility_acts a JOIN nobility_recognitions r ON r.source=a.id AND r.kind='MERIT' AND r.status='ACTIVE' WHERE a.person=$1 AND a.act_type='KNIGHTHOOD'", [p.id]), 'noviciat', 'Un maître habilité de cet Ordre et un candidat distinct sont nécessaires.')
    if (v) {
      requireThat(v.person === p.id && v.mentor === mentor && v.chapter === chapter, 'référence', 'Référence déjà utilisée.')
      return
    }
    requireThat(!await one(db, "SELECT 1 FROM pro_novices WHERE person=$1 AND state<>'retiré'", [p.id]), 'noviciat', 'Un dossier de formation d’écuyer existe déjà.')
    await db.query('INSERT INTO pro_novices(id,person,mentor,chapter,since) VALUES($1,$2,$3,$4,$5)', [id, p.id, mentor, chapter, n])
    return
  }
  requireThat(v, 'noviciat', 'Dossier indisponible.')
  if (f.operation === 'avis-adoubement') {
    requireThat(v.state === 'examen' && v.person !== p.id && await knightAt(db, p.id, v.chapter) && f.independant === 'oui'
      && (p.id !== v.mentor || await hasMandate(db, p.id, 'maître-chevalier', v.chapter)) &&
      !await one(db, 'SELECT 1 FROM pro_evidence WHERE id=ANY($1::text[]) AND party=$2', [v.proofs, p.id]), 'avis', 'Un chevalier habilité et indépendant doit examiner ce dossier.')
    const why = field(f, 'avis', 750)
    await db.query('INSERT INTO pro_knight_reviews VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [id, p.id, why])
    return
  }
  requireThat([v.person, v.mentor].includes(p.id), 'noviciat', 'Ce dossier est privé.')
  current(v, f)
  if (f.operation === 'accepter-noviciat') {
    requireThat(p.id === v.mentor && v.state === 'demandé' && await knightAt(db, p.id, v.chapter) && await hasMandate(db, p.id, 'maître-chevalier', v.chapter), 'noviciat', 'Le maître doit accepter la demande de l’écuyer.')
    await db.query("UPDATE pro_novices SET state='noviciat',since=$2,revision=revision+1 WHERE id=$1", [id, n])
  }
  else if (f.operation === 'retirer-noviciat') {
    requireThat(['demandé', 'noviciat', 'examen'].includes(v.state), 'noviciat', 'Dossier clos.')
    await db.query("UPDATE pro_novices SET state='retiré',revision=revision+1 WHERE id=$1", [id])
  }
  else {
    const proofs = [f.piece1, f.piece2, f.piece3], seals = (await one(db, 'SELECT seals FROM pro_honors WHERE cycle=$1 AND person=$2', [n, p.id]))?.seals
    requireThat(p.id === v.person && v.state === 'noviciat' && n - v.since >= 2 && new Set(proofs).size === 3 &&
      seals >= 3, 'adoubement', 'Deux cycles révolus, trois services distincts et trois sceaux constatés sont nécessaires.')
    for (const proof of proofs)
      requireThat(await one(db, "SELECT 1 FROM pro_evidence WHERE id=$1 AND person=$2 AND state='reconnue' AND cycle BETWEEN $3 AND $4", [proof, p.id, v.since, n]), 'service', 'Chaque épreuve doit correspondre à un service reconnu pendant la formation d’écuyer.')
    await db.query("UPDATE pro_novices SET state='examen',requested=$2,proofs=$3,visibility=$4,recorded_seals=$5,revision=revision+1 WHERE id=$1", [id, n, proofs, f.publication === 'oui' ? 'PUBLIC' : 'PRIVATE', seals])
  }
}
export async function custody(db: Db, p: Professional, f: Fields) {
  const id = uuid(f.id), prev = await one(db, 'SELECT c.*,i.chapter FROM pro_custody c JOIN pro_relics i ON i.id=c.item WHERE c.id=$1', [id])
  if (f.operation === 'confier-relique') {
    const item = await one(db, 'SELECT * FROM pro_relics WHERE id=$1', [uuid(f.relique)]), person = uuid(f.chevalier), source = field(f, 'acte', 350)
    requireThat(item && await hasMandate(db, p.id, 'garde-chapitre', item.chapter) && await knightAt(db, person, item.chapter), 'garde', 'Un chapitre habilité et un chevalier investi dans cet Ordre sont nécessaires.')
    if (prev) {
      requireThat(prev.item === item.id && prev.knight === person && prev.grantor === p.id && prev.source === source, 'garde', 'Autre acte de garde.')
      return
    }
    requireThat(!await one(db, "SELECT 1 FROM pro_custody WHERE item=$1 AND state IN ('proposée','active')", [item.id]), 'garde', 'Cette relique est déjà confiée ou promise.')
    await db.query('INSERT INTO pro_custody(id,item,knight,grantor,source) VALUES($1,$2,$3,$4,$5)', [id, item.id, person, p.id, source])
    return
  }
  requireThat(prev && prev.knight === p.id, 'garde', 'Cet acte de garde est privé.')
  if (f.operation === 'accepter-relique') {
    requireThat(prev.state === 'proposée' && await knightAt(db, p.id, prev.chapter) && await hasMandate(db, prev.grantor, 'garde-chapitre', prev.chapter), 'garde', 'Cette proposition de garde est indisponible.')
    await db.query("UPDATE pro_custody SET state='active',received_at=now() WHERE id=$1", [id])
  }
  else {
    requireThat(['active', 'proposée'].includes(prev.state), 'garde', 'Cette garde est close.')
    await db.query("UPDATE pro_custody SET state=$2,ended_at=now() WHERE id=$1", [id, prev.state === 'active' ? 'restituée' : 'refusée'])
  }
}
async function equipped(db: Db, v: Record<string, any>) {
  const found = await rows(db, `SELECT r.kind,r.id FROM pro_custody c JOIN pro_relics r ON r.id=c.item AND r.chapter=$2
    WHERE c.knight=$1 AND c.state='active' AND ((r.id=$3 AND r.kind='lame') OR (r.id=$4 AND r.kind='armure'))`, [v.knight, v.chapter, v.blade, v.armor])
  return found.length === 2 && await knightAt(db, v.knight, v.chapter)
}
export async function communion(db: Db, a: Actor, p: Professional, f: Fields) {
  const id = uuid(f.id), n = await openForOrders(db, Number(f.cycle)), v = await one(db, 'SELECT * FROM pro_communions WHERE id=$1 AND cycle=$2', [id, n])
  if (f.operation === 'demander-communion') {
    const r = { knight: p.id, chapter: f.chapitre, blade: uuid(f.lame), armor: uuid(f.armure) }, patron = uuid(f.mecene), depot = field(f, 'depot', 130)
    requireThat(await equipped(db, r) && await profile(db, patron) && await mayContact(db, p.id, patron) && await one(db, 'SELECT 1 FROM fiefs WHERE id=$1 AND controller IS NOT NULL', [depot]), 'communion', 'La dignité, les deux gardes, le dépôt et le mécène doivent être reconnus.')
    if (v) {
      const cup=await one(db,'SELECT item FROM chapter_cups WHERE communion=$1',[id])
      requireThat((cup?.item??'')===(f.calice||''),'référence','Ce rite a déjà été demandé avec un autre calice.')
      requireThat(v.knight === p.id && v.chapter === r.chapter && v.blade === r.blade && v.armor === r.armor && v.patron === patron && v.depot === depot, 'référence', 'Autre demande de communion.')
      return
    }
    requireThat(!await one(db, 'SELECT 1 FROM pro_communions WHERE cycle=$1 AND knight=$2', [n, p.id]), 'communion', 'Le chevalier a déjà une demande pour ce cycle.')
    await db.query('INSERT INTO pro_communions(id,cycle,knight,chapter,blade,armor,patron,depot) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [id, n, p.id, r.chapter, r.blade, r.armor, patron, depot])
    if(f.calice)await reserveCup(db,id,uuid(f.calice),p.id,n)
    return
  }
  requireThat(v && await equipped(db, v), 'communion', 'La demande et les gardes doivent être en vigueur.')
  current(v, f)
  if (f.operation === 'autoriser-communion') {
    requireThat(v.state === 'demandée' && await hasMandate(db, p.id, 'garde-chapitre', v.chapter), 'chapitre', 'Le chapitre doit autoriser cette demande.')
    await db.query("UPDATE pro_communions SET state='autorisée',guardian=$2,revision=revision+1 WHERE id=$1", [id, p.id])
  }
  else {
    requireThat(v.state === 'autorisée' && v.patron === p.id && await hasMandate(db, v.guardian, 'garde-chapitre', v.chapter) && await one(db, 'SELECT 1 FROM fiefs WHERE id=$1 AND holder=$2 AND controller=$2', [v.depot, p.house]), 'communion', 'Le mécène doit autoriser le prélèvement à son dépôt.')
    const chapterPurse = f.compte === 'chapitre'
    if (chapterPurse)
      requireThat(await hasMandate(db, p.id, 'garde-chapitre', v.chapter), 'mandat', 'Le dépositaire du chapitre autorise la Nacre du chapitre.')
    const payer = chapterPurse ? 'chapitre:' + v.chapter : await payerFor(db, p, a, f.compte)
    await escrow(db, n, id, 'communion', 'réserver', payer, 'puits:communion', [{ asset: 'N', units: 1, fief: v.depot }])
    await db.query("UPDATE pro_communions SET state='financée',payer=$2,revision=revision+1 WHERE id=$1", [id, payer])
  }
}
export async function champion(db: Db, p: Professional, f: Fields) {
  const n = await openForOrders(db, Number(f.cycle)), army = field(f, 'groupe', 200), person = uuid(f.chevalier)
  const c = await one(db, 'SELECT * FROM pro_champions WHERE cycle=$1 AND army=$2', [n, army])
  if (f.operation === 'consentir-champion') {
    requireThat(c?.knight === p.id && person === p.id, 'champion', 'Le chevalier doit consentir personnellement.')
    if (f.choix === 'retirer') {
      await db.query('DELETE FROM pro_champions WHERE cycle=$1 AND army=$2', [n, army])
      return
    }
    requireThat(f.choix === 'accepter', 'champion', 'Décision inconnue.')
    await db.query('UPDATE pro_champions SET consent=true WHERE cycle=$1 AND army=$2', [n, army])
    return
  }
  requireThat(await commandRight(db, p.account, army, n), 'mandat', 'Le commandement du groupe est requis.')
  if (f.choix === 'retirer') {
    await db.query('DELETE FROM pro_champions WHERE cycle=$1 AND army=$2', [n, army])
    return
  }
  const candidate = await one(db, `SELECT k.chapter FROM pro_knights k JOIN pro_players pp ON pp.id=k.person WHERE k.person=$1 AND pp.house=$2`, [person, p.house])
  requireThat(candidate && candidate.chapter !== 'seuil' && await knightAt(db, person, candidate.chapter) && await one(db, 'SELECT 1 FROM pro_communions WHERE knight=$1 AND cycle=$2', [person, n]), 'champion', 'Un chevalier disponible de la Maison, engagé dans la communion du cycle, est requis.')
  if (c) {
    requireThat(c.knight === person && c.issuer === p.account, 'champion', 'Le groupe a déjà une désignation.')
    return
  }
  const cap = Number((await one(db, 'SELECT count(*) n FROM pro_players WHERE house=$1', [p.house]))!.n)
  const used = Number((await one(db, 'SELECT count(*) n FROM pro_champions c JOIN war_groups g ON g.id=c.army WHERE c.cycle=$1 AND g.house=$2', [n, p.house]))!.n)
  requireThat(used < Math.floor(cap / 6) && !await one(db, 'SELECT 1 FROM pro_champions WHERE cycle=$1 AND knight=$2', [n, person]), 'champion', 'Un champion par six membres actifs et un seul groupe par chevalier.')
  await db.query('INSERT INTO pro_champions(cycle,army,knight,issuer) VALUES($1,$2,$3,$4)', [n, army, person, p.account])
}
export async function sealChapters(db: Db, n: number) {
  const counts = new Map<string, number>()
  for (const v of await rows(db, "SELECT * FROM pro_communions WHERE cycle=$1 AND state<>'active' ORDER BY knight", [n])) {
    const ok = v.state === 'financée' && await equipped(db, v) && await hasMandate(db, v.guardian, 'garde-chapitre', v.chapter) && await stillPayer(db, v.patron, v.payer)
    const c = ok && v.chapter !== 'seuil' ? await one(db, `SELECT a.*,g.house FROM pro_champions a JOIN war_groups g ON g.id=a.army JOIN pro_players p ON p.id=a.knight AND p.house=g.house
      WHERE a.cycle=$1 AND a.knight=$2 AND a.consent`, [n, v.knight]) : undefined
    let army = null
    if (c && await commandRight(db, c.issuer, c.army, n)) {
      const total = Number((await one(db, 'SELECT count(*) n FROM pro_players WHERE house=$1', [c.house]))!.n), used = counts.get(c.house) || 0
      if (used < Math.floor(total / 6)) {
        army = c.army
        counts.set(c.house, used + 1)
      }
    }
    await db.query('INSERT INTO pro_chapter_seals VALUES($1,$2,$3)', [v.id, Boolean(ok), army])
  }
}
export async function resolveCommunions(db: Db, n: number) {
  const groups = new Set<string>(), receipts: {
    id: string
    active: boolean
    champion: string | null
  }[] = []
  for (const r of await rows(db, `SELECT v.*,s.accepted,s.army FROM pro_communions v JOIN pro_chapter_seals s ON s.communion=v.id WHERE v.cycle=$1 ORDER BY v.id`, [n])) {
    if (r.state === 'financée')
      await escrow(db, n, r.id, 'communion', r.accepted ? 'régler' : 'rendre', r.payer, 'puits:communion', [{ asset: 'N', units: 1, fief: r.depot }])
    await settleCup(db,r.id,r.knight,r.accepted)
    await db.query('UPDATE pro_communions SET state=$2,revision=revision+1 WHERE id=$1', [r.id, r.accepted ? 'active' : 'écartée'])
    if (r.accepted && r.army)
      groups.add(r.army)
    receipts.push({ id: r.id, active: r.accepted, champion: r.army })
  }
  return { groups, receipts }
}
export async function giftChapter(db: Db, a: Actor, p: Professional, f: Fields) {
  const n = await openForOrders(db, Number(f.cycle)), id = uuid(f.id), chapter = f.chapitre, depot = field(f, 'depot', 130)
  const amountN = amount(f.nacre), payer = await payerFor(db, p, a, f.compte)
  requireThat(Object.hasOwn(chapters, chapter) && amountN > 0 && await one(db, 'SELECT 1 FROM fiefs WHERE id=$1 AND holder=$2 AND controller=$2', [depot, p.house]), 'don', 'Il faut un chapitre reconnu, un dépôt légitime et un don positif.')
  const op = 'profession/don-chapitre/' + id, detail = { chapitre: chapter, dépôt: depot, unités: amountN, payeur: payer }
  if (await one(db, 'SELECT 1 FROM eco_operations WHERE id=$1 AND cycle=$2 AND actor=$3 AND detail=$4::jsonb', [op, n, a.id, detail]))
    return
  requireThat(await available(db, payer, 'N', depot) >= amountN, 'provision', 'La provision de Nacre est insuffisante.')
  await post(db, { id: op, cycle: n, kind: 'don de chapitre', actor: a.id, label: 'Don au chapitre', detail }, [{ asset: 'N', units: amountN, fief: depot, from: payer, to: 'chapitre:' + chapter }])
}
