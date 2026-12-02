import { randomBytes, randomUUID } from 'node:crypto'
import { audit, field, notify, one, permit, requireThat, type Actor, type Db, type Fields } from './db'
import { economyTest, openForOrders } from './economy-ledger'
import { member } from './politics'
import { uuid } from './professional'
import { correctFact } from './encounter-corrections'
import { planEffect, applyEffect } from './encounter-effects'
import { accepted } from './encounter-events'
import { eventRecord, instant, version, type GuestActor, type EventView } from './encounter-access'
import { eventUrl, fieldOffice } from './encounter-formats'
export const missionRecord = (db: Db, id: string) =>
  one(
    db,
    `SELECT m.*,t.title,t.proof,t.kind,t.lead FROM gn_missions m JOIN gn_templates t ON t.id=m.model WHERE m.id=$1`,
    [id]
  )
const refRole = (db: Db, m: string, a: string) =>
  one(db, 'SELECT FROM gn_referees WHERE mission=$1 AND account=$2 AND active', [m, a])
const activeMission = async (db: Db, v: EventView, m: Record<string, any>) => {
  requireThat(
    v.live &&
      v.e.begun &&
      v.e.current &&
      !v.e.paused &&
      m.until_at &&
      m.until_at > new Date() &&
      m.consent &&
      m.checked_version === m.revision &&
      (await accepted(db, v.e.event, m.guest)) &&
      (await member(db, m.guest)),
    'mission',
    'La mission est suspendue, retirée ou hors de sa validité.'
  )
  await openForOrders(db, m.cycle)
}
export async function missionPlayer(db: Db, a: GuestActor, v: EventView, f: Fields) {
  const { e, host, admitted, live } = v,
    id = e.event,
    op = f.operation
  if (op === 'rapport-papier') {
    const m = await missionRecord(db, uuid(f.mission)),
      when = await instant(db, f.constate_le)
    requireThat(
      admitted &&
        ['publié', 'clos'].includes(e.state) &&
        !e.paused &&
        m &&
        m.event === id &&
        m.referee === a.id &&
        (await refRole(db, m.id, a.id)) &&
        m.consent &&
        m.checked_version === m.revision &&
        ['prévalidée', 'ouverte'].includes(m.state) &&
        m.report_until > new Date() &&
        when >= e.starts_at &&
        when <= m.until_at &&
        when <= new Date(),
      'rapport',
      'Le constat papier doit relever de la mission et de sa période autorisées.'
    )
    version(f.version, m.revision)
    await openForOrders(db, m.cycle)
    requireThat(
      !(await one(db, "SELECT FROM gn_windows WHERE mission=$1 AND state<>'close'", [m.id])),
      'phase',
      'La régie doit d’abord rapprocher les phases du dossier.'
    )
    await db.query(
      "UPDATE gn_missions SET state='soumise au greffe',report=$2,occurred_at=$3,reported_paper=true WHERE id=$1",
      [m.id, field(f, 'texte', 1600), when]
    )
    return eventUrl(id, 'missions')
  }
  requireThat(live && admitted && e.current, 'mission', 'La rencontre est indisponible.')
  if (op === 'stop') {
    if (!e.paused) {
      await db.query('UPDATE gn_events SET paused=true WHERE event=$1', [id])
      await db.query(
        `UPDATE gn_treatments t SET begun=NULL FROM gn_scene_cards c JOIN gn_missions m ON m.id=c.mission WHERE c.id=t.card AND m.event=$1 AND NOT t.done`,
        [id]
      )
      await db.query(
        "UPDATE gn_windows SET state='suspendue',paused_at=now() WHERE state='ouverte' AND mission IN (SELECT id FROM gn_missions WHERE event=$1)",
        [id]
      )
      await db.query(
        "INSERT INTO gn_messages(id,event,author,kind,body) VALUES($1,$2,$3,'interruption','STOP JEU · rencontre suspendue')",
        [randomUUID(), id, a.id]
      )
    }
    return eventUrl(id)
  }
  if (op === 'soumettre-mission') {
    const model = uuid(f.modele),
      guest = uuid(f.destinataire)
    requireThat(
      (host || v.power('atelier')) &&
        (await accepted(db, id, guest)) &&
        (await member(db, guest)) &&
        (await one(
          db,
          `SELECT FROM gn_templates t WHERE t.id=$1 AND (t.autonomous OR EXISTS(SELECT FROM gn_template_events x WHERE x.model=t.id AND x.event=$2))`,
          [model, id]
        )),
      'mission',
      'Choisissez un modèle confié et un participant confirmé.'
    )
    await db.query(
      'INSERT INTO gn_missions(id,event,model,applicant,proposal,guest) VALUES($1,$2,$3,$4,$5,$6)',
      [randomUUID(), id, model, a.id, field(f, 'texte', 1400), guest]
    )
    await notify(db, guest, 'Une proposition de mission vous attend dans votre carnet de rencontre.')
    return eventUrl(id, 'missions')
  }
  const m = await missionRecord(db, uuid(f.mission))
  requireThat(m && m.event === id, 'mission', 'Mission indisponible.')
  const ref = Boolean(await refRole(db, m.id, a.id))
  if (op === 'consentir-mission') {
    requireThat(
      m.guest === a.id && !['reconnue', 'retirée', 'refusée'].includes(m.state),
      'consentement',
      'Cette décision appartient au participant.'
    )
    if (f.choix === 'retirer') {
      await db.query(
        "UPDATE gn_missions SET consent=false,state='retirée',revision=revision+1 WHERE id=$1",
        [m.id]
      )
      await db.query("UPDATE gn_windows SET state='close' WHERE mission=$1", [m.id])
    } else {
      requireThat(
        f.choix === 'oui' && m.state === 'soumise',
        'consentement',
        'Vérifiez la version de la proposition.'
      )
      version(f.version, m.revision)
      await db.query('UPDATE gn_missions SET consent=true WHERE id=$1', [m.id])
    }
  } else if (op === 'réviser-mission') {
    requireThat(
      m.applicant === a.id && ['soumise', 'prévalidée'].includes(m.state),
      'mandat',
      'Ce dossier est clos.'
    )
    version(f.version, m.revision)
    await db.query(
      "UPDATE gn_missions SET proposal=$2,consent=false,state='soumise',checked_version=NULL,revision=revision+1 WHERE id=$1",
      [m.id, field(f, 'texte', 1400)]
    )
    await db.query('UPDATE gn_referees SET active=false WHERE mission=$1', [m.id])
  } else if (op === 'ouvrir-mission' || op === 'rapporter') {
    await activeMission(db, v, m)
    requireThat(
      ref && a.id === m.referee && m.guest !== a.id,
      'arbitre',
      'Le référent désigné doit valider cette étape.'
    )
    if (op === 'ouvrir-mission') {
      requireThat(m.state === 'prévalidée', 'mission', 'La mission doit être prévalidée.')
      await db.query("UPDATE gn_missions SET state='ouverte' WHERE id=$1", [m.id])
    } else {
      requireThat(
        m.state === 'ouverte' &&
          !(await one(db, "SELECT FROM gn_windows WHERE mission=$1 AND state<>'close'", [m.id])),
        'rapport',
        'Clôturez les phases avant le rapport.'
      )
      await db.query("UPDATE gn_missions SET state='soumise au greffe',report=$2 WHERE id=$1", [
        m.id,
        field(f, 'texte', 1600),
      ])
    }
  } else if (op === 'phase' || op === 'constat') {
    requireThat(m.state === 'ouverte' && ref, 'arbitre', 'Un arbitre mandaté doit intervenir.')
    await activeMission(db, v, m)
    const w = await one(
      db,
      'SELECT *,now()>=starts_at AND now()<ends_at AS intime FROM gn_windows WHERE id=$1 AND mission=$2',
      [uuid(f.phase), m.id]
    )
    requireThat(w, 'phase', 'Phase indisponible.')
    if (op === 'phase') {
      const close = f.choix === 'clore'
      requireThat(
        close
          ? w.state === 'ouverte' || w.state === 'suspendue'
          : f.choix === 'ouvrir' && w.intime && ['prévue', 'suspendue'].includes(w.state),
        'phase',
        'Cette phase ne peut pas changer d’état.'
      )
      await db.query('UPDATE gn_windows SET state=$2 WHERE id=$1', [w.id, close ? 'close' : 'ouverte'])
    } else {
      const goal = uuid(f.objectif)
      requireThat(
        w.state === 'ouverte' &&
          w.intime &&
          ['Azur', 'Or', 'aucune'].includes(f.camp) &&
          (await one(db, 'SELECT FROM gn_goals WHERE mission=$1 AND id=$2', [m.id, goal])),
        'objectif',
        'Ce constat nécessite une phase ouverte.'
      )
      requireThat(
        !(await one(db, 'SELECT FROM gn_findings WHERE period=$1 AND goal=$2 AND referee=$3', [
          w.id,
          goal,
          a.id,
        ])),
        'constat',
        'Le constat de cet arbitre est déjà consigné.'
      )
      await db.query('INSERT INTO gn_findings VALUES($1,$2,$3,$4,$5)', [
        w.id,
        goal,
        a.id,
        f.camp,
        field(f, 'preuve', 900),
      ])
    }
  } else return
  return eventUrl(id, 'missions')
}
export async function missionOffice(db: Db, a: Actor, f: Fields) {
  await permit(db, a, 'régie')
  requireThat(await economyTest(db), 'campagne', 'Cette régie est réservée à l’essai.')
  const op = f.operation
  if (op === 'modèle') {
    const lead = f.piste ? uuid(f.piste) : null
    requireThat(
      !lead || (await one(db, 'SELECT FROM pro_leads WHERE id=$1', [lead])),
      'piste',
      'Choisissez une piste préparée.'
    )
    const model = randomUUID()
    await db.query(
      'INSERT INTO gn_templates(id,title,brief,proof,source,kind,lead,registrar,autonomous) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [
        model,
        field(f, 'titre', 140),
        field(f, 'texte', 1400),
        field(f, 'preuve', 800),
        field(f, 'source', 300),
        lead ? 'indice' : 'constat',
        lead,
        a.id,
        f.diffusion === 'catalogue',
      ]
    )
    await planEffect(db, model, f)
    if (f.rencontre)
      await db.query('INSERT INTO gn_template_events VALUES($1,$2)', [model, uuid(f.rencontre)])
    requireThat(
      f.rencontre || f.diffusion === 'catalogue',
      'modèle',
      'Choisissez une rencontre ou le catalogue.'
    )
    await audit(db, a.id, 'rencontre.modèle', model)
    return fieldOffice
  }
  const id = uuid(f.rencontre),
    e = await eventRecord(db, id)
  requireThat(e, 'rencontre', 'Rencontre introuvable.')
  if (op === 'traiter-incident') {
    requireThat(
      await one(
        db,
        'UPDATE gn_incidents SET closed_by=$2,handling=$3 WHERE id=$1 AND event=$4 AND closed_by IS NULL RETURNING id',
        [uuid(f.dossier), a.id, field(f, 'suite', 1000), id]
      ),
      'incident',
      'Signalement indisponible.'
    )
  } else if (op === 'reprendre') {
    requireThat(
      e.paused && e.state === 'publié' && e.current,
      'reprise',
      'Cette rencontre ne peut pas reprendre.'
    )
    const reason = field(f, 'motif', 400)
    await db.query('UPDATE gn_events SET paused=false WHERE event=$1', [id])
    await db.query(
      `UPDATE gn_windows w SET ends_at=greatest(w.ends_at,least(m.until_at,$2::timestamptz,w.ends_at+(now()-w.paused_at))),paused_at=NULL FROM gn_missions m WHERE m.id=w.mission AND m.event=$1 AND w.state='suspendue' AND w.paused_at IS NOT NULL`,
      [id, e.ends_at]
    )
    await db.query(
      "INSERT INTO gn_messages(id,event,author,kind,body) VALUES($1,$2,$3,'interruption','Reprise autorisée par la régie')",
      [randomUUID(), id, a.id]
    )
    await audit(db, a.id, 'rencontre.reprise', id, reason)
  } else if (op === 'objet-enregistré') {
    const item = await one(db, 'SELECT * FROM pro_relics WHERE id=$1', [uuid(f.objet)])
    requireThat(
      item && e.current && ['brouillon', 'publié'].includes(e.state),
      'objet',
      'Objet ou rencontre indisponible.'
    )
    const prop = randomUUID(),
      card = randomUUID(),
      owner = await member(db, e.host)
    requireThat(owner, 'hôte', 'Hôte indisponible.')
    await db.query('INSERT INTO pro_cards(id,owner,title,brief,source) VALUES($1,$2,$3,$4,$5)', [
      card,
      owner.person,
      item.name,
      field(f, 'texte', 1000),
      item.origin,
    ])
    await db.query("INSERT INTO gn_props(id,event,code,level,object_id) VALUES($1,$2,$3,'C',$4)", [
      prop,
      id,
      randomBytes(8).toString('hex').slice(0, 10).toUpperCase(),
      item.id,
    ])
    await db.query('INSERT INTO gn_editions(prop,version,card) VALUES($1,1,$2)', [prop, card])
    await audit(db, a.id, 'rencontre.objet', prop)
  } else {
    const m = await missionRecord(db, uuid(f.mission))
    requireThat(m && m.event === id, 'mission', 'Mission indisponible.')
    version(f.version, m.revision)
    if (op === 'rectifier-acte') await correctFact(db, a, m, f)
    else if (op === 'refuser') {
      requireThat(
        ['soumise', 'prévalidée', 'soumise au greffe'].includes(m.state),
        'mission',
        'Ce dossier est clos.'
      )
      await db.query("UPDATE gn_missions SET state='refusée',verification=$2 WHERE id=$1", [
        m.id,
        field(f, 'motif', 900),
      ])
    } else if (op === 'prévalider') {
      const ref = uuid(f.arbitre),
        n = await openForOrders(db, Number(f.cycle))
      requireThat(
        !(await one(db, 'SELECT FROM gn_effect_plans WHERE model=$1 AND cycle<>$2', [m.model, n])),
        'cycle',
        'Ce modèle a été publié pour un autre cycle.'
      )
      requireThat(
        e.state === 'publié' &&
          e.current &&
          m.state === 'soumise' &&
          m.consent &&
          ref !== m.guest &&
          ref !== m.applicant &&
          ref !== a.id &&
          a.id !== m.guest &&
          a.id !== m.applicant &&
          (await member(db, ref)) &&
          (await accepted(db, id, ref)) &&
          (await accepted(db, id, m.guest)),
        'mandat',
        'Un participant consentant et un arbitre indépendant confirmé sont nécessaires.'
      )
      await db.query(
        "UPDATE gn_missions SET referee=$2,official=$3,checked_version=revision,until_at=$4,state='prévalidée',cycle=$5,report_until=(SELECT ends FROM eco_cycles WHERE number=$5) WHERE id=$1",
        [m.id, ref, a.id, e.ends_at, n]
      )
      await db.query(
        'INSERT INTO gn_referees VALUES($1,$2,true) ON CONFLICT(mission,account) DO UPDATE SET active=true',
        [m.id, ref]
      )
    } else if (op === 'arbitre') {
      const ref = uuid(f.arbitre)
      requireThat(
        m.state === 'prévalidée' &&
          m.referee !== ref &&
          ref !== m.guest &&
          ref !== m.applicant &&
          ref !== a.id &&
          (await accepted(db, id, ref)) &&
          (await member(db, ref)),
        'arbitre',
        'Choisissez un arbitre indépendant confirmé.'
      )
      await db.query(
        'INSERT INTO gn_referees VALUES($1,$2,$3) ON CONFLICT(mission,account) DO UPDATE SET active=EXCLUDED.active',
        [m.id, ref, f.choix === 'oui']
      )
    } else if (op === 'exercice') {
      requireThat(
        m.state === 'prévalidée' && e.current && m.consent,
        'exercice',
        'Une mission prévalidée est nécessaire.'
      )
      const start = await instant(db, f.debut),
        end = await instant(db, f.fin)
      requireThat(
        start >= e.starts_at && end <= e.ends_at && end > start,
        'horaire',
        'La phase doit se tenir pendant la rencontre.'
      )
      await db.query(
        'INSERT INTO gn_windows(id,mission,label,starts_at,ends_at) VALUES($1,$2,$3,$4,$5)',
        [randomUUID(), m.id, field(f, 'phase_titre', 100), start, end]
      )
      await db.query('INSERT INTO gn_goals VALUES($1,$2,$3,$4)', [
        randomUUID(),
        m.id,
        field(f, 'objectif_titre', 140),
        field(f, 'critere', 500),
      ])
    } else if (op === 'arbitrer') {
      const period = uuid(f.phase),
        goal = uuid(f.objectif),
        why = field(f, 'motif', 900)
      requireThat(
        !e.paused &&
          m.consent &&
          ['ouverte', 'soumise au greffe'].includes(m.state) &&
          a.id !== m.guest &&
          !(await refRole(db, m.id, a.id)) &&
          ['Azur', 'Or', 'aucune'].includes(f.camp) &&
          (await one(
            db,
            `SELECT FROM gn_windows w JOIN gn_goals g ON g.mission=w.mission WHERE w.id=$1 AND w.mission=$2 AND w.state='close' AND g.id=$3 AND EXISTS(SELECT FROM gn_findings WHERE period=w.id AND goal=g.id)`,
            [period, m.id, goal]
          )),
        'arbitrage',
        'Une phase close, un constat et un arbitre indépendant sont nécessaires.'
      )
      await openForOrders(db, m.cycle)
      const old = await one(db, 'SELECT * FROM gn_scores WHERE period=$1 AND goal=$2', [period, goal])
      version(f.score_version, old?.revision || 0)
      await db.query(
        `INSERT INTO gn_scores(period,goal,side,registrar,reason) VALUES($1,$2,$3,$4,$5) ON CONFLICT(period,goal) DO UPDATE SET side=EXCLUDED.side,registrar=EXCLUDED.registrar,reason=EXCLUDED.reason,revision=gn_scores.revision+1`,
        [period, goal, f.camp, a.id, why]
      )
      await audit(db, a.id, 'rencontre.arbitrage', period, why)
    } else if (op === 'reconnaître') {
      const evidence = field(f, 'preuve', 1200),
        p = await member(db, m.guest)
      requireThat(
        m.state === 'soumise au greffe' &&
          m.consent &&
          m.checked_version === m.revision &&
          !e.paused &&
          ['publié', 'clos'].includes(e.state) &&
          m.report_until > new Date() &&
          p &&
          a.id !== m.guest &&
          a.id !== m.applicant &&
          !(await refRole(db, m.id, a.id)) &&
          (await accepted(db, id, m.guest)),
        'reconnaissance',
        'Vérifiez le consentement, la validité et l’indépendance du greffe.'
      )
      await openForOrders(db, m.cycle)
      requireThat(
        !(await one(
          db,
          `SELECT FROM gn_findings f JOIN gn_windows w ON w.id=f.period WHERE w.mission=$1 AND NOT EXISTS(SELECT FROM gn_scores s WHERE s.period=f.period AND s.goal=f.goal)`,
          [m.id]
        )),
        'arbitrage',
        'Il reste un constat à arbitrer.'
      )
      requireThat(
        !(await one(db, 'SELECT FROM gn_facts WHERE model=$1 AND beneficiary=$2', [m.model, p.person])),
        'doublon',
        'Ce résultat est déjà reconnu pour ce personnage.'
      )
      await db.query(
        'INSERT INTO gn_facts(mission,model,beneficiary,evidence,registrar) VALUES($1,$2,$3,$4,$5)',
        [m.id, m.model, p.person, evidence, a.id]
      )
      await applyEffect(db, m)
      if (m.kind === 'indice')
        await db.query('INSERT INTO pro_lead_readers VALUES($1,$2) ON CONFLICT DO NOTHING', [
          m.lead,
          p.person,
        ])
      await db.query(
        "UPDATE gn_missions SET state='reconnue',applied_at=now(),verification=$2 WHERE id=$1",
        [m.id, evidence]
      )
      await notify(db, m.guest, 'Le greffe a reconnu le résultat de votre mission.')
    } else requireThat(false, 'commande', 'Commande de régie inconnue.')
    await audit(db, a.id, 'mission.' + op, m.id)
  }
  return fieldOffice + '?rencontre=' + id
}
