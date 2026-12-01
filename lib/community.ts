import {
  allowed,
  audit,
  field,
  notify,
  one,
  permit,
  requireThat,
  rows,
  type Actor,
  type Db,
  type Fields,
} from './db'
import { getPerson } from './characters'

export const editorial: Record<string, string> = {
  'Article historique': 'archives',
  'Article scientifique': 'sciences',
  'Article artistique': 'arts',
  Complainte: 'arts',
  Gazette: 'rédaction',
  Rencontre: 'rédaction',
  Information: 'rédaction',
}
export async function familyAction(db: Db, a: Actor, f: Fields) {
  const me = await getPerson(db, a.id)
  if (f.choix === 'historique') {
    await permit(db, a, 'régie')
    requireThat(
      await one(db, "SELECT 1 FROM houses WHERE id=$1 AND state IN ('historique','reconnu')", [
        f.maison,
      ]),
      'maison',
      'Maison inconnue.',
    )
    const p = await one(
      db,
      `INSERT INTO people(historical,house,state,sheet,published) VALUES(true,$1,'historique',$2,true) RETURNING id`,
      [f.maison, { nom: field(f, 'nom', 80), présentation: field(f, 'présentation', 1400) }],
    )
    await audit(db, a.id, 'lignage.personne_historique', p!.id)
    return
  }
  if (f.choix === 'proposer') {
    requireThat(me?.house, 'personnage', 'Préparez votre personnage au préalable.')
    const other = await one(
      db,
      `SELECT id,house,historical FROM people WHERE id=$1 AND ((published AND state IN ('actif','historique') AND EXISTS(SELECT 1 FROM houses h WHERE h.id=people.house AND h.listed)) OR house=$2)`,
      [f.personne, me.house],
    )
    requireThat(
      other &&
        other.id !== me.id &&
        ['filiation', 'adoption', 'union', 'fraternité jurée'].includes(f.lien),
      'lien',
      'Choisissez une personne et un lien distincts.',
    )
    let first = me.id,
      second = other.id
    if (
      (['filiation', 'adoption'].includes(f.lien) && f.sens === 'enfant') ||
      (['union', 'fraternité jurée'].includes(f.lien) && first > second)
    ) {
      first = other.id
      second = me.id
    }
    await db.query(
      `INSERT INTO family(a,b,kind,proposed_by,consent_a,consent_b) VALUES($1,$2,$3,$4,$5,$6)`,
      [first, second, f.lien, a.id, first === me.id, second === me.id],
    )
    return
  }
  const l = await one(
    db,
    `SELECT l.*,pa.historical ha,pb.historical hb,pa.account aa,pb.account ab FROM family l JOIN people pa ON pa.id=l.a JOIN people pb ON pb.id=l.b WHERE l.id=$1`,
    [f.id],
  )
  requireThat(
    l && ['proposé', 'consenti'].includes(l.state),
    'lien_fermé',
    'Ce lien a déjà été traité.',
  )
  const staff = await allowed(db, a, 'régie')
  if (f.choix === 'reconnaître') {
    requireThat(
      staff && (l.ha || l.consent_a) && (l.hb || l.consent_b),
      'consentement',
      'Les deux personnes jouées doivent avoir consenti.',
    )
    if (['filiation', 'adoption'].includes(l.kind)) {
      const cycle = await one(
        db,
        `WITH RECURSIVE descendants(id) AS (
        SELECT $1::uuid UNION SELECT f.b FROM family f JOIN descendants d ON f.a=d.id
        WHERE f.state='reconnu' AND f.kind IN ('filiation','adoption')) SELECT 1 FROM descendants WHERE id=$2`,
        [l.b, l.a],
      )
      requireThat(!cycle, 'cycle_familial', 'Cette filiation créerait un cycle dans le lignage.')
    }
    await db.query("UPDATE family SET state='reconnu' WHERE id=$1", [l.id])
  } else {
    requireThat(
      me && (me.id === l.a || me.id === l.b),
      'lien_privé',
      'Cette proposition est privée.',
    )
    requireThat(
      ['accepter', 'refuser', 'retirer'].includes(f.choix),
      'décision',
      'Décision inconnue.',
    )
    if (f.choix === 'accepter')
      await db.query(
        `UPDATE family SET consent_a=consent_a OR a=$2,consent_b=consent_b OR b=$2,
      state=CASE WHEN (consent_a OR a=$2) AND (consent_b OR b=$2) THEN 'consenti' ELSE state END WHERE id=$1`,
        [l.id, me.id],
      )
    else await db.query("UPDATE family SET state='retiré' WHERE id=$1", [l.id])
  }
  await audit(db, a.id, 'lignage.' + f.choix, l.id)
}
export async function editWork(db: Db, a: Actor, f: Fields) {
  const existing = f.ouvrage ? await one(db, 'SELECT * FROM works WHERE id=$1', [f.ouvrage]) : null
  requireThat(!f.ouvrage || existing, 'article', 'Article introuvable.')
  if (f.choix === 'proposer' || f.choix === 'brouillon') {
    const category = existing?.category || f.catégorie
    requireThat(Object.hasOwn(editorial, category), 'catégorie', 'Catégorie inconnue.')
    const person = await getPerson(db, a.id),
      mandate = await allowed(db, a, 'éditer', editorial[category])
    requireThat(
      editorial[category] === 'rédaction' ? mandate : person?.state === 'actif' || mandate,
      'contributeur',
      'Cette contribution demande un personnage actif ou un mandat éditorial.',
    )
    requireThat(
      !existing ||
        existing.public_version === Number(f.base) ||
        (!existing.public_version && !Number(f.base)),
      'version_obsolète',
      'La version publiée a changé. Rapprochez les textes avant de soumettre.',
    )
    if (existing && !existing.public_version)
      requireThat(
        (await one(db, 'SELECT 1 FROM editions WHERE work=$1 AND author=$2', [
          existing.id,
          a.id,
        ])) || mandate,
        'article_privé',
        'Ce brouillon est privé.',
      )
    const w =
      existing || (await one(db, 'INSERT INTO works(category) VALUES($1) RETURNING *', [category]))
    const n = await one(db, 'SELECT COALESCE(max(version),0)+1 AS n FROM editions WHERE work=$1', [
      w!.id,
    ])
    const refs = field(f, 'références', 1200, false)
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean)
    for (const ref of refs)
      requireThat(
        await one(
          db,
          `SELECT 1 FROM people p JOIN houses h ON h.id=p.house WHERE p.id::text=$1 AND p.published AND h.listed AND p.state IN ('actif','historique')
      UNION SELECT 1 FROM houses WHERE id=$1 AND listed AND state IN ('historique','reconnu') UNION SELECT 1 FROM fiefs WHERE id=$1`,
          [ref],
        ),
        'référence',
        'La référence doit correspondre à une fiche publique.',
      )
    await db.query(
      'INSERT INTO editions(work,version,base_version,author,title,body,sources,refs,state) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [
        w!.id,
        n!.n,
        w!.public_version,
        a.id,
        field(f, 'titre', 140),
        field(f, 'texte', 20000),
        field(f, 'sources', 1000),
        refs,
        f.choix === 'brouillon' ? 'brouillon' : 'soumis',
      ],
    )
    await audit(db, a.id, 'édition.' + f.choix, w!.id)
    return
  }
  requireThat(existing, 'article', 'Ouvrez une contribution existante.')
  const e = await one(db, 'SELECT * FROM editions WHERE work=$1 AND version=$2', [
    existing.id,
    Number(f.version),
  ])
  requireThat(e, 'édition', 'Version introuvable.')
  if (f.choix === 'discuter') {
    requireThat(
      e.author === a.id || (await allowed(db, a, 'éditer', editorial[existing.category])),
      'mandat_absent',
      'Cette discussion est privée.',
    )
    await db.query('INSERT INTO editorial_notes(work,version,author,body) VALUES($1,$2,$3,$4)', [
      existing.id,
      e.version,
      a.id,
      field(f, 'message', 1600),
    ])
    return
  }
  if (f.choix === 'soumettre') {
    requireThat(
      e.author === a.id && e.state === 'brouillon',
      'version_obsolète',
      'Seul l’auteur peut soumettre ce brouillon.',
    )
    await db.query("UPDATE editions SET state='soumis' WHERE work=$1 AND version=$2", [
      e.work,
      e.version,
    ])
    return
  }
  await permit(db, a, 'éditer', editorial[existing.category])
  requireThat(
    e.author !== a.id && e.state === 'soumis',
    'relecture',
    'Une autre personne mandatée doit relire la version soumise.',
  )
  requireThat(
    existing.public_version === e.base_version,
    'version_obsolète',
    'Une autre édition a été publiée. Préparez une nouvelle version.',
  )
  requireThat(
    ['publier', 'correction', 'refuser'].includes(f.choix),
    'décision',
    'Décision inconnue.',
  )
  const note = field(f, 'motif', 1000, f.choix !== 'publier')
  await db.query(
    `UPDATE editions SET state=$3,reviewer=$4,note=$5,published_at=CASE WHEN $3='publié' THEN now() END WHERE work=$1 AND version=$2`,
    [e.work, e.version, f.choix === 'publier' ? 'publié' : f.choix, a.id, note],
  )
  if (f.choix === 'publier')
    await db.query('UPDATE works SET public_version=$2 WHERE id=$1', [e.work, e.version])
  await notify(db, e.author, `Relecture de « ${e.title} » · ${f.choix}. ${note}`)
  await audit(db, a.id, 'édition.' + f.choix, e.work, note)
}
export async function staffAction(db: Db, a: Actor, f: Fields) {
  const reason = field(f, 'motif', 1000)
  switch (f.choix) {
    case 'accueil': {
      await permit(db, a, 'régie')
      const h = await one(
        db,
        "UPDATE houses SET open=$2 WHERE id=$1 AND state IN ('historique','reconnu') RETURNING id",
        [f.maison, f.ouvert === 'oui'],
      )
      requireThat(h, 'maison_inconnue', 'Maison reconnue requise.')
      break
    }
    case 'mandat': {
      await permit(db, a, 'régie')
      requireThat(
        ['recruter', 'hommage', 'héraut', 'éditer'].includes(f.rôle),
        'mandat',
        'Ce mandat doit être configuré par l’exploitant.',
      )
      if (f.rôle === 'éditer')
        requireThat(
          Object.values(editorial).includes(f.portée),
          'portée',
          'Portée éditoriale inconnue.',
        )
      else
        requireThat(
          await one(db, `SELECT 1 FROM houses WHERE id=$1 AND state IN ('historique','reconnu')`, [
            f.portée,
          ]),
          'portée',
          'Maison inconnue.',
        )
      if (f.opération === 'retirer')
        await db.query('DELETE FROM mandates WHERE account=$1 AND role=$2 AND scope=$3', [
          f.compte,
          f.rôle,
          f.portée,
        ])
      else
        await db.query(
          'INSERT INTO mandates(account,role,scope) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
          [f.compte, f.rôle, f.portée],
        )
      break
    }
    case 'suspension': {
      await permit(db, a, 'modération')
      requireThat(a.id !== f.compte, 'compte', 'Choisissez un autre compte.')
      await db.query('UPDATE accounts SET suspended=$2 WHERE id=$1', [
        f.compte,
        f.suspendu === 'oui',
      ])
      await db.query('DELETE FROM sessions WHERE account=$1', [f.compte])
      break
    }
    case 'masquer':
      await permit(db, a, 'modération')
      await db.query('UPDATE works SET hidden=$2 WHERE id=$1', [f.ouvrage, f.masqué === 'oui'])
      break
    case 'répondre-public':
      await permit(db, a, 'support')
      requireThat(
        await one(db, 'UPDATE public_support SET reply=$2 WHERE id=$1 RETURNING id', [
          f.id,
          reason,
        ]),
        'ticket',
        'Demande introuvable.',
      )
      break
    case 'répondre': {
      await permit(db, a, 'support')
      const ticket = await one(db, 'UPDATE support SET reply=$2 WHERE id=$1 RETURNING account', [
        f.id,
        reason,
      ])
      requireThat(ticket, 'ticket', 'Demande introuvable.')
      await notify(db, ticket.account, reason)
      break
    }
    default:
      requireThat(false, 'action_inconnue', 'Action inconnue.')
  }
  await audit(db, a.id, 'régie.' + f.choix, f.compte || f.maison || f.ouvrage || f.id, reason)
}
export const publicPeople = `SELECT p.id,p.house,h.name maison,p.historical,p.sheet->>'nom' nom,p.sheet->>'présentation' présentation,
  p.sheet->>'source' source,p.sheet->>'origine' origine,p.sheet->>'portrait' portrait,p.profession, public_rp_identity(p.sheet) identity, t.person IS NOT NULL AS lord, coalesce(n.eligible,false) eligible,coalesce(n.public_kinds,ARRAY[]::text[]) public_kinds
  FROM people p JOIN houses h ON h.id=p.house LEFT JOIN titles t ON t.person=p.id AND t.ended_at IS NULL LEFT JOIN public_nobility n ON n.person=p.id
  WHERE p.published AND h.listed AND p.state IN ('actif','historique') AND h.state IN ('historique','reconnu')`
export const publicWorks = `SELECT w.id,w.category,e.version,e.title,e.body,e.sources,e.refs,e.published_at,
  COALESCE(p.sheet->>'nom','Rédaction de l’Imperium') auteur FROM works w JOIN editions e ON e.work=w.id AND e.version=w.public_version
  LEFT JOIN people p ON p.account=e.author AND p.state='actif' AND p.published AND EXISTS(SELECT 1 FROM houses ah WHERE ah.id=p.house AND ah.listed) WHERE NOT w.hidden AND e.state='publié'`
export async function publicFamily(db: Db, id: string, byPerson = false) {
  return rows(
    db,
    `WITH public AS (${publicPeople}) SELECT f.kind,f.source,a.id a,a.nom nom_a,a.lord lord_a,a.identity->>'formeAdresse' address_a,a.historical hist_a,b.id b,b.nom nom_b,b.lord lord_b,b.identity->>'formeAdresse' address_b,b.historical hist_b FROM family f
    JOIN public a ON a.id=f.a JOIN public b ON b.id=f.b WHERE f.state='reconnu' AND (${byPerson ? 'a.id::text=$1 OR b.id::text=$1' : 'a.house=$1 OR b.house=$1'}) ORDER BY a.nom,b.nom`,
    [id],
  )
}
