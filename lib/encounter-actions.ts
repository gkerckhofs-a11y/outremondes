import { createHash } from 'node:crypto'
import { field, one, requireThat, type Actor, type Db, type Fields } from './db'
import { economyTest } from './economy-ledger'
import { uuid } from './professional'
import { access, activeGuest, whole } from './encounter-access'
import { adoptEvent, createEvent, manageEvent } from './encounter-events'
import { court } from './encounter-court'
import { workshop } from './encounter-props'
import { missionOffice, missionPlayer } from './encounter-missions'
import { writtenCare } from './encounter-treatment'
import { scene } from './encounter-scenes'
import { eventUrl, fieldOffice } from './encounter-formats'
import { attestMeetingPresence, claimMeetingSeal, issueMeetingSeal, requestMeetingSeal, revokeMeetingSeal } from './aura-meetings'
export async function encounterAction(db: Db, a: Actor, f: Fields, staff = false) {
  requireThat(await economyTest(db), 'campagne', 'Cette rencontre appartient à l’essai privé.')
  const request = uuid(f.requete)
  const data = Object.entries(f)
    .filter(([k]) => !['requete', 'retour'].includes(k))
    .sort(([k], [l]) => k.localeCompare(l))
  const fingerprint = createHash('sha256')
    .update(JSON.stringify([staff, data]))
    .digest('hex')
  const seen = await one(db, 'SELECT * FROM gn_receipts WHERE actor=$1 AND request=$2', [a.id, request])
  if (seen) {
    requireThat(
      seen.fingerprint === fingerprint,
      'reprise',
      'Le contenu de cet envoi a changé. Rechargez la fiche.'
    )
    return String(seen.destination)
  }
  let dest: string | undefined
  if (staff) {
    if (f.operation === 'sceau-remettre') {
      const event = uuid(f.rencontre)
      await issueMeetingSeal(db, a, event, uuid(f.demande), whole(f.aura, 1, 100))
      dest = fieldOffice + '?rencontre=' + event
    } else if (f.operation==='sceau-attester') {
      const event=uuid(f.rencontre)
      await attestMeetingPresence(db,a,event,uuid(f.personne),field(f,'motif',1000))
      dest=fieldOffice+'?rencontre='+event
    } else dest = await missionOffice(db, a, f)
  }
  else {
    const p = await activeGuest(db, a)
    if (f.operation === 'nouvelle') dest = await createEvent(db, p, f)
    else if (f.operation === 'préparer') dest = await adoptEvent(db, p, f)
    else if (f.operation === 'résonance') {
      await claimMeetingSeal(db, a, f.sceau)
      dest = '/jeu/rencontres?sceau=' + encodeURIComponent(f.sceau)
    }
    else {
      const v = await access(db, p, uuid(f.rencontre))
      if (f.operation === 'sceau-demander') {
        await requestMeetingSeal(db, a, v.e.event, field(f, 'projet', 2000))
        dest = eventUrl(v.e.event) + '#qr-presence'
      } else if (f.operation === 'sceau-révoquer') {
        await revokeMeetingSeal(db, a, v.e.event)
        dest = eventUrl(v.e.event) + '#qr-presence'
      } else if (f.operation === 'dupliquer') {
        requireThat(v.host, 'hôte', 'Ce modèle appartient à son hôte.')
        dest = await createEvent(db, p, {
          ...f,
          format: v.e.kind,
          titre: 'Reprise · ' + v.e.title,
          texte: v.e.invitation,
          pratique: v.e.practical,
          lieu: v.e.public_place,
          portee: 'cartons',
          admission: v.e.admission,
          jauge: v.e.capacity?.toString() || '',
          acces: v.e.access_notes,
          contact: v.e.contact,
          frais: v.e.fees,
          signature: 'personnelle',
        })
      } else if (
        ['séquence', 'supprimer-séquence', 'entretien', 'réponse-entretien', 'placer'].includes(
          f.operation
        )
      )
        dest = await court(db, p, v, f)
      else if (
        [
          'scénario',
          'révéler',
          'support',
          'retirer-support',
          'transmettre-note',
          'proposer-rôle',
          'répondre-rôle',
          'approfondir',
          'retirer-lecture',
        ].includes(f.operation)
      )
        dest = await workshop(db, p, v, f)
      else if (['demander-soin', 'commencer-soin', 'confirmer-soin'].includes(f.operation))
        dest = await writtenCare(db, p, v, f)
      else if (
        ['proposer-scène', 'accepter-scène', 'quitter-scène', 'retour-scène'].includes(f.operation)
      )
        dest = await scene(db, p, v, f)
      else if (
        [
          'stop',
          'soumettre-mission',
          'consentir-mission',
          'réviser-mission',
          'ouvrir-mission',
          'rapporter',
          'rapport-papier',
          'phase',
          'constat',
        ].includes(f.operation)
      )
        dest = await missionPlayer(db, p, v, f)
      else dest = await manageEvent(db, p, v, f)
    }
  }
  requireThat(dest, 'opération', 'Opération de rencontre inconnue.')
  await db.query('INSERT INTO gn_receipts VALUES($1,$2,$3,$4)', [a.id, request, fingerprint, dest])
  return dest
}
