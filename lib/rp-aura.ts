import { auraEnabled } from './aura'
import { audit, field, notify, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { economyTest, personalAccount, post } from './economy-ledger'
import { uuid } from './professional'
import { rpAttestationVersion } from './rp-events'
import { accountLegalStatus } from './legal-access'

export const grantReasons = {
  'fait-armes':'Fait d’armes', service:'Service reconnu', contribution:'Contribution exceptionnelle', autre:'Autre attribution',
} as const
export const rpAuraOffice = '/regie/nexus?vue=attribution'

const recipients = `SELECT p.id,p.account,p.sheet->>'nom' name,h.name house,
    coalesce(b.total,0)::text AS aura
  FROM people p JOIN accounts a ON a.id=p.account JOIN houses h ON h.id=p.house
  JOIN rp_adult_attestations_v51 age ON age.account=a.id AND age.version=$1
  LEFT JOIN aura_wallets w ON w.person=p.id
  LEFT JOIN eco_balances b ON b.owner='personne:'||p.id::text AND b.resource='I' AND b.fief IS NULL
  WHERE p.state='actif' AND a.verified AND NOT a.suspended AND a.kind<>'npc' AND w.closed_at IS NULL`

export async function grantDirectory(db: Db, actor: Actor, term: string, person?: string) {
  await permit(db, actor, 'régie')
  return rows(db, recipients + " AND ($2::uuid IS NULL OR p.id=$2) AND ($3='' OR strpos(lower(p.sheet->>'nom'),lower($3))>0 OR strpos(lower(a.alias),lower($3))>0) ORDER BY name,p.id LIMIT 40",
    [rpAttestationVersion, person || null, term.trim().slice(0,120)])
}

async function ensureGrantReference(db: Db, person: string, reference: string) {
  if (!reference) return
  requireThat(!(await one(db, 'SELECT 1 FROM gn_events WHERE event::text=$1', [reference])),
    'aura_presence', 'Une présence se régularise dans le dossier de rencontre.')
  requireThat(!(await one(db, `SELECT 1 FROM rp_aura_grants_v51 WHERE person=$1 AND reference_key=$2 AND confirmed_at IS NOT NULL
    UNION ALL SELECT 1 FROM major_achievement_facts_v51 f JOIN major_achievement_awards_v51 a USING(kind,realization)
    WHERE f.person=$1 AND $2 IN (f.realization::text,f.result::text,lower(a.evidence))
    UNION ALL SELECT 1 FROM eco_operations o WHERE o.kind='aura-attribution' AND o.detail->>'person'=$1::text
      AND $2 IN (lower(o.detail->>'event'),lower(o.detail->>'reference')) LIMIT 1`, [person, reference])),
    'aura_référence', 'Cette référence a déjà été récompensée pour ce personnage.')
}

export async function rpGrantAction(db: Db, actor: Actor, f: Fields) {
  await permit(db, actor, 'régie')
  requireThat(await economyTest(db) && await auraEnabled(db), 'aura_inactive', 'L’Aura n’est pas encore ouverte en recette.')
  const id = uuid(f.demande)
  if (f.operation==='préparer') {
    const person = uuid(f.personne)
    const points = Number(f.points)
    requireThat(/^\d+$/.test(f.points) && Number.isSafeInteger(points) && points>=1 && points<=1_000_000,
      'aura_montant', 'Indiquez un nombre entier positif de points d’Aura.')
    requireThat(Object.hasOwn(grantReasons,f.motif), 'aura_motif', 'Choisissez un motif d’attribution.')
    const justification = field(f,'justification',1000)
    const reference = field(f,'reference',160,f.motif!=='autre')
    const referenceKey = reference.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ')
    const existing = await one(db,'SELECT * FROM rp_aura_grants_v51 WHERE id=$1',[id])
    if (existing) {
      requireThat(existing.agent===actor.id && existing.person===person && existing.points===points &&
        existing.reason===f.motif && existing.justification===justification && existing.reference===reference,
        'aura_référence', 'Cette demande existe avec un contenu différent.')
      return rpAuraOffice + '&dossier=' + id
    }
    requireThat(await one(db,recipients+' AND p.id=$2',[rpAttestationVersion,person]),'aura_personnage','Ce personnage ne peut pas recevoir d’Aura.')
    await ensureGrantReference(db,person,referenceKey)
    await db.query('INSERT INTO rp_aura_grants_v51(id,person,agent,points,reason,justification,reference,reference_key) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
      [id,person,actor.id,points,f.motif,justification,reference,referenceKey])
    return rpAuraOffice + '&dossier=' + id
  }
  requireThat(f.operation==='confirmer','aura_action','Action inconnue.')
  const grant = await one(db,'SELECT * FROM rp_aura_grants_v51 WHERE id=$1 AND agent=$2 FOR UPDATE',[id,actor.id])
  requireThat(grant,'aura_demande','Cette attribution est indisponible.')
  if (grant.confirmed_at) return rpAuraOffice + '&dossier=' + id
  const recipient = await one(db,recipients+' AND p.id=$2',[rpAttestationVersion,grant.person])
  requireThat(recipient,'aura_personnage','Ce personnage ne peut plus recevoir d’Aura.')
  requireThat(await accountLegalStatus(db,recipient.account)==='admis','majorité','Le compte du personnage doit être admissible au jeu en ligne.')
  await ensureGrantReference(db,grant.person,grant.reference_key)
  const label = grantReasons[grant.reason as keyof typeof grantReasons]
  await db.query('INSERT INTO aura_wallets(person) VALUES($1) ON CONFLICT DO NOTHING',[grant.person])
  await post(db,{id:'aura/attribution/régie/'+id,cycle:null,actor:actor.id,kind:'aura-attribution-régie',
    label:'Attribution de la Régie · '+label,detail:{person:grant.person,units:grant.points,reason:grant.reason,
      reference:grant.reference,rules:'V5.1.03-recette'}},
    [{asset:'I',units:grant.points,from:'source:aura',to:personalAccount(grant.person)}])
  await db.query('UPDATE rp_aura_grants_v51 SET confirmed_at=now() WHERE id=$1',[id])
  await audit(db,actor.id,'aura-attribution-régie',grant.person,id)
  await notify(db,recipient.account,'La Régie vous a attribué '+grant.points+' points d’Aura · '+label+'.')
  return rpAuraOffice + '&dossier=' + id
}
