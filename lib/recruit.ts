import { activeChoice, releaseChoice, verifiedFounder } from './reservations'
import { saveDesign } from './design'
import { randomUUID } from 'node:crypto'
import { token, digest } from './auth'
import {
  allowed,
  audit,
  field,
  notify,
  one,
  permit,
  requireThat,
  rows,
  version,
  type Actor,
  type Db,
  type Fields,
} from './db'

export const publicStates = ['historique', 'reconnu']
export async function house(db: Db, id: string) {
  const h = await one(db, 'SELECT * FROM houses WHERE id=$1', [id])
  requireThat(h, 'maison_inconnue', 'Maison introuvable.')
  return h
}
export async function recalc(db: Db, id: string) {
  await db.query(
    "UPDATE world_reservations SET review_until=NULL WHERE house=$1 AND status='active' AND review_until IS NOT NULL AND EXISTS(SELECT FROM houses WHERE id=$1 AND state='soumis')",
    [id],
  )
  await db.query(
    `UPDATE houses SET revision=revision+1,state=CASE WHEN state='soumis' THEN 'projet' ELSE state END,
    selected='{}',snapshot='{}' WHERE id=$1 AND state IN ('projet','soumis','correction','refusé')`,
    [id],
  )
}
export async function seat(db: Db, id: string) {
  return one(db, 'SELECT * FROM seats WHERE account=$1', [id])
}
async function takeSeat(db: Db, account: string, h: string) {
  requireThat(!await one(db,"SELECT 1 FROM casting_requests WHERE applicant=$1 AND state='attribué'",[account]), 'casting', 'Ce compte interprète déjà un personnage. Consultez votre casting.')
  requireThat(
    !(await seat(db, account)),
    'place_occupée',
    'Une place a déjà été confirmée. Consultez votre parcours.',
  )
  await db.query(
    'INSERT INTO seats(account,house,agreement) SELECT $1,id,terms_revision FROM houses WHERE id=$2',
    [account, h],
  )
  await db.query(
    `UPDATE applications SET state='clôturée' WHERE account=$1 AND state IN ('envoyée','proposée','précision')`,
    [account],
  )
  await db.query(
    `INSERT INTO people(account,house) VALUES($1,$2) ON CONFLICT(account) DO UPDATE SET house=$2,state='brouillon',revision=people.revision+1`,
    [account, h],
  )
  await recalc(db, h)
}
export async function foundation(db: Db, a: Actor, f: Fields) {
  const h = await house(db, field(f, 'suzerain', 90))
  requireThat(h.state === 'historique', 'suzerain', 'Choisissez une Maison ducale.')
  await verifiedFounder(db, a)
  const id = f.maison || randomUUID()
  const explicitIdentity = !!f.nom && f.étape !== '1'
  const name = explicitIdentity ? field(f, 'nom', 64) : 'Projet ' + id,
    motto = field(f, 'devise', 160, false),
    description = field(f, 'présentation', 2400, false),
    arms = field(f, 'armes', 280, false),
    colors = field(f, 'couleurs', 160, false)
  if (f.maison) {
    const prior = await house(db, id)
    requireThat(
      prior.founder === a.id &&
        !publicStates.includes(prior.state) &&
        prior.state !== 'abandonné' &&
        prior.revision === version(f),
      'revision_obsolète',
      'Rechargez le projet avant de le modifier.',
    )
    if (prior.overlord !== h.id) {
      await releaseChoice(db, id, 'Changement de bannière confirmé')
      await db.query('DELETE FROM welcome_waitlist WHERE house=$1', [id])
      await changeTerms(db, id, a.id)
      await db.query(
        "UPDATE homages SET decision='remplacé' WHERE house=$1 AND decision IN ('accepté','proposé')",
        [id],
      )
    }
    const renamed = explicitIdentity && prior.name !== 'Projet ' + id && prior.name !== name
    if (renamed && prior.overlord === h.id) {
      await changeTerms(db, id, a.id)
      await db.query(
        "UPDATE homages SET decision='remplacé' WHERE house=$1 AND decision IN ('accepté','proposé')",
        [id],
      )
    }
    if (f.étape === '3' || f.étape === '4')
      requireThat(
        (await activeChoice(db, id))?.status === 'active' ||
          (await one(db, 'SELECT 1 FROM welcome_waitlist WHERE house=$1 AND protected', [id])),
        'monde',
        'Choisissez d’abord votre monde fondateur.',
      )
    await db.query(
      `UPDATE houses SET name=$2,motto=$3,description=$4,arms=$5,colors=$6,overlord=$7,state='projet' WHERE id=$1`,
      [
        id,
        explicitIdentity ? name : prior.name,
        'devise' in f ? motto : prior.motto,
        'présentation' in f ? description : prior.description,
        'armes' in f ? arms : prior.arms,
        'couleurs' in f ? colors : prior.colors,
        h.id,
      ],
    )
    await recalc(db, id)
  } else {
    requireThat(!(await seat(db, a.id)), 'place_occupée', 'Une place est déjà confirmée.')
    await db.query(
      `INSERT INTO houses(id,name,motto,description,arms,colors,founder,overlord,state) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'projet')`,
      [id, name, motto, description, arms, colors, a.id, h.id],
    )
    await takeSeat(db, a.id, id)
  }
  if ('capitale' in f || 'palais' in f)
    await db.query(
      'INSERT INTO founding_places(house,capital,palace) VALUES($1,$2,$3) ON CONFLICT(house) DO UPDATE SET capital=excluded.capital,palace=excluded.palace',
      [id, field(f, 'capitale', 100, false), field(f, 'palais', 100, false)],
    )
  await saveDesign(db, a, id, f)
  await audit(db, a.id, 'fondation.préparer', id)
  return id
}
export async function changeTerms(db: Db, id: string, founder: string) {
  const h = await one(
    db,
    'UPDATE houses SET terms_revision=terms_revision+1 WHERE id=$1 RETURNING terms_revision',
    [id],
  )
  await db.query('UPDATE seats SET agreement=$3 WHERE account=$1 AND house=$2', [
    founder,
    id,
    h!.terms_revision,
  ])
}
export async function agree(db: Db, a: Actor, f: Fields) {
  const h = await house(db, f.maison)
  requireThat(
    h.terms_revision === Number(f.termes) && !publicStates.includes(h.state),
    'revision_obsolète',
    'Relisez la nouvelle version.',
  )
  const result = await db.query('UPDATE seats SET agreement=$3 WHERE account=$1 AND house=$2', [
    a.id,
    h.id,
    h.terms_revision,
  ])
  requireThat(result.rowCount === 1, 'place', 'Ce projet ne correspond pas à votre place.')
  await recalc(db, h.id)
  await audit(db, a.id, 'place.reconfirmer', h.id)
}
export async function directorySettings(db: Db, a: Actor, f: Fields) {
  const h = await house(db, f.maison)
  requireThat(
    h.founder === a.id || (await allowed(db, a, 'régie')),
    'accès',
    'Cette Maison est administrée par sa régie ou son fondateur.',
  )
  requireThat(
    h.name !== 'Projet ' + h.id || f.visible !== 'oui',
    'identité',
    'Complétez le nom de la Maison avant de publier le projet.',
  )
  const prefs = {
    langue: field(f, 'langue', 70, false),
    orientation: field(f, 'orientation', 100, false),
    métiers: field(f, 'métiers', 220, false),
    débutants: f.débutants === 'oui',
    rencontres: f.rencontres === 'oui',
  }
  await db.query(
    "UPDATE houses SET listed=CASE WHEN state='historique' THEN true ELSE $2 END,open=$3,preferences=$4 WHERE id=$1",
    [h.id, f.visible === 'oui', f.ouvert === 'oui', prefs],
  )
  await audit(db, a.id, 'maison.annuaire', h.id)
}
export async function apply(db: Db, a: Actor, f: Fields) {
  const h = await house(db, f.maison)
  requireThat(
    (publicStates.includes(h.state) || ['projet', 'correction'].includes(h.state)) &&
      h.listed &&
      h.open &&
      !(await seat(db, a.id)),
    'accueil_fermé',
    'Cette candidature ne peut pas être déposée.',
  )
  await db.query('INSERT INTO applications(account,house,message) VALUES($1,$2,$3)', [
    a.id,
    h.id,
    field(f, 'message', 1000, false),
  ])
  await audit(db, a.id, 'candidature.envoyer', h.id)
}
export async function application(db: Db, a: Actor, f: Fields) {
  const app = await one(db, 'SELECT * FROM applications WHERE id=$1', [f.id])
  requireThat(app, 'candidature_inconnue', 'Candidature introuvable.')
  const h = await house(db, app.house),
    reason = field(f, 'message', 1000, false)
  if (['confirmer', 'retirer', 'relancer', 'préciser'].includes(f.choix)) {
    requireThat(app.account === a.id, 'accès', 'Cette candidature est privée.')
    if (f.choix === 'confirmer') {
      if (app.state === 'acceptée' && (await seat(db, a.id))?.house === h.id) return
      requireThat(
        h.open && app.state === 'proposée' && new Date(app.expires) > new Date(),
        'offre_expirée',
        'Cette offre ne peut plus être confirmée.',
      )
      await takeSeat(db, a.id, h.id)
      await db.query("UPDATE applications SET state='acceptée' WHERE id=$1", [app.id])
    } else {
      requireThat(
        ['envoyée', 'proposée', 'précision'].includes(app.state),
        'candidature_close',
        'Cette candidature est close.',
      )
      if (f.choix === 'retirer')
        await db.query("UPDATE applications SET state='retirée' WHERE id=$1", [app.id])
      else if (f.choix === 'préciser') {
        requireThat(app.state === 'précision' && reason, 'précision', 'Une réponse est attendue.')
        await db.query("UPDATE applications SET state='envoyée',message=$2 WHERE id=$1", [
          app.id,
          reason,
        ])
      } else {
        requireThat(
          !app.reminded_at || Date.now() - Number(new Date(app.reminded_at)) > 86400000,
          'fréquence',
          'Une relance par jour est possible.',
        )
        await db.query('UPDATE applications SET reminded_at=now() WHERE id=$1', [app.id])
        for (const r of await rows(
          db,
          "SELECT account FROM mandates WHERE role='recruter' AND scope=$1",
          [h.id],
        ))
          await notify(db, r.account, `Une candidature attend une réponse chez ${h.name}.`)
      }
    }
  } else {
    if (!(h.founder === a.id && ['projet', 'correction'].includes(h.state)))
      await permit(db, a, 'recruter', h.id)
    requireThat(
      ['envoyée', 'précision', 'proposée'].includes(app.state) &&
        ['proposée', 'refusée', 'précision', 'retirée'].includes(f.choix),
      'transition',
      'Cette réponse n’est plus possible.',
    )
    await db.query(
      "UPDATE applications SET state=$2,response=$3,expires=now()+interval '7 days' WHERE id=$1",
      [f.id, f.choix, reason],
    )
    await notify(db, app.account, `${h.name} · Candidature ${f.choix}. ${reason}`)
  }
  await audit(db, a.id, 'candidature.' + f.choix, app.id)
}
export async function leave(db: Db, a: Actor) {
  const s = await seat(db, a.id)
  requireThat(
    s?.state === 'préparatoire',
    'place_active',
    'Seule une place préparatoire peut être libérée.',
  )
  const h = await house(db, s.house)
  const members =
    h.founder === a.id
      ? await rows(db, 'SELECT account FROM seats WHERE house=$1', [h.id])
      : [{ account: a.id }]
  for (const m of members) {
    await db.query("DELETE FROM seats WHERE account=$1 AND state='préparatoire'", [m.account])
    await db.query(
      "UPDATE people SET state='brouillon',house=NULL,revision=revision+1 WHERE account=$1 AND state<>'actif'",
      [m.account],
    )
    await db.query(
      `UPDATE family SET state='retiré' WHERE state IN ('proposé','consenti','reconnu') AND
      (a IN (SELECT id FROM people WHERE account=$1) OR b IN (SELECT id FROM people WHERE account=$1))`,
      [m.account],
    )
    await db.query(
      "UPDATE lineage_declarations SET status='SUPERSEDED' WHERE person IN (SELECT id FROM people WHERE account=$1) AND status='PENDING'",
      [m.account],
    )
    await notify(db, m.account, `Votre place préparatoire chez ${h.name} a été libérée.`)
  }
  await recalc(db, h.id)
  if (h.founder === a.id) {
    await releaseChoice(db, h.id, 'Abandon du projet')
    await db.query('DELETE FROM welcome_waitlist WHERE house=$1', [h.id])
  }
  if (h.founder === a.id) await db.query("UPDATE houses SET state='abandonné' WHERE id=$1", [h.id])
  await audit(db, a.id, 'place.libérer', h.id)
}
export async function invite(db: Db, a: Actor, f: Fields) {
  const h = await house(db, f.maison)
  const founder = h.founder === a.id && ['projet', 'correction', 'refusé'].includes(h.state)
  requireThat(
    founder ||
      (h.open && publicStates.includes(h.state) && (await allowed(db, a, 'recruter', h.id))),
    'mandat_absent',
    'Vous ne pouvez pas inviter dans cette Maison.',
  )
  const email = field(f, 'email', 254, false).toLowerCase()
  requireThat(
    !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
    'email',
    'Vérifiez l’adresse du destinataire.',
  )
  if (f.révoquer) {
    await db.query(
      'UPDATE invitations SET revoked=true WHERE id=$1 AND house=$2 AND used_by IS NULL',
      [f.révoquer, h.id],
    )
    await audit(db, a.id, 'invitation.révoquer', h.id)
    return ''
  }
  const count = await one(
    db,
    'SELECT count(*)::int AS n FROM invitations WHERE issuer=$1 AND NOT revoked AND used_by IS NULL AND expires>now()',
    [a.id],
  )
  requireThat(count!.n < 40, 'quota', 'Renouvelez ou révoquez les invitations en cours.')
  const raw = token()
  await db.query(
    "INSERT INTO invitations(digest,house,issuer,email,expires) VALUES($1,$2,$3,$4,now()+interval '7 days')",
    [digest(raw), h.id, a.id, email || null],
  )
  await audit(db, a.id, 'invitation.émettre', h.id)
  return raw
}
export async function redeem(db: Db, a: Actor, f: Fields) {
  const key =
    f.jeton === 'reprise'
      ? (await one(db, 'SELECT resume_digest FROM accounts WHERE id=$1', [a.id]))?.resume_digest
      : digest(f.jeton || '')
  const i = await one(
    db,
    'SELECT i.* FROM invitations i JOIN accounts a ON a.id=i.issuer WHERE i.digest=$1 AND a.verified AND NOT a.suspended',
    [key],
  )
  requireThat(
    i && !i.revoked && !i.used_by && new Date(i.expires) > new Date(),
    'invitation_expirée',
    'Cette invitation a expiré ou a déjà été utilisée.',
  )
  const h = await house(db, i.house),
    acct = await one(db, 'SELECT email FROM accounts WHERE id=$1', [a.id])
  requireThat(
    !i.email || i.email === acct?.email,
    'destinataire',
    'Cette invitation est nominative.',
  )
  const currentIssuer =
    h.founder === i.issuer && ['projet', 'soumis', 'correction', 'refusé'].includes(h.state)
  const currentRecruiter =
    h.open &&
    publicStates.includes(h.state) &&
    (await allowed(db, { id: i.issuer, elevated: false }, 'recruter', h.id))
  requireThat(
    currentIssuer || currentRecruiter,
    'invitation_expirée',
    'L’accueil ou le mandat de l’émetteur a changé.',
  )
  await takeSeat(db, a.id, h.id)
  await db.query('UPDATE invitations SET used_by=$1 WHERE id=$2', [a.id, i.id])
  await audit(db, a.id, 'invitation.accepter', h.id)
}
