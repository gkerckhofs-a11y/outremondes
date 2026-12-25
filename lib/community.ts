import {erasureLocked} from './account-erasure'
import {staffHouseDecision} from './staff-house-decision'
import { ancestorAction, familyDecision, fictionalYear, represents } from './genealogy'
import { emailAddress } from './auth'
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
import { mayDraftGazette } from './profession-rights'
import { auraEnabled } from './aura'
import { commitComplaintePublication, recognizeComplainteSubject, releaseComplaintePublication, reserveComplaintePublication } from './edition-aura'

import { copyEditionImages, editionImageList, type ImageUpload } from './edition-images'
import { checkPassage, wikiPassages } from './wiki-passages'
import { illustrationMandate } from './wiki'
import { requireWikiSkill, wikiByCategory, wikiSections } from './wiki'
import {
  copyWikiCollaborators,
  requireIndependentWikiReviewer,
  requireWikiAgreements,
  wikiPublishedCoauthors,
} from './wiki-editorial'

export const editorial: Record<string, string> = {
  ...Object.fromEntries(wikiSections.map(s => [s.category, s.scope])),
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
  if (f.choix?.endsWith('-ancêtre')) return ancestorAction(db, a, f)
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
    const origin = f.originePersonne
      ? await one(db, 'SELECT * FROM people WHERE id=$1 AND historical AND published', [
          f.originePersonne,
        ])
      : me
    requireThat(
      origin?.house && (!f.originePersonne || (await represents(db, a, origin.house))),
      'personnage',
      'Préparez votre personnage au préalable.',
    )
    const other = await one(
      db,
      `SELECT id,house,historical FROM people WHERE id=$1 AND ((published AND state IN ('actif','historique') AND EXISTS(SELECT 1 FROM houses h WHERE h.id=people.house AND h.listed)) OR house=$2)`,
      [f.personne, origin.house],
    )
    requireThat(
      other &&
        other.id !== origin.id &&
        ['filiation', 'adoption', 'union', 'concubinage', 'fraternité jurée'].includes(f.lien),
      'lien',
      'Choisissez une personne et un lien distincts.',
    )
    let first = origin.id,
      second = other.id
    if (
      (['filiation', 'adoption'].includes(f.lien) && f.sens === 'enfant') ||
      (['union', 'concubinage', 'fraternité jurée'].includes(f.lien) && first > second)
    ) {
      first = other.id
      second = origin.id
    }
    const provenance=field(f,'source',800,false)
    const unionYear=f.lien==='union'?fictionalYear(f.annee):null
    const transmittedName=f.lien==='union'?field(f,'transmission',100,false):''
    const transmissionReason=f.lien==='union'?field(f,'motifTransmission',800,false):''
    requireThat(Boolean(transmittedName)===Boolean(transmissionReason),'union',
      'Renseignez le nom transmis et son motif, ou laissez les deux champs vides.')
    const link = await one(
      db,
      `INSERT INTO family(a,b,kind,proposed_by,consent_a,consent_b,source) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [
        first,
        second,
        f.lien,
        a.id,
        !origin.historical && first === origin.id,
        !origin.historical && second === origin.id,
        provenance,
      ],
    )
    await db.query(
      'INSERT INTO family_cases(link,secret,branch,house_a,house_b,union_year,transmitted_name,transmission_reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
      [
        link!.id,
        f.secret === 'oui',
        field(f, 'branche', 100, false),
        first === origin.id ? origin.house : other.house,
        second === origin.id ? origin.house : other.house,
        unionYear, transmittedName || null, transmissionReason || null,
      ],
    )
    await db.query(
      "INSERT INTO family_history(link,version,actor,decision,details) SELECT link,version,$2,'proposer',to_jsonb(c) FROM family_cases c WHERE link=$1",
      [link!.id, a.id],
    )
    return
  }
  await familyDecision(db, a, f)
}
export async function editWork(db: Db, a: Actor, f: Fields, uploads: ImageUpload[] = []) {
  const passage = wikiPassages.find(p => p.id === (f.passage || f.ouvrage))
  requireThat(!f.passage || (passage && (!f.ouvrage || f.ouvrage === passage.id)), 'passage', 'Passage introuvable.')
  const workId = passage?.id || f.ouvrage
  const existing = workId ? await one(db, 'SELECT * FROM works WHERE id=$1 FOR UPDATE', [workId]) : null
  requireThat(!f.ouvrage || existing, 'article', 'Article introuvable.')
  if (passage && ['brouillon','proposer','soumettre','publier'].includes(f.choix)) await checkPassage(db, passage)
  if (passage && !existing) requireThat(!Number(f.base), 'version_obsolète', 'Vérifiez la version du passage.')
  if (existing && wikiByCategory.has(existing.category))
    requireThat(!existing.hidden, 'article', 'Cette notice est retirée.')
  if (f.choix === 'proposer' || f.choix === 'brouillon') {
    const category = passage?.section.category || existing?.category || f.catégorie
    if (category==='Complainte' && f.choix==='proposer')
      requireThat(!await auraEnabled(db),'aura_consentement','Enregistrez le brouillon, puis confirmez sa parution depuis la version enregistrée.')
    const wiki = wikiByCategory.has(category)
    requireThat(Object.hasOwn(editorial, category), 'catégorie', 'Catégorie inconnue.')
    requireThat(
      uploads.length === 0,
      'fresque',
      'Un illustrateur des Arts peut déposer ses fresques depuis le brouillon.',
    )
    const mandate = await allowed(db, a, 'éditer', editorial[category])
    if (wiki) await requireWikiSkill(db, a.id, category)
    else requireThat(
      category==='Gazette' ? await mayDraftGazette(db,a) : editorial[category] === 'rédaction' ? mandate : mandate || (await getPerson(db, a.id))?.state === 'actif',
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
    if (existing && !existing.public_version && !passage)
      requireThat(
        (await one(db, 'SELECT 1 FROM editions WHERE work=$1 AND author=$2', [
          existing.id,
          a.id,
        ])) || mandate,
        'article_privé',
        'Ce brouillon est privé.',
      )
    const w =
      existing || (passage
        ? await one(db, 'INSERT INTO works(id,category) VALUES($1,$2) RETURNING *', [passage.id,category])
        : await one(db, 'INSERT INTO works(category) VALUES($1) RETURNING *', [category]))
    let imagesFrom: number | null = w!.public_version
    let collaboratorsFrom: number | undefined
    if (wiki && f.illustrationsDepuis && f.illustrationsDepuis !== '0') {
      const sourceVersion = Number(f.illustrationsDepuis)
      requireThat(Number.isSafeInteger(sourceVersion) && sourceVersion > 0, 'édition', 'Version introuvable.')
      const source = await one(
        db, 'SELECT author,state FROM editions WHERE work=$1 AND version=$2 FOR UPDATE',
        [w!.id, sourceVersion],
      )
      requireThat(
        source && (source.state === 'publié' ||
          (source.author === a.id && ['brouillon', 'correction', 'refuser'].includes(source.state))),
        'édition',
        'Choisissez une version publiée ou un de vos brouillons.',
      )
      imagesFrom = sourceVersion
      if (source.state !== 'publié') collaboratorsFrom = sourceVersion
    }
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
        wiki || f.choix === 'brouillon' ? 'brouillon' : 'soumis',
      ],
    )
    if (imagesFrom) await copyEditionImages(db, w!.id, imagesFrom, n!.n)
    if (collaboratorsFrom)
      await copyWikiCollaborators(db, w!.id, collaboratorsFrom, n!.n)
    await audit(db, a.id, 'édition.' + f.choix, w!.id)
    return wiki ? { work: String(w!.id), version: Number(n!.n) } : undefined
  }
  requireThat(existing, 'article', 'Ouvrez une contribution existante.')
  const e = await one(db, 'SELECT * FROM editions WHERE work=$1 AND version=$2 FOR UPDATE', [
    existing.id,
    Number(f.version),
  ])
  requireThat(e, 'édition', 'Version introuvable.')
  if (f.choix==='reconnaître-sujet') {
    await permit(db,a,'éditer','arts')
    requireThat(existing.category==='Complainte' && !existing.hidden && existing.public_version===e.version && e.state==='publié',
      'édition','Choisissez la version actuellement publiée d’une complainte.')
    await recognizeComplainteSubject(db,a,{work:e.work,version:e.version,author:e.author,refs:e.refs},f)
    return
  }
  if (f.choix==='retirer-soumission') {
    requireThat(existing.category==='Complainte' && e.author===a.id && e.state==='soumis',
      'version_obsolète','Seul l’auteur peut reprendre cette complainte encore en relecture.')
    await releaseComplaintePublication(db,e.work,e.version)
    await db.query("UPDATE editions SET state='brouillon' WHERE work=$1 AND version=$2",[e.work,e.version])
    await audit(db,a.id,'édition.retirer-soumission',e.work)
    return
  }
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
    if(existing.category==='Gazette')requireThat(await mayDraftGazette(db,a),'contributeur','La Gazette reçoit les textes des Chroniqueurs actifs et de sa rédaction mandatée.')
    let signature: string | null = null
    if (existing.category==='Complainte') {
      requireThat(!existing.hidden && existing.public_version===e.base_version,'version_obsolète','Le texte public a changé ou la contribution a été retirée.')
      await reserveComplaintePublication(db,a,e.work,e.version,f)
    }
    if (wikiByCategory.has(existing.category)) {
      await requireWikiSkill(db, a.id, existing.category)
      requireThat(
        e.base_version === existing.public_version,
        'version_obsolète',
        'La version publiée a changé. Rapprochez les textes avant de soumettre.',
      )
      requireThat(
        f.revision !== undefined && Number(f.revision) === e.wiki_revision,
        'version_obsolète',
        'Le brouillon a changé. Ouvrez-le à nouveau avant de le signer.',
      )
      await requireWikiAgreements(db, e.work, e.version)
      const person = await getPerson(db, a.id)
      signature = person?.sheet?.nom?.trim()
      requireThat(signature, 'signature', 'Vérifiez le nom de votre personnage avant de signer.')
    }
    await db.query("UPDATE editions SET state='soumis',wiki_author_name=$3 WHERE work=$1 AND version=$2", [
      e.work,
      e.version,
      signature,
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
  if (f.choix === 'publier' && wikiByCategory.has(existing.category)) {
    await requireWikiSkill(db, e.author, existing.category)
    await requireWikiAgreements(db, e.work, e.version, a.id)
    requireThat(e.wiki_author_name, 'signature', 'L’auteur doit signer la version soumise.')
  }
  if (f.choix !== 'publier' && wikiByCategory.has(existing.category))
    await requireIndependentWikiReviewer(db, e.work, e.version, a.id)
  const note = field(f, 'motif', 1000, f.choix !== 'publier')
  if (existing.category==='Complainte') {
    if (f.choix==='publier') {
      requireThat(!existing.hidden,'article','Le texte doit être visible pour publier cette version.')
      await commitComplaintePublication(db,e.work,e.version,e.author)
    } else await releaseComplaintePublication(db,e.work,e.version)
  }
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
    case 'autoriser-inscription':
    case 'retirer-inscription': {
      await permit(db, a, 'régie')
      const email = emailAddress(f)
      if (f.choix === 'autoriser-inscription') {
        requireThat(!await one(db, 'SELECT 1 FROM accounts WHERE email=$1', [email]),
          'compte_existant', 'Un compte existe déjà pour cette adresse.')
        await db.query(`INSERT INTO approved_registrations(email,approved_by) VALUES($1,$2)
          ON CONFLICT(email) DO NOTHING`, [email, a.id])
      } else {
        await db.query('DELETE FROM approved_registrations WHERE email=$1', [email])
      }
      await audit(db, a.id, 'régie.' + f.choix, email, reason)
      return
    }
    case 'accorder-administration':
    case 'retirer-administration': {
      await permit(db, a, 'régie')
      requireThat(a.id !== f.compte, 'compte', 'Choisissez un autre compte.')
      if (f.choix === 'accorder-administration') {
        requireThat(await one(db, "SELECT 1 FROM accounts WHERE id=$1 AND verified AND NOT suspended AND kind<>'npc'", [f.compte]),
          'compte', 'Choisissez un compte vérifié et disponible.')
        await db.query("INSERT INTO mandates(account,role) VALUES($1,'régie') ON CONFLICT DO NOTHING", [f.compte])
      } else {
        await db.query("DELETE FROM mandates WHERE account=$1 AND role='régie' AND scope=''", [f.compte])
      }
      await db.query('DELETE FROM sessions WHERE account=$1', [f.compte])
      break
    }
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
        ['recruter', 'hommage', 'héraut', 'éditer', illustrationMandate.role].includes(f.rôle),
        'mandat',
        'Ce mandat doit être configuré par l’exploitant.',
      )
      if (f.rôle === illustrationMandate.role) {
        requireThat(
          f.portée === illustrationMandate.scope && ['accorder', 'retirer'].includes(f.opération),
          'portée',
          'Ce mandat est réservé aux illustrateurs de la Guilde des Arts.',
        )
        if (f.opération === 'accorder')
          requireThat(
            await one(db, `SELECT 1 FROM people p JOIN accounts a ON a.id=p.account
              WHERE a.id=$1 AND p.state='actif' AND a.verified AND NOT a.suspended`, [f.compte]),
            'personnage',
            'Désignez un personnage actif avec un compte vérifié et disponible.',
          )
      } else if (f.rôle === 'éditer')
        requireThat(
          Object.values(editorial).includes(f.portée),
          'portée',
          'Portée éditoriale inconnue.',
        )
      else {
        requireThat(['accorder','retirer'].includes(f.opération),'mandat','Décision inconnue.')
        return staffHouseDecision(db,a,f.compte,f.portée,f.rôle,f.opération==='accorder',reason)
      }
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
      if(f.suspendu!=='oui')requireThat(!await erasureLocked(db,f.compte),'effacement','Ce compte est en cours d’effacement.')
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
      if (f.masqué === 'oui') await releaseComplaintePublication(db,f.ouvrage)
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
const publicPeopleProjection = `SELECT p.id,p.house,h.name maison,h.state house_state,p.historical,p.sheet->>'nom' nom,p.sheet->>'présentation' présentation,
  ARRAY(SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(p.sheet->'aliasPublics')='array'
    THEN p.sheet->'aliasPublics' ELSE '[]'::jsonb END)) aliases,
  p.sheet->>'source' source,p.sheet->>'origine' origine,p.sheet->>'portrait' portrait,coalesce(p.sheet->>'naissance',dy.birth) naissance,coalesce(p.sheet->>'décès',dy.death) décès,coalesce(p.sheet->>'vie',dy.life) vie,dy.ref dyn_ref,dy.role dyn_role,dy.biography dyn_bio,dy.source dyn_source,p.profession, public_rp_identity(p.sheet) identity, t.person IS NOT NULL AS lord, t.house title_house, ta.kind title_act, CASE WHEN (SELECT mode FROM launch_v54 WHERE singleton)<>'legacy' THEN coalesce(fr.rank,ta.details->>'rang') ELSE ta.details->>'rang' END title_rank, coalesce(n.eligible,false) eligible,coalesce(n.public_kinds,ARRAY[]::text[]) public_kinds
  FROM people p JOIN houses h ON h.id=p.house LEFT JOIN approved_dynasties dy ON dy.person=p.id LEFT JOIN titles t ON t.person=p.id AND t.ended_at IS NULL LEFT JOIN acts ta ON ta.id=t.act AND ta.house=t.house LEFT JOIN house_ranks_v54 fr ON fr.id=t.house LEFT JOIN public_nobility n ON n.person=p.id
  WHERE p.state IN ('actif','historique','distribution') AND h.state IN ('historique','reconnu')`
export const publicPeople = publicPeopleProjection + ' AND p.published AND h.listed'
export const privatePublicProfile = (db: Db, account: string) =>
  one(db, publicPeopleProjection + ' AND p.account=$1', [account])
export const publicWorks = `SELECT w.id,w.category,e.version,e.title,e.body,e.sources,e.refs,e.published_at,${editionImageList},${wikiPublishedCoauthors},
  COALESCE(e.wiki_author_name,p.sheet->>'nom','Rédaction de l’Imperium') auteur FROM works w JOIN editions e ON e.work=w.id AND e.version=w.public_version
  LEFT JOIN people p ON p.account=e.author AND p.state='actif' AND p.published AND EXISTS(SELECT 1 FROM houses ah WHERE ah.id=p.house AND ah.listed) WHERE NOT w.hidden AND e.state='publié'`
/** Personal reading filter for published contributions; source/archives stay intact. */
export const publicWorksFor=(viewerParam:number)=>publicWorks+` AND NOT EXISTS(
  SELECT 1 FROM content_author_blocks b WHERE b.owner=$${viewerParam}::uuid AND b.author=e.author AND b.surface='bibliothèque')
  AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE b.owner=$${viewerParam}::uuid AND b.contact=e.author)`
export async function publicFamily(db: Db, id: string, byPerson = false, includeSiblings = false) {
  return rows(
    db,
    `WITH public AS (${publicPeople}),
    visible AS MATERIALIZED (
      SELECT f.id,f.a,f.b,f.kind,f.source,c.branch,c.union_year,c.transmitted_name,c.transmission_reason,a.house house_a,b.house house_b
      FROM family f LEFT JOIN family_cases c ON c.link=f.id JOIN public a ON a.id=f.a JOIN public b ON b.id=f.b
      WHERE f.state='reconnu' AND NOT coalesce(c.secret,false)
    ),
    direct AS (SELECT * FROM visible WHERE ${byPerson?'a::text=$1 OR b::text=$1':'house_a=$1 OR house_b=$1'}),
    children AS (
      SELECT x.id first_link,y.id second_link
      FROM direct u
      JOIN visible x ON x.a=u.a AND x.kind IN ('adoption','filiation')
      JOIN visible y ON y.a=u.b AND y.b=x.b AND y.kind IN ('adoption','filiation')
      WHERE u.kind='union' AND NOT $2
    ),
    siblings AS (SELECT v.b FROM visible v JOIN direct parent ON parent.a=v.a
      WHERE $3 AND parent.b::text=$1 AND parent.kind IN ('adoption','filiation') AND v.kind IN ('adoption','filiation')),
    selected AS (
      SELECT id FROM direct UNION SELECT first_link FROM children UNION SELECT second_link FROM children
      UNION SELECT v.id FROM visible v JOIN siblings s ON s.b=v.b WHERE v.kind IN ('adoption','filiation')
    )
    SELECT f.kind,f.source,f.branch,f.union_year,f.transmitted_name,f.transmission_reason,
      a.house house_a,a.maison maison_a,b.house house_b,b.maison maison_b,
      a.id a,a.nom nom_a,a.lord lord_a,a.identity->>'formeAdresse' address_a,a.historical hist_a,a.présentation présentation_a,
      a.naissance naissance_a,a.décès décès_a,a.vie vie_a,a.portrait portrait_a,
      b.id b,b.nom nom_b,b.lord lord_b,b.identity->>'formeAdresse' address_b,b.historical hist_b,b.présentation présentation_b,
      b.naissance naissance_b,b.décès décès_b,b.vie vie_b,b.portrait portrait_b
    FROM selected s JOIN visible f ON f.id=s.id JOIN public a ON a.id=f.a JOIN public b ON b.id=f.b ORDER BY a.nom,b.nom,f.id`,
    [id,byPerson,byPerson && includeSiblings],
  )
}

export async function publicDynastyCourt(db: Db, house: string) {
  return rows(db,`WITH public AS (${publicPeople})
    SELECT a.id a,b.id b,a.house house_a,b.house house_b,a.nom nom_a,b.nom nom_b,c.label,c.source
    FROM dynasty_court_relations c JOIN approved_dynasties da ON da.person=c.subject
    JOIN approved_dynasties db ON db.person=c.companion
    JOIN public a ON a.id=c.subject JOIN public b ON b.id=c.companion
    WHERE a.house=$1 OR b.house=$1 ORDER BY a.nom,b.nom`,[house])
}

export async function publicLineageTrail(db: Db, person: string, direction: 'ascendance'|'descendance', depth=4) {
  const origin=direction==='ascendance'?'b':'a', destination=direction==='ascendance'?'a':'b'
  return rows(db,`WITH RECURSIVE visible AS MATERIALIZED (${publicPeople}),
    parentage AS MATERIALIZED (
      SELECT f.a,f.b FROM family f JOIN visible a ON a.id=f.a JOIN visible b ON b.id=f.b
      LEFT JOIN family_cases c ON c.link=f.id
      WHERE f.state='reconnu' AND NOT coalesce(c.secret,false) AND f.kind IN ('filiation','adoption')
    ),
    walk(id,depth,path) AS (
      SELECT id,0,ARRAY[id] FROM visible WHERE id::text=$1
      UNION
      SELECT f.${destination},w.depth+1,w.path||f.${destination} FROM walk w
      JOIN parentage f ON f.${origin}=w.id WHERE w.depth<least(greatest($2::integer,1),5) AND NOT f.${destination}=ANY(w.path)
    ),
    nearest AS (SELECT id,min(depth) AS depth FROM walk WHERE depth>0 GROUP BY id)
    SELECT p.id,p.nom,p.house,p.maison,n.depth FROM nearest n JOIN visible p ON p.id=n.id
    ORDER BY n.depth,p.nom,p.id LIMIT 200`,[person,depth])
}
