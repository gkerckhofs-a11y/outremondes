import { collectiveRendezvous } from '../lib/collective-missions'
import { ExpansionOfferOffice } from './collective-claims'
import { one, pool, rows } from '../lib/db'
import { collectiveEnabled } from '../lib/collective-expeditions'
import { Act, type Desk } from './professional-common'
import { Panel, Select, type R } from './shared'
export async function CollectiveMission({p,cycle,e}:{p:Desk['p'];cycle:Desk['cycle'];e:R}) {
  if(e.consent!=='accepté')return null
  const db=pool(), mission=(await rows(db,'SELECT f.name FROM collective_missions_v51 m JOIN fiefs f ON f.id=m.world WHERE expedition=$1',[e.id]))[0]
  if(!mission)return <p>Le scénario attend l’autorisation du greffe.</p>
  const log=await rows(db,'SELECT phase,result,choice_label FROM collective_log_v51 WHERE expedition=$1 ORDER BY phase',[e.id])
  const discovery=await one(db, `SELECT d.*,f.name FROM collective_discoveries_v51 d JOIN fiefs f ON f.id=d.world
    WHERE d.expedition=$1 AND d.recognized_at IS NOT NULL`,[e.id])
  const pauses=await rows(db,'SELECT person FROM collective_pauses_v51 WHERE expedition=$1 AND active',[e.id])
  const rendezvous=await collectiveRendezvous(db,e.id,p.id)
  const choices=e.state==='en route' ? await rows(db,`SELECT option,label FROM collective_scene_choices_v51
    WHERE expedition=$1 AND phase=$2 ORDER BY option`,[e.id,e.phase]) : []
  const ownPause=pauses.some(x=>x.person===p.id)
  return <section><p>Mission locale à {mission.name}. L’équipage et ses matières doivent être réunis sur place.</p>
    {rendezvous && <details className="record" open={e.state==='préparation'}>
      <summary>Rendez-vous · {mission.name}</summary>
      <ul>{rendezvous.members.map(member=><li key={member.person}>{member.name} · {member.status}</li>)}</ul>
      {rendezvous.travelHref && <p><a href={rendezvous.travelHref}>Préparer mon trajet par les voyages civils</a></p>}
    </details>}
    {log.map(l=><div key={l.phase}><h4>Rapport de la phase {l.phase}</h4>{l.choice_label && <p>Choix de l’équipage · {l.choice_label}</p>}<p>{l.result}</p></div>)}
    {discovery && <section>
      <h4>Découverte reconnue · {discovery.name}</h4>
      <p>{discovery.dossier}</p>
      <p>{discovery.published_at ? 'Notice publiée dans l’Atlas.' : discovery.publication_requested_at ? 'Publication demandée à la Régie.' : 'Dossier réservé à l’équipage.'}</p>
      {!discovery.published_at && !discovery.publication_requested_at && e.leader===p.id && <Act view="expeditions" op="collectif-demander-publication" row={e} label="Demander la publication de la notice">
        <p>{discovery.public_notice}</p>
        <label><input type="checkbox" name="accord" value="oui" required/>Je demande la publication de cette notice.</label>
      </Act>}
    </section>}
    {e.state==='en route' && <><p role="status">{pauses.length?'Mission en pause. Les réserves, contributions et rapports sont conservés.':'La mission peut poursuivre sa phase actuelle.'}</p>
      <Act view="expeditions" op={ownPause?'collectif-prêt':'collectif-pause'} row={e} label={ownPause?'Je suis prêt à reprendre':'Mettre la mission en pause'}/>
      {pauses.length>0 && <p>La reprise est possible lorsque chaque membre ayant demandé une pause confirme sa disponibilité. Aucun coût n’est ajouté.</p>}
    </>}
    {cycle?.trading && <>
      {e.state==='préparation' && e.leader===p.id && <Act view="expeditions" op="collectif-départ" row={e} values={{cycle:cycle.number}} label="Confirmer l’appareillage"><label><input type="checkbox" name="accord" value="oui" required/>Je confirme le départ et la consommation définitive des 8 points d’Aura réservés.</label></Act>}
      {e.state==='en route' && <><p>Phase {e.phase} sur 3.</p>
        {choices.length>0 && <ul aria-label="Choix de la phase">{choices.map(choice=><li key={choice.option}>{choice.label}</li>)}</ul>}{!pauses.length && <Act view="expeditions" op="collectif-contribuer-phase" row={e} values={{cycle:cycle.number}} label="Apporter ma contribution"><Select name="competence" label="Compétence mobilisée" items={p.skills.filter(s=>['CARTOGRAPHIE','NAVIGATION','ANALYSE','RECHERCHE'].includes(s))} required/></Act>}
        {e.leader===p.id && <>{!pauses.length && <Act view="expeditions" op="collectif-confirmer-phase" row={e} values={{cycle:cycle.number}} label="Confirmer la phase · 2 crédits, 1 vivre et 1 alliage">
          {choices.length>0 && <Select name="choix" label="Choix de l’équipage" items={choices.map(choice=>[choice.option,choice.label])} required/>}
        </Act>}<Act view="expeditions" op="collectif-retour" row={e} values={{cycle:cycle.number}} label="Retour anticipé et libération des réserves inutilisées"/></>}
      </>}
    </>}
  </section>
}
export async function CollectiveMissionOffice() {
  const db=pool()
  if(!await collectiveEnabled(db))return null
  const projects=await rows(db,"SELECT e.id,e.title FROM collective_expeditions_v51 e WHERE state='préparation' AND NOT EXISTS(SELECT 1 FROM collective_missions_v51 m WHERE m.expedition=e.id) ORDER BY created_at")
  const worlds=await rows(db,'SELECT id,name FROM fiefs ORDER BY name')
  const targets=await rows(db,'SELECT id,name,system_name FROM fiefs WHERE NOT atlas_visible_v51(id) ORDER BY name')
  const discoveries=await rows(db,`SELECT d.*,e.title,f.name FROM collective_discoveries_v51 d
    JOIN collective_expeditions_v51 e ON e.id=d.expedition JOIN fiefs f ON f.id=d.world
    JOIN collective_log_v51 l ON l.expedition=e.id AND l.phase=3
    WHERE d.published_at IS NULL ORDER BY e.created_at`)
  return <><ExpansionOfferOffice/><Panel title="Missions collectives locales">
    {projects.map(e=><details className="record" key={e.id}>
      <summary>{e.title}</summary>
      <Act staff op="collectif-autoriser-mission" values={{id:e.id}} label="Autoriser cette mission locale">
        <Select name="monde" label="Lieu de mission" items={worlds.map(w=>[w.id,w.name])} required/>
        <label>Référence du scénario<input name="source" maxLength={300} required/></label>
        <details className="record"><summary>Préparer des choix de scène</summary>
          {[1,2,3].map(phase=><fieldset key={phase}><legend>Phase {phase}</legend>
            {['a','b'].map(option=><div key={option}>
              <label>Choix {option.toUpperCase()}<input name={'choix_'+phase+'_'+option} maxLength={180}/></label>
              <label>Issue à révéler après décision<textarea name={'issue_'+phase+'_'+option} maxLength={1200}/></label>
            </div>)}
          </fieldset>)}
        </details>
        {targets.length>0 && <fieldset><legend>Dossier de découverte (facultatif)</legend>
          <Select name="cible" label="Cible cachée" items={targets.map(w=>[w.id,w.name+' · '+w.system_name])}/>
          <Select name="type_decouverte" label="Type de découverte" items={[['monde','Monde'],['système','Système']]} empty={null}/>
          <label>Dossier privé<textarea name="dossier" maxLength={4000}/></label>
          <label>Notice proposée pour l’Atlas<textarea name="notice" maxLength={1000}/></label>
        </fieldset>}
      </Act>
    </details>)}
    {discoveries.map(d=><details className="record" key={d.expedition}>
      <summary>{d.title} · {d.name}</summary>
      <p>{d.dossier}</p>
      <p>Notice proposée pour l’Atlas</p><p>{d.public_notice}</p>
      {!d.recognized_at && <Act staff op="collectif-reconnaître-découverte" values={{id:d.expedition}} label="Reconnaître la découverte">
        <label>Référence de la relecture des Sciences<input name="sciences" maxLength={500} required/></label>
        <label>Référence de l’avis des Passeurs<input name="passeurs" maxLength={500} required/></label>
      </Act>}
      {d.recognized_at && (d.publication_requested_at ?
        <Act staff op="collectif-publier-découverte" values={{id:d.expedition}} label="Publier la notice dans l’Atlas"/> :
        <p>Découverte reconnue. Le chef peut demander la publication.</p>)}
    </details>)}
  </Panel></>
}
