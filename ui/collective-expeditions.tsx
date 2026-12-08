import { pool, rows } from '../lib/db'
import { collectiveEnabled, collectiveProjects } from '../lib/collective-expeditions'
import { Act, type Desk } from './professional-common'
import { Panel, Select } from './shared'
export async function CollectiveDesk({a,p,cycle}: Desk) {
  const db=pool()
  if (!await collectiveEnabled(db)) return null
  const projects=await collectiveProjects(db,a)
  const leads=await rows(db,'SELECT l.id,l.title FROM pro_leads l JOIN pro_lead_readers r ON r.lead=l.id AND r.person=$1 ORDER BY l.title',[p.id])
  const contacts=await rows(db,`SELECT id,name FROM pro_players q WHERE id<>$1 AND (published OR house=$2)
    AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.owner=$3 AND b.contact=q.account) OR (b.contact=$3 AND b.owner=q.account)) ORDER BY name,id`,[p.id,p.house,p.account])
  return <Panel title="Mes expéditions collectives"><p>Préparez un équipage de deux à six personnes. Chaque membre accepte son rôle. La préparation est gratuite en Aura. L’appareillage attend encore l’ouverture des scénarios et budgets.</p>
    {cycle?.trading && p.profession==='EXPLORATEUR' && leads.length>0 && <details className="record"><summary>Préparer un voyage</summary><Act view="expeditions" op="collectif-créer" values={{cycle:cycle.number}} label="Créer le projet"><label>Nom du voyage<input name="titre" required minLength={3} maxLength={160}/></label><Select name="piste" label="Piste confiée" items={leads.map(l=>[l.id,l.title])} required/></Act></details>}
    {await Promise.all(projects.map(async e=>{
      const crew=e.consent==='accepté'?await rows(db,`SELECT c.person,c.role,c.consent,p.name,p.profession FROM collective_crew_v51 c JOIN pro_players p ON p.id=c.person WHERE c.expedition=$1 AND c.consent IN ('invité','accepté') ORDER BY p.name`,[e.id]):[]
      const lead=e.leader===p.id, preparing=e.state==='préparation'
      const shares=e.consent==='accepté'?await rows(db,'SELECT * FROM collective_reward_shares_v51 WHERE expedition=$1',[e.id]):[]
      return <article className="article" key={e.id}><h3>{e.title}</h3><p>Chef : {e.leader_name} · {e.state} · votre rôle : {e.role} ({e.consent}).</p>
        {crew.length>0 && <ul>{crew.map(c=><li key={c.person}>{c.name} · {c.role} · {c.consent}</li>)}</ul>}
        {shares.length>0 && <><p>Partage proposé des 15 points d’Aura, uniquement si la première découverte est reconnue :</p><ul>{shares.map(s=><li key={s.person}>{crew.find(c=>c.person===s.person)?.name} : {s.points} points · {s.signed_at?'accord signé':'accord attendu'}</li>)}</ul>{preparing && !shares.find(s=>s.person===p.id)?.signed_at && <Act view="expeditions" op="collectif-signer-partage" row={e} label="Signer le partage"><label><input type="checkbox" name="accord" value="oui" required/>J’accepte la répartition présentée.</label></Act>}</>}
        {preparing && e.consent==='invité' && <Act view="expeditions" op="collectif-répondre" row={e} label="Répondre"><Select name="choix" label="Votre décision" items={['accepté','refusé']} required/></Act>}
        {preparing && !lead && e.consent==='accepté' && <Act view="expeditions" op="collectif-répondre" row={e} values={{choix:'retiré'}} label="Retirer ma participation"/>}
        {preparing && e.proposed_leader===p.id && <Act view="expeditions" op="collectif-accepter-relève" row={e} label="Accepter de conduire l’expédition"/>}
        {preparing && lead && <>
          {crew.filter(c=>c.consent==='accepté').length>=2 && <details className="record"><summary>Proposer le partage de la découverte</summary><Act view="expeditions" op="collectif-partage" row={e} label="Soumettre cette répartition">{crew.filter(c=>c.consent==='accepté').map(c=><label key={c.person}>{c.name}<input type="number" min={0} max={15} required name={'part_'+c.person} defaultValue={shares.find(s=>s.person===c.person)?.points??0}/></label>)}<p>Total : 15 points. Toute modification exige de nouvelles signatures.</p></Act></details>}
          {crew.length<6 && <details className="record"><summary>Inviter un membre</summary><Act view="expeditions" op="collectif-inviter" row={e} label="Proposer ce rôle"><Select name="personne" label="Personnage" items={contacts.map(c=>[c.id,c.name])} required/><label>Rôle proposé<input name="role" minLength={2} maxLength={80} required/></label></Act></details>}
          {crew.some(c=>c.person!==p.id && c.consent==='accepté' && c.profession==='EXPLORATEUR') && <Act view="expeditions" op="collectif-relève" row={e} label="Proposer une relève"><Select name="personne" label="Explorateur volontaire" items={crew.filter(c=>c.person!==p.id && c.consent==='accepté' && c.profession==='EXPLORATEUR').map(c=>[c.person,c.name])} required/></Act>}
          <details className="record"><summary>Annuler la préparation</summary><Act view="expeditions" op="collectif-annuler" row={e} label="Annuler ce projet"/></details>
        </>}
      </article>
    }))}
  </Panel>
}
