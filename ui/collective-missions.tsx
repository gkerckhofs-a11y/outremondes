import { pool, rows } from '../lib/db'
import { collectiveEnabled } from '../lib/collective-expeditions'
import { Act, type Desk } from './professional-common'
import { Panel, Select, type R } from './shared'
export async function CollectiveMission({p,cycle,e}:{p:Desk['p'];cycle:Desk['cycle'];e:R}) {
  if(e.consent!=='accepté')return null
  const db=pool(), mission=(await rows(db,'SELECT f.name FROM collective_missions_v51 m JOIN fiefs f ON f.id=m.world WHERE expedition=$1',[e.id]))[0]
  if(!mission)return <p>Le scénario attend l’autorisation du greffe.</p>
  const log=await rows(db,'SELECT phase,result FROM collective_log_v51 WHERE expedition=$1 ORDER BY phase',[e.id])
  const pauses=await rows(db,'SELECT person FROM collective_pauses_v51 WHERE expedition=$1 AND active',[e.id])
  const ownPause=pauses.some(x=>x.person===p.id)
  return <section><p>Mission locale à {mission.name}. L’équipage et ses matières doivent être réunis sur place.</p>
    {log.map(l=><div key={l.phase}><h4>Rapport de la phase {l.phase}</h4><p>{l.result}</p></div>)}
    {e.state==='en route' && <><p role="status">{pauses.length?'Mission en pause. Les réserves, contributions et rapports sont conservés.':'La mission peut poursuivre sa phase actuelle.'}</p>
      <Act view="expeditions" op={ownPause?'collectif-prêt':'collectif-pause'} row={e} label={ownPause?'Je suis prêt à reprendre':'Mettre la mission en pause'}/>
      {pauses.length>0 && <p>La reprise est possible lorsque chaque membre ayant demandé une pause confirme sa disponibilité. Aucun coût n’est ajouté.</p>}
    </>}
    {cycle?.trading && <>
      {e.state==='préparation' && e.leader===p.id && <Act view="expeditions" op="collectif-départ" row={e} values={{cycle:cycle.number}} label="Confirmer l’appareillage"><label><input type="checkbox" name="accord" value="oui" required/>Je confirme le départ et la consommation définitive des 8 points d’Aura réservés.</label></Act>}
      {e.state==='en route' && <><p>Phase {e.phase} sur 3.</p>{!pauses.length && <Act view="expeditions" op="collectif-contribuer-phase" row={e} values={{cycle:cycle.number}} label="Apporter ma contribution"><Select name="competence" label="Compétence mobilisée" items={p.skills.filter(s=>['CARTOGRAPHIE','NAVIGATION','ANALYSE','RECHERCHE'].includes(s))} required/></Act>}
        {e.leader===p.id && <>{!pauses.length && <Act view="expeditions" op="collectif-confirmer-phase" row={e} values={{cycle:cycle.number}} label="Confirmer la phase · 2 crédits, 1 vivre et 1 alliage"/>}<Act view="expeditions" op="collectif-retour" row={e} values={{cycle:cycle.number}} label="Retour anticipé et libération des réserves inutilisées"/></>}
      </>}
    </>}
  </section>
}
export async function CollectiveMissionOffice() {
  const db=pool()
  if(!await collectiveEnabled(db))return null
  const projects=await rows(db,"SELECT e.id,e.title FROM collective_expeditions_v51 e WHERE state='préparation' AND NOT EXISTS(SELECT 1 FROM collective_missions_v51 m WHERE m.expedition=e.id) ORDER BY created_at")
  const worlds=await rows(db,'SELECT id,name FROM fiefs ORDER BY name')
  return <Panel title="Missions collectives locales">{projects.map(e=><details className="record" key={e.id}><summary>{e.title}</summary><Act staff op="collectif-autoriser-mission" values={{id:e.id}} label="Autoriser cette mission locale"><Select name="monde" label="Lieu de mission" items={worlds.map(w=>[w.id,w.name])} required/><label>Référence du scénario<input name="source" maxLength={300} required/></label><p>Les trois révélations de la piste seront figées. Aucun déplacement interplanétaire ni découverte de planète ne sera créé par cette autorisation.</p></Act></details>)}</Panel>
}
