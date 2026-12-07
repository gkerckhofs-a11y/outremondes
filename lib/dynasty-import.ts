import { createHash } from 'node:crypto'
import { one, rows, requireThat, type Db } from './db'

export const epoch = 612
export const version = '612/1.0'
const codes: Record<string, string> = {
  aelys: 'AE',
  varkhan: 'VA',
  sereim: 'SE',
  valdrenn: 'VL',
  kryos: 'KR',
  ordan: 'OR',
}
const houses = Object.keys(codes)
export const ducalRefs = new Set(['AE2', 'VA1', 'SE1', 'VL1', 'KR1', 'OR1'])
const reserved = new Set(['AE1', 'VA2', 'SE2', 'KR2'])
export const foldName = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
const uuid = (s: unknown) =>
  typeof s === 'string' &&
  /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s)
const valid = (condition: unknown, message: string) =>
  requireThat(condition, 'dynastie', message)
const word = (s: unknown) => typeof s === 'string' && s.trim().length > 0
type Person = {
  id: string
  ref: string
  maison: string
  nom: string
  sexe_rp: string
  naissance: number
  deces: number | null
  vie: string
  age_dans_annee: number
  generation: number
  role_public_propose: string
  presentation: string
  provenance_nom_role: string
  provenance_dates_liens: string
  publication: string
  auto_attribution_droits: boolean
}
type Edge = {
  id: string
  a: string
  b: string
  ref_a: string
  ref_b: string
  kind: string
  annee: number | null
  source: string
  etat: string
  visibilite_cible: string
}
type Court = {
  a: string
  b: string
  type: string
  libelle: string
  source: string
  effet_mecanique: boolean
}
type Role = {
  id: string
  ref: string
  nom: string
  maison: string
  casting: string
  temperament: string
  objectif_de_jeu: string
  metier_ou_fonction_indicative: string
  rumeur_proposee: { texte: string; veracite: null; publication: string }
}
export type PublicDossier = {
  version: string
  annee_rp: number
  personnes: Person[]
  liens_familiaux: Edge[]
  relations_de_cour: Court[]
}
export type PrivateDossier = {
  version: string
  annee_rp: number
  roles: Role[]
  canon_confidentiel: { ref: string; note: string }[]
}

export function inspectDossiers(pub: PublicDossier, priv: PrivateDossier) {
  valid(
    pub.version === '1.0' &&
      priv.version === pub.version &&
      pub.annee_rp === epoch &&
      priv.annee_rp === epoch,
    'Version ou année inattendue.',
  )
  const people = pub.personnes,
    edges = pub.liens_familiaux,
    roles = priv.roles
  const byId = new Map(people.map((p) => [p.id, p])),
    byRef = new Map(people.map((p) => [p.ref, p]))
  valid(
    people.length === 43 && byId.size === 43 && byRef.size === 43,
    'Identifiants ou effectifs incohérents.',
  )
  for (const p of people) {
    valid(
      uuid(p.id) &&
        /^[A-Z]{2}\d$/.test(p.ref) &&
        codes[p.maison] === p.ref.slice(0, 2) &&
        word(p.nom) &&
        word(p.presentation) &&
        word(p.role_public_propose) &&
        word(p.provenance_nom_role) &&
        word(p.provenance_dates_liens),
      'Identité ou notice incomplète.',
    )
    valid(
      p.publication === 'brouillon' &&
        p.auto_attribution_droits === false &&
        ['H', 'F'].includes(p.sexe_rp) &&
        [0, 1, 2].includes(p.generation),
      'Statut de proposition incorrect.',
    )
    valid(
      Number.isInteger(p.naissance) &&
        p.naissance <= epoch &&
        (p.vie === 'vivant'
          ? p.deces === null
          : p.vie === 'décédé' &&
            Number.isInteger(p.deces) &&
            p.deces! >= p.naissance &&
            p.deces! <= epoch) &&
        p.age_dans_annee === (p.deces ?? epoch) - p.naissance,
      'Chronologie incohérente pour ' + p.ref + '.',
    )
  }
  for (const h of houses) {
    const live = people.filter((p) => p.maison === h && p.vie === 'vivant')
    valid(
      live.length === 6 &&
        live.filter((p) => p.sexe_rp === 'F').length === 3 &&
        live.filter((p) => p.generation === 1).length === 3 &&
        live.filter((p) => p.generation === 2).length === 3,
      'Répartition incohérente dans une Maison.',
    )
  }
  valid(
    byRef.get('AE1')?.id === 'a07824d1-8de5-5445-b96d-69c4b8f04618' &&
      byRef.get('AE1')?.vie === 'vivant',
    'La fiche canonique du souverain doit être conservée.',
  )
  valid(
    edges.length === 53 &&
      new Set(edges.map((e) => e.id)).size === 53 &&
      edges.filter((e) => e.kind === 'union').length === 5,
    'Effectif des liens incorrect.',
  )
  const keys = new Set<string>()
  for (const e of edges) {
    const a = byId.get(e.a),
      b = byId.get(e.b)
    valid(
      uuid(e.id) &&
        a &&
        b &&
        a.ref === e.ref_a &&
        b.ref === e.ref_b &&
        a !== b &&
        word(e.source) &&
        e.etat === 'a_valider' &&
        e.visibilite_cible === 'public',
      'Lien invalide.',
    )
    const key =
      e.kind +
      ':' +
      (e.kind === 'union' ? [e.a, e.b].sort() : [e.a, e.b]).join('/')
    valid(!keys.has(key), 'Lien en double.')
    keys.add(key)
    valid(
      e.kind === 'filiation'
        ? a!.naissance < b!.naissance
        : e.kind === 'union' &&
            (e.annee === null ||
              (Number.isInteger(e.annee) &&
                e.annee >= Math.max(a!.naissance, b!.naissance) &&
                e.annee <= Math.min(a!.deces ?? epoch, b!.deces ?? epoch))),
      'Lien incompatible avec les dates.',
    )
  }
  const court = pub.relations_de_cour[0]
  valid(
    pub.relations_de_cour.length === 1 &&
      court?.type === 'concubinage_imperial' &&
      court.effet_mecanique === false &&
      court.a === byRef.get('AE1')!.id &&
      court.b === byRef.get('VA2')?.id &&
      !keys.has('union:' + [court.a, court.b].sort().join('/')),
    'Relation de cour incompatible.',
  )
  const childrenOf = (id: string) =>
    edges.filter((e) => e.kind === 'filiation' && e.a === id).map((e) => e.b)
  valid(
    !childrenOf(court.a).some((id) => childrenOf(court.b).includes(id)),
    'Filiation commune non prévue dans le dossier.',
  )
  valid(
    roles.length === 36 &&
      new Set(roles.map((r) => r.id)).size === 36 &&
      priv.canon_confidentiel.length === 4 &&
      new Set(priv.canon_confidentiel.map((n) => n.ref)).size === 4,
    'Effectif privé incorrect.',
  )
  for (const r of roles) {
    const p = byId.get(r.id)
    valid(
      p &&
        p.vie === 'vivant' &&
        p.ref === r.ref &&
        p.nom === r.nom &&
        p.maison === r.maison &&
        r.casting === (reserved.has(r.ref) ? 'regie_reservee' : 'ouvert') &&
        word(r.temperament) &&
        word(r.objectif_de_jeu) &&
        word(r.rumeur_proposee?.texte) &&
        r.rumeur_proposee.veracite === null &&
        r.rumeur_proposee.publication === 'validation_editoriale_requise',
      'Dossier de casting incohérent.',
    )
  }
  valid(
    priv.canon_confidentiel.every((n) => reserved.has(n.ref) && word(n.note)),
    'Note de régie non rattachée.',
  )
  return {
    personnes: people.length,
    vivants: roles.length,
    archives: people.length - roles.length,
    filiations: 48,
    unions: 5,
    cour: 1,
    réservés: 4,
    proposés: 32,
  }
}

export async function inventory(db: Db) {
  return rows(
    db,
    `SELECT p.id,p.house,p.sheet->>'nom' name,p.account,p.published,p.historical,p.state,
    EXISTS(SELECT FROM titles t WHERE t.person=p.id AND t.ended_at IS NULL) incumbent FROM people p`,
  )
}
type Inventory = Awaited<ReturnType<typeof inventory>>
export function reconcile(
  p: Pick<Person, 'id' | 'ref' | 'nom' | 'maison'>,
  existing: Inventory,
  mapped?: string | null,
) {
  const atId = existing.find((x) => x.id === p.id)
  const names = existing.filter(
    (x) => x.name && foldName(x.name) === foldName(p.nom),
  )
  const holder = ducalRefs.has(p.ref)
    ? existing.find((x) => x.house === p.maison && x.incumbent)
    : null
  const chosen = mapped ? existing.find((x) => x.id === mapped) : atId
  const reasons: string[] = []
  if (atId && mapped && mapped !== atId.id)
    reasons.push('Identifiant canonique à conserver')
  if (mapped && !chosen) reasons.push('Fiche rapprochée introuvable')
  if (
    atId &&
    (atId.house !== p.maison ||
      foldName(atId.name || '') !== foldName(p.nom)) &&
    (!mapped || mapped !== atId.id)
  )
    reasons.push('Collision d’identifiant')
  if (names.some((x) => x.id !== chosen?.id))
    reasons.push('Homonyme à examiner')
  if (holder && holder.id !== chosen?.id)
    reasons.push('Titulaire ducal à rapprocher')
  if (
    chosen &&
    (chosen.house !== p.maison ||
      (!chosen.published && !(mapped && chosen.account)) ||
      !['actif', 'historique', 'distribution'].includes(chosen.state))
  )
    reasons.push('Fiche existante indisponible pour publication')
  if (chosen?.account && !mapped)
    reasons.push('Accord du joueur et rapprochement explicite requis')
  return {
    target: chosen?.id ?? p.id,
    existing: !!chosen,
    account: chosen?.account ?? null,
    reasons,
    options: [
      ...new Set([
        ...names.map((x) => x.id),
        ...(holder ? [holder.id] : []),
        ...(atId ? [atId.id] : []),
      ]),
    ],
  }
}

export async function stageDossiers(
  db: Db,
  pub: PublicDossier,
  priv: PrivateDossier,
  write = false,
  replacing?: string,
) {
  const counts = inspectDossiers(pub, priv),
    existing = await inventory(db)
  const digest = createHash('sha256')
    .update(JSON.stringify([pub, priv]))
    .digest('hex')
  const tables = await one(
    db,
    "SELECT to_regclass('dynasty_batches') IS NOT NULL AS ready",
  )
  const reviewed = tables?.ready
    ? await rows(
        db,
        `SELECT r.candidate,r.mapped,r.consent FROM dynasty_roles r JOIN dynasty_batches b ON r.version=b.version WHERE b.version=$1 AND b.digest=$2`,
        [version, digest],
      )
    : []
  const byCandidate = new Map(reviewed.map((r) => [r.candidate, r]))
  const mapping = pub.personnes.map((p) => {
    const prior = byCandidate.get(p.id)
    const m = reconcile(p, existing, prior?.mapped)
    if (m.account && m.account !== prior?.consent)
      m.reasons.push('Consentement du titulaire en attente')
    return {
      ref: p.ref,
      candidate: p.id,
      target: m.target,
      existant: m.existing,
      conflits: m.reasons,
    }
  })
  const currentLinks = await rows(db, 'SELECT id,a,b,kind,state FROM family')
  const targets = new Map(mapping.map((p) => [p.candidate, p.target]))
  const links = pub.liens_familiaux.map((e) => {
    const a = targets.get(e.a),
      b = targets.get(e.b)
    const same = (x: (typeof currentLinks)[number]) =>
      x.kind === e.kind &&
      ((x.a === a && x.b === b) ||
        (e.kind === 'union' && x.a === b && x.b === a))
    const found = currentLinks.filter((x) => x.id === e.id || same(x))
    return {
      id: e.id,
      etat: !found.length
        ? 'nouveau'
        : found.length === 1 && same(found[0]) && found[0].state === 'reconnu'
          ? 'à vérifier pour réemploi'
          : 'conflit',
    }
  })
  if (write) {
    let prior = await one(
      db,
      'SELECT digest,approved_at FROM dynasty_batches WHERE version=$1 FOR UPDATE',
      [version],
    )
    if (replacing && prior?.digest !== digest) {
      valid(
        prior && !prior.approved_at && prior.digest === replacing,
        'Ce brouillon a changé ou a déjà été approuvé.',
      )
      await db.query(
        'DELETE FROM dynasty_briefings WHERE candidate IN (SELECT candidate FROM dynasty_roles WHERE version=$1)',
        [version],
      )
      await db.query('DELETE FROM dynasty_roles WHERE version=$1', [version])
      await db.query('DELETE FROM dynasty_batches WHERE version=$1', [version])
      prior = undefined
    }
    valid(
      !prior || prior.digest === digest,
      'Un autre contenu utilise cette version. Révision éditoriale nécessaire.',
    )
    if (!prior) {
      await db.query(
        'INSERT INTO dynasty_batches(version,digest,family_proposals,court_proposals) VALUES($1,$2,$3,$4)',
        [
          version,
          digest,
          JSON.stringify(pub.liens_familiaux),
          JSON.stringify(pub.relations_de_cour),
        ],
      )
      for (const p of pub.personnes) {
        const {
          id,
          ref,
          maison,
          nom,
          sexe_rp,
          naissance,
          deces,
          vie,
          generation,
          role_public_propose,
          presentation,
          provenance_nom_role,
          provenance_dates_liens,
        } = p
        const draft = {
          nom,
          sexe_rp,
          naissance,
          deces,
          vie,
          generation,
          role_public_propose,
          presentation,
          provenance_nom_role,
          provenance_dates_liens,
        }
        await db.query(
          'INSERT INTO dynasty_roles(candidate,ref,version,house,draft,status) VALUES($1,$2,$3,$4,$5,$6)',
          [
            id,
            ref,
            version,
            maison,
            draft,
            vie === 'décédé'
              ? 'archive'
              : reserved.has(ref)
                ? 'réservé'
                : 'ouvert',
          ],
        )
      }
      for (const r of priv.roles) {
        await db.query(
          'INSERT INTO dynasty_briefings VALUES($1,$2,$3,$4,$5,$6)',
          [
            r.id,
            r.temperament,
            r.objectif_de_jeu,
            r.metier_ou_fonction_indicative ?? '',
            r.rumeur_proposee,
            priv.canon_confidentiel.find((n) => n.ref === r.ref)?.note ?? null,
          ],
        )
      }
    }
  }
  return { version, counts, mapping, links, empreinte: digest }
}
