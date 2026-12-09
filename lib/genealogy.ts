import {
  allowed,
  audit,
  field,
  one,
  permit,
  requireThat,
  rows,
  type Actor,
  type Db,
  type Fields,
} from './db'
export function fictionalYear(raw: string | undefined) {
  if (!raw?.trim()) return null
  requireThat(/^-?\d{1,5}$/.test(raw), 'chronologie', 'Entrez une année fictionnelle entière.')
  return Number(raw)
}
export async function represents(db: Db, a: Actor, h: string) {
  return !!(await one(
    db,
    'SELECT 1 FROM genealogy_delegates d JOIN accounts a ON a.id=d.account AND a.verified AND NOT a.suspended WHERE d.house=$1 AND d.account=$2',
    [h, a.id],
  ))
}
async function archive(db: Db, a: Actor, id: string, decision: string, note = '') {
  await db.query(
    `INSERT INTO family_history(link,version,actor,decision,details)
 SELECT f.id,c.version,$2,$3,to_jsonb(f)||to_jsonb(c)||jsonb_build_object('note',$4::text) FROM family f JOIN family_cases c ON c.link=f.id WHERE f.id=$1`,
    [id, a.id, decision, note],
  )
}
export async function ancestorAction(db: Db, a: Actor, f: Fields) {
  if (f.choix === 'proposer-ancêtre') {
    requireThat(
      (await represents(db, a, f.maison)) ||
        (await one(db, 'SELECT 1 FROM people WHERE account=$1 AND house=$2', [a.id, f.maison])),
      'maison',
      'Une appartenance ou un mandat de Maison est nécessaire.',
    )
    const birth = fictionalYear(f.naissance),
      death = fictionalYear(f.décès)
    requireThat(
      birth === null || death === null || birth <= death,
      'chronologie',
      'Le décès précède la naissance.',
    )
    const dossier={
      source:field(f,'source',800,false), place:field(f,'lieu',140,false),
      proposedLinks:field(f,'liensProposés',800,false), branch:field(f,'branche',100,false),
      estimatedBirth:f.naissanceEstimee==='oui', estimatedDeath:f.decesEstime==='oui',
    }
    await db.query(
      'INSERT INTO ancestor_proposals(house,author,name,story,birth,death,dossier) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [f.maison, a.id, field(f, 'nom', 80), field(f, 'présentation', 1400), birth, death,dossier],
    )
  } else {
    await permit(db, a, 'régie')
    const prop = await one(
      db,
      "SELECT * FROM ancestor_proposals WHERE id=$1 AND state='soumis' AND author<>$2",
      [f.id, a.id],
    )
    requireThat(
      prop && ['approuver-ancêtre', 'rapprocher-ancêtre', 'refuser-ancêtre'].includes(f.choix),
      'ancêtre',
      'Proposition indisponible.',
    )
    let person = null
    if (f.choix==='rapprocher-ancêtre') {
      const existing=await one(db,"SELECT id FROM people WHERE id::text=$1 AND historical AND published AND state='historique'",[f.personne])
      requireThat(existing,'ancêtre','Choisissez une fiche historique reconnue.')
      person=existing.id
    }
    if (f.choix === 'approuver-ancêtre') {
      const fold=(value:string)=>value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('fr').trim()
      const known=await rows(db,`SELECT sheet->>'nom' name,sheet->'aliasPublics' aliases FROM people
        WHERE house=$1 AND historical AND state='historique'`,[prop.house])
      requireThat(!known.some(entry=>[entry.name,...(Array.isArray(entry.aliases)?entry.aliases:[])]
        .some(value=>typeof value==='string' && fold(value)===fold(prop.name))),
        'ancêtre','Une notice ou un alias correspondant existe déjà dans cette Maison. Examinez le rapprochement.')
      const created = await one(
        db,
        "INSERT INTO people(historical,state,published,house,sheet) VALUES(true,'historique',true,$1,$2) RETURNING id",
        [
          prop.house,
          { nom: prop.name, présentation: prop.story, source: prop.dossier.source, origine: prop.dossier.place,
            naissance: prop.dossier.estimatedBirth ? null : prop.birth, décès: prop.dossier.estimatedDeath ? null : prop.death },
        ],
      )
      person = created!.id
    }
    await db.query('UPDATE ancestor_proposals SET state=$2,person=$3 WHERE id=$1', [
      prop.id,
      person ? 'reconnu' : 'refusé',
      person,
    ])
    await audit(db, a.id, 'ancêtre.' + f.choix, prop.id, field(f, 'motif', 500))
  }
}

export async function familyDecision(db: Db, a: Actor, f: Fields) {
  const l = await one(
    db,
    `SELECT f.*,pa.account aa,pb.account ab,pa.house home_a,pb.house home_b,pa.historical ha,pb.historical hb,
 pa.sheet->>'naissance' birth_a,pb.sheet->>'naissance' birth_b,pa.sheet->>'décès' death_a,pb.sheet->>'décès' death_b,
 c.version,c.secret,c.approved_a,c.approved_b,c.house_a,c.house_b,c.union_year
 FROM family f JOIN people pa ON pa.id=f.a JOIN people pb ON pb.id=f.b LEFT JOIN family_cases c ON c.link=f.id WHERE f.id=$1`,
    [f.id],
  )
  requireThat(l, 'lien', 'Lien indisponible.')
  const staff = await allowed(db, a, 'régie'),
    part = a.id === l.aa || a.id === l.ab
  const repA = await represents(db, a, l.home_a),
    repB = await represents(db, a, l.home_b)
  const herald =
    (await allowed(db, a, 'héraut', l.home_a)) || (await allowed(db, a, 'héraut', l.home_b))
  requireThat(staff || part || repA || repB, 'lien', 'Lien indisponible.')
  requireThat(
    (!f.version && (l.version || 1) === 1) || Number(f.version) === (l.version || 1),
    'version',
    'Cette version a changé.',
  )
  if (!l.version)
    await db.query('INSERT INTO family_cases(link,house_a,house_b) VALUES($1,$2,$3)', [
      l.id,
      l.home_a,
      l.home_b,
    ])
  requireThat(l.state !== 'retiré', 'lien_fermé', 'Lien retiré.')
  if (['contester', 'révéler', 'rectifier'].includes(f.choix)) {
    requireThat(
      l.state === 'reconnu' || (l.state === 'contesté' && staff),
      'version',
      'Lien reconnu ou contestation en régie requis.',
    )
    requireThat(f.choix !== 'révéler' || l.secret, 'visibilité', 'Ce lien est déjà public.')
    const reason = field(f, 'motif', 800)
    await archive(db, a, l.id, 'avant ' + f.choix, reason)
    await db.query(
      `UPDATE family_cases SET version=version+1,secret=$2,approved_a=NULL,approved_b=NULL,house_a=$3,house_b=$4 WHERE link=$1`,
      [
        l.id,
        f.choix === 'révéler' ? false : f.choix === 'contester' || f.secret === 'oui',
        l.home_a,
        l.home_b,
      ],
    )
    if(f.choix==='rectifier' && l.kind==='union' && Object.hasOwn(f,'transmission')){
      const unionYear=fictionalYear(f.annee)
      const name=field(f,'transmission',100,false)
      const explanation=field(f,'motifTransmission',800,false)
      requireThat(Boolean(name)===Boolean(explanation),'union','Renseignez le nom transmis et son motif, ou laissez les deux champs vides.')
      await db.query('UPDATE family_cases SET union_year=$2,transmitted_name=$3,transmission_reason=$4 WHERE link=$1',
        [l.id,unionYear,name || null,explanation || null])
    }
    await db.query('UPDATE family SET state=$2,consent_a=false,consent_b=false WHERE id=$1', [
      l.id,
      f.choix === 'contester' ? 'contesté' : 'proposé',
    ])
  } else {
    requireThat(
      ['proposé', 'consenti'].includes(l.state),
      'lien_fermé',
      'Ce lien a déjà été traité.',
    )
    if (f.choix === 'accord-maison') {
      requireThat(
        (repA && f.maison === l.home_a) || (repB && f.maison === l.home_b),
        'mandat',
        'Mandat de cette Maison requis.',
      )
      await db.query(
        `UPDATE family_cases SET approved_a=CASE WHEN house_a=$2 THEN $3 ELSE approved_a END,approved_b=CASE WHEN house_b=$2 THEN $3 ELSE approved_b END WHERE link=$1`,
        [l.id, f.maison, a.id],
      )
    } else if (f.choix === 'reconnaître') {
      requireThat(
        (staff || herald) && (l.ha || l.consent_a) && (l.hb || l.consent_b),
        'consentement',
        'Les deux personnes jouées doivent avoir consenti et une autorité habilitée doit reconnaître le lien.',
      )
      requireThat(
        l.approved_a &&
          l.approved_b &&
          l.house_a === l.home_a &&
          l.house_b === l.home_b &&
          (await represents(db, { id: l.approved_a, elevated: false }, l.home_a)) &&
          (await represents(db, { id: l.approved_b, elevated: false }, l.home_b)),
        'maisons',
        'Les deux Maisons doivent consentir par leurs mandataires.',
      )
      if (['filiation', 'adoption'].includes(l.kind)) {
        const older = fictionalYear(l.birth_a),
          younger = fictionalYear(l.birth_b)
        requireThat(
          older === null || younger === null || older < younger,
          'chronologie',
          'Vérifiez les années de naissance fictionnelles.',
        )
        const cycle = await one(
          db,
          `WITH RECURSIVE descendants(id) AS (SELECT $1::uuid UNION SELECT f.b FROM family f JOIN descendants d ON f.a=d.id WHERE f.state='reconnu' AND f.kind IN ('filiation','adoption')) SELECT 1 FROM descendants WHERE id=$2`,
          [l.b, l.a],
        )
        requireThat(!cycle, 'cycle_familial', 'Cette filiation créerait un cycle dans le lignage.')
      }
      if(l.kind==='union' && l.union_year!=null){
        const births=[fictionalYear(l.birth_a),fictionalYear(l.birth_b)]
        const deaths=[fictionalYear(l.death_a),fictionalYear(l.death_b)]
        requireThat(births.every(birth=>birth===null||birth<=l.union_year) &&
          deaths.every(death=>death===null||death>=l.union_year),
          'chronologie','La date de l’union doit être compatible avec les dates de vie attestées.')
      }
      await db.query("UPDATE family SET state='reconnu' WHERE id=$1", [l.id])
    } else if (f.choix === 'accepter') {
      requireThat(part, 'consentement', 'Chaque personne confirme son propre lien.')
      await db.query(
        `UPDATE family SET consent_a=consent_a OR a=$2, consent_b=consent_b OR b=$2,
    state=CASE WHEN (consent_a OR a=$2 OR $3) AND (consent_b OR b=$2 OR $4) THEN 'consenti' ELSE state END WHERE id=$1`,
        [l.id, a.id === l.aa ? l.a : l.b, l.ha, l.hb],
      )
    } else {
      requireThat(
        ['refuser', 'retirer'].includes(f.choix) && (part || staff || repA || repB),
        'lien',
        'Refus non autorisé.',
      )
      await db.query("UPDATE family SET state='retiré' WHERE id=$1", [l.id])
    }
  }
  await archive(db, a, l.id, f.choix)
  await audit(db, a.id, 'lignage.' + f.choix, l.id)
}

export async function publicCousins(db: Db, id: string, witnesses=false) {
  return rows(
    db,
    `WITH parents AS (SELECT f.a,f.b FROM family f LEFT JOIN family_cases c ON c.link=f.id
 JOIN public_family_people a ON a.id=f.a JOIN public_family_people b ON b.id=f.b WHERE f.kind='filiation' AND f.state='reconnu' AND NOT coalesce(c.secret,false))
 SELECT DISTINCT p.id,p.nom${witnesses?',g.a ancestor,root.nom ancestor_name':''} FROM parents x JOIN parents g ON g.b=x.a JOIN parents aunt ON aunt.a=g.a AND aunt.b<>x.a
 JOIN parents cousin ON cousin.a=aunt.b AND cousin.b<>x.b JOIN public_family_people p ON p.id=cousin.b JOIN public_family_people root ON root.id=g.a
 WHERE x.b=$1 AND NOT EXISTS(SELECT FROM parents a JOIN parents b ON a.a=b.a WHERE a.b=x.b AND b.b=p.id) ORDER BY p.nom,p.id${witnesses?',g.a':''}`,
    [id],
  )
}
