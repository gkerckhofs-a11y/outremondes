import { DiscoveryAlternatives } from './discovery-allocation'
import { discoveryRewardTotals } from '../lib/collective-discoveries'
import { claimsPath } from '../lib/palace-routes'
import { CollectiveMission } from './collective-missions'
import { CrewReplacement, ReplacementRecords } from './collective-replacements'
import { pool, rows } from '../lib/db'
import { randomUUID } from 'node:crypto'
import { authority } from '../lib/economy-ledger'
import { collectiveEnabled, collectiveProjects } from '../lib/collective-expeditions'
import { Act, type Desk } from './professional-common'
import { Panel, Select } from './shared'
export async function CollectiveDesk({a,p,cycle}: Desk) {
  const db=pool()
  if (!await collectiveEnabled(db)) return null
  const projects=await collectiveProjects(db,a)
  const manage=(await authority(db,a,p.house)).manage
  const depots=await rows(db,'SELECT id,name FROM fiefs WHERE holder=$1 AND controller=$1 ORDER BY name',[p.house])
  const leads=await rows(db,'SELECT l.id,l.title FROM pro_leads l JOIN pro_lead_readers r ON r.lead=l.id AND r.person=$1 ORDER BY l.title',[p.id])
  const contacts=await rows(db,`SELECT id,name,skills FROM pro_players q WHERE id<>$1 AND (published OR house=$2)
    AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.owner=$3 AND b.contact=q.account) OR (b.contact=$3 AND b.owner=q.account)) ORDER BY name,id`,[p.id,p.house,p.account])
  return <Panel title="Mes expéditions collectives"><p>Réunissez un équipage de deux à six personnes. Chacun doit accepter son rôle avant le départ. La préparation ne coûte aucun point d’Aura.</p>
    {cycle?.trading && p.profession==='EXPLORATEUR' && leads.length>0 && <details className="record"><summary>Préparer un voyage</summary><Act view="expeditions" op="collectif-créer" values={{cycle:cycle.number}} label="Créer le projet"><label>Nom du voyage<input name="titre" required minLength={3} maxLength={160}/></label><Select name="piste" label="Piste confiée" items={leads.map(l=>[l.id,l.title])} required/></Act></details>}
    <p>Les ambitions territoriales des Maisons relèvent du registre seigneurial. <a href={claimsPath}>Consulter les revendications de ma Maison</a>.</p>
    <ReplacementRecords p={p}/>
    {await Promise.all(projects.map(async e=>{
      const crew=e.consent==='accepté'?await rows(db,`SELECT c.person,c.role,c.consent,p.name,p.profession FROM collective_crew_v51 c JOIN pro_players p ON p.id=c.person WHERE c.expedition=$1 AND c.consent IN ('invité','accepté') ORDER BY p.name`,[e.id]):[]
      const replacementContacts = e.state==='en route' && e.leader===p.id
        ? await rows(db, 'SELECT person FROM collective_crew_v51 WHERE expedition=$1', [e.id])
        : []
      const lead=e.leader===p.id, preparing=e.state==='préparation'
      const rewardTotals = e.consent==='accepté' ? await discoveryRewardTotals(db,e.id) : []
      const rewardTotal = rewardTotals[0] ?? 15
      const shares=e.consent==='accepté'?await rows(db,'SELECT * FROM collective_reward_shares_v51 WHERE expedition=$1',[e.id]):[]
      const funding=e.consent==='accepté'?await rows(db,`SELECT asset,sum(units-spent)::int units FROM collective_funding_v51 f WHERE expedition=$1 AND state='réservé' AND (asset<>'I' OR EXISTS(SELECT 1 FROM aura_reservations r WHERE r.reference='collectif/'||f.id::text AND r.state='reserved')) GROUP BY asset ORDER BY asset`,[e.id]):[]
      return <article className="article" key={e.id}><h3>{e.title}</h3><p>Sous le commandement de {e.leader_name} · {e.state}</p><p>Votre rôle · {e.role} ({e.consent})</p>
        <CollectiveMission p={p} cycle={cycle} e={e}/>{crew.length>0 && <ul>{crew.map(c=><li key={c.person}>{c.name} · {c.role} · {c.consent}</li>)}</ul>}
        <CrewReplacement p={p} project={e} contacts={contacts.filter(contact =>
          !replacementContacts.some(member => member.person === contact.id) &&
          contact.skills.some((skill: string) => ['CARTOGRAPHIE','NAVIGATION','ANALYSE','RECHERCHE'].includes(skill)))
          .map(contact => [contact.id, contact.name])} crew={crew} shares={shares}/>
        {e.consent==='accepté' && <><p>Pour appareiller, réunissez 6 crédits, 3 unités de vivres, 3 d’alliages et 8 points d’Aura.</p><p>Réserves de l’expédition · {funding.map(x=>x.units+' '+x.asset).join(' · ')||'aucune'}.</p>
          {preparing && cycle?.trading && <details className="record"><summary>Contribuer au budget</summary><Act view="expeditions" op="collectif-financer" row={e} values={{cycle:cycle.number,contribution:randomUUID()}} label="Réserver ma contribution">
            <Select name="ressource" label="Ressource" items={['C','V','A','I'].map(x=>[x,({C:'Crédits',V:'Vivres',A:'Alliages',I:'Points d’Aura'})[x as 'C'|'V'|'A'|'I']])} required/>
            <label>Quantité<input name="quantite" type="number" min={1} max={8} required/></label>
            <Select name="compte" label="Origine des crédits et matières" items={manage?[['personnel','Ma bourse'],['maison','Ma Maison, selon mon mandat']]:[['personnel','Ma bourse']]} empty={null}/>
            <Select name="depot" label="Dépôt des vivres et alliages" items={depots.map(d=>[d.id,d.name])}/>
            <label><input name="accord" value="oui" type="checkbox" required/>Je réserve cette contribution. L’Aura provient toujours de mon Nexus personnel.</label>
          </Act><Act view="expeditions" op="collectif-retirer-fonds" row={e} label="Retirer mes contributions"/></details>}
        </>}
        {shares.length>0 && <><p>Si votre équipage est reconnu comme le premier à faire cette découverte, il se partagera {rewardTotal} points d’Aura selon cet accord.</p><ul>{shares.map(s=><li key={s.person}>{crew.find(c=>c.person===s.person)?.name ?? 'Part d’un ancien membre'} : {s.points} points · {s.signed_at?'accord signé':'accord attendu'}</li>)}</ul><DiscoveryAlternatives totals={rewardTotals} shares={shares.map(s=>({person:s.person,points:s.points,name:crew.find(c=>c.person===s.person)?.name??'Ancien membre'}))}/>{preparing && !shares.find(s=>s.person===p.id)?.signed_at && <Act view="expeditions" op="collectif-signer-partage" row={e} label="Signer le partage"><label><input type="checkbox" name="accord" value="oui" required/>J’accepte la répartition présentée.</label></Act>}</>}
        {preparing && e.consent==='invité' && <Act view="expeditions" op="collectif-répondre" row={e} label="Répondre"><Select name="choix" label="Votre décision" items={['accepté','refusé']} required/></Act>}
        {preparing && !lead && e.consent==='accepté' && <Act view="expeditions" op="collectif-répondre" row={e} values={{choix:'retiré'}} label="Retirer ma participation"/>}
        {preparing && e.proposed_leader===p.id && <Act view="expeditions" op="collectif-accepter-relève" row={e} label="Accepter de conduire l’expédition"/>}
        {preparing && lead && <>
          {crew.filter(c=>c.consent==='accepté').length>=2 && <details className="record"><summary>Proposer le partage de la prime</summary><Act view="expeditions" op="collectif-partage" row={e} label="Soumettre cette répartition">{crew.filter(c=>c.consent==='accepté').map(c=><label key={c.person}>{c.name}<input type="number" min={0} max={rewardTotal} required name={'part_'+c.person} defaultValue={shares.find(s=>s.person===c.person)?.points??0}/></label>)}<p>Total · {rewardTotal} points. Toute modification exige de nouvelles signatures.</p></Act></details>}
          {crew.length<6 && <details className="record"><summary>Inviter un membre</summary><Act view="expeditions" op="collectif-inviter" row={e} label="Proposer ce rôle"><Select name="personne" label="Personnage" items={contacts.map(c=>[c.id,c.name])} required/><label>Rôle proposé<input name="role" minLength={2} maxLength={80} required/></label></Act></details>}
          {crew.some(c=>c.person!==p.id && c.consent==='accepté' && c.profession==='EXPLORATEUR') && <Act view="expeditions" op="collectif-relève" row={e} label="Proposer une relève"><Select name="personne" label="Explorateur volontaire" items={crew.filter(c=>c.person!==p.id && c.consent==='accepté' && c.profession==='EXPLORATEUR').map(c=>[c.person,c.name])} required/></Act>}
          <details className="record"><summary>Annuler la préparation</summary><Act view="expeditions" op="collectif-annuler" row={e} label="Annuler ce projet"/></details>
        </>}
      </article>
    }))}
  </Panel>
}
