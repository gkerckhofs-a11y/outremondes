import { collectiveRendezvous } from '../lib/collective-missions'
import { ExpansionOfferOffice } from './collective-claims'
import { one, pool, rows } from '../lib/db'
import { collectiveEnabled } from '../lib/collective-expeditions'
import { Act, type Desk } from './professional-common'
import { Panel, Select, type R } from './shared'
export async function CollectiveMission({p,cycle,e}:{p:Desk['p'];cycle:Desk['cycle'];e:R}) {
  if(e.consent!=='accepté')return null
  const db=pool(), mission=(await rows(db,'SELECT f.name FROM collective_missions_v51 m JOIN fiefs f ON f.id=m.world WHERE expedition=$1',[e.id]))[0]
  if(!mission)return <p>Le greffe n’a pas encore autorisé le départ de cette expédition.</p>
  const log=await rows(db,'SELECT phase,result,choice_label FROM collective_log_v51 WHERE expedition=$1 ORDER BY phase',[e.id])
  const discovery=await one(db, `SELECT d.*,f.name FROM collective_discoveries_v51 d JOIN fiefs f ON f.id=d.world
    WHERE d.expedition=$1 AND d.recognized_at IS NOT NULL`,[e.id])
  const extras=await rows(db,`SELECT kind,description FROM collective_additional_discoveries_v51
    WHERE expedition=$1 AND recognized_at IS NOT NULL ORDER BY kind`,[e.id])
  const resolution=await one(db,'SELECT points,winning_kind FROM collective_discovery_resolutions_v51 WHERE expedition=$1',[e.id])
  const pauses=await rows(db,'SELECT person FROM collective_pauses_v51 WHERE expedition=$1 AND active',[e.id])
  const rendezvous=await collectiveRendezvous(db,e.id,p.id)
  const choices=e.state==='en route' ? await rows(db,`SELECT option,label FROM collective_scene_choices_v51
    WHERE expedition=$1 AND phase=$2 ORDER BY option`,[e.id,e.phase]) : []
  const ownPause=pauses.some(x=>x.person===p.id)
  return <section><p>Pour cette mission, l’équipage et ses ressources matérielles doivent être réunis à {mission.name}.</p>
    {rendezvous && <details className="record" open={e.state==='préparation'}>
      <summary>Rendez-vous · {mission.name}</summary>
      <ul>{rendezvous.members.map(member=><li key={member.person}>{member.name} · {member.status}</li>)}</ul>
      {rendezvous.travelHref && <p><a href={rendezvous.travelHref}>Préparer mon voyage</a></p>}
    </details>}
    {log.map(l=><div key={l.phase}><h4>Rapport de la phase {l.phase}</h4>{l.choice_label && <p>Choix de l’équipage · {l.choice_label}</p>}<p>{l.result}</p></div>)}
    {discovery && <section>
      <h4>Découverte reconnue · {discovery.name}</h4>
      <p>{discovery.dossier}</p>
      <p>{discovery.published_at ? 'Notice publiée dans l’Atlas.' : discovery.publication_requested_at ? 'Publication demandée. La notice reste réservée à l’équipage.' : 'Dossier réservé à l’équipage.'}</p>
      {!discovery.published_at && !discovery.publication_requested_at && e.leader===p.id && <Act view="expeditions" op="collectif-demander-publication" row={e} label="Demander la publication de la notice">
        <p>{discovery.public_notice}</p>
        <label><input type="checkbox" name="accord" value="oui" required/>Je demande la publication de cette notice.</label>
      </Act>}
    </section>}
    {extras.map(x=><section key={x.kind}><h4>{x.kind==='passage'?'Passage reconnu':'Objet remarquable reconnu'}</h4>
      <p>{x.description}</p><p>Dossier réservé à l’équipage.</p></section>)}
    {resolution && resolution.points>0 && <p>Prime de découverte pour l’équipage · {resolution.points} points d’Aura ({resolution.winning_kind}).</p>}
    {e.state==='en route' && <><p role="status">{pauses.length?'Mission en pause. Les réserves, contributions et rapports sont conservés.':'L’équipage peut poursuivre la mission.'}</p>
      <Act view="expeditions" op={ownPause?'collectif-prêt':'collectif-pause'} row={e} label={ownPause?'Je suis prêt à reprendre':'Mettre la mission en pause'}/>
      {pauses.length>0 && <p>L’expédition reprendra sans frais dès que tous les membres qui ont demandé une pause auront confirmé leur disponibilité.</p>}
    </>}
    {cycle?.trading && <>
      {e.state==='préparation' && e.leader===p.id && <Act view="expeditions" op="collectif-départ" row={e} values={{cycle:cycle.number}} label="Confirmer l’appareillage"><label><input type="checkbox" name="accord" value="oui" required/>Je confirme le départ et la consommation définitive des 8 points d’Aura réservés.</label></Act>}
      {e.state==='en route' && <><p>Phase {e.phase} sur 3.</p>
        {choices.length>0 && <ul aria-label="Choix de la phase">{choices.map(choice=><li key={choice.option}>{choice.label}</li>)}</ul>}{!pauses.length && <Act view="expeditions" op="collectif-contribuer-phase" row={e} values={{cycle:cycle.number}} label="Apporter ma contribution"><Select name="competence" label="Compétence mobilisée" items={p.skills.filter(s=>['CARTOGRAPHIE','NAVIGATION','ANALYSE','RECHERCHE'].includes(s))} required/></Act>}
        {e.leader===p.id && <>{!pauses.length && <Act view="expeditions" op="collectif-confirmer-phase" row={e} values={{cycle:cycle.number}} label="Confirmer la phase · 2 crédits, 1 unité de vivres et 1 d’alliage">
          {choices.length>0 && <Select name="choix" label="Choix de l’équipage" items={choices.map(choice=>[choice.option,choice.label])} required/>}
        </Act>}<Act view="expeditions" op="collectif-retour" row={e} values={{cycle:cycle.number}} label="Rentrer plus tôt et libérer les réserves inutilisées"/></>}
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
  const places=await rows(db,'SELECT id,name,system_name FROM fiefs ORDER BY name,id')
  const policies=await rows(db,"SELECT code FROM aura_action_policies WHERE enabled AND code IN ('premier-passage','premier-objet-remarquable')")
  const discoveries=await rows(db,`SELECT e.id AS expedition,e.title,d.world,d.kind,d.dossier,d.public_notice,d.recognized_at,d.publication_requested_at,f.name,
    r.expedition IS NOT NULL AS resolved,r.points
    FROM collective_expeditions_v51 e JOIN collective_log_v51 l ON l.expedition=e.id AND l.phase=3
    LEFT JOIN collective_discoveries_v51 d ON d.expedition=e.id LEFT JOIN fiefs f ON f.id=d.world
    LEFT JOIN collective_discovery_resolutions_v51 r ON r.expedition=e.id
    WHERE (d.expedition IS NOT NULL OR EXISTS(SELECT FROM collective_additional_discoveries_v51 x WHERE x.expedition=e.id))
      AND d.published_at IS NULL ORDER BY e.created_at`)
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
        {policies.some(p=>p.code==='premier-passage') && <fieldset><legend>Nouveau passage facultatif</legend>
          {['a','b'].map((side,i)=><Select key={side} name={'passage_'+side} label={'Lieu '+(i+1)} items={places.map(w=>[w.id,w.name+' · '+w.system_name])}/>)}
          <label>Dossier privé du passage<textarea name="passage_dossier" maxLength={4000}/></label>
        </fieldset>}
        {policies.some(p=>p.code==='premier-objet-remarquable') && <fieldset><legend>Objet remarquable facultatif</legend>
          <label>Référence unique de l’objet au registre<input name="objet_reference" maxLength={160}/></label>
          <label>Dossier privé de l’objet<textarea name="objet_dossier" maxLength={4000}/></label>
        </fieldset>}
      </Act>
    </details>)}
    {await Promise.all(discoveries.map(async d=>{
      const extras=await rows(db,`SELECT x.*,a.name AS start,b.name AS destination FROM collective_additional_discoveries_v51 x
        LEFT JOIN fiefs a ON a.id=x.endpoint_a LEFT JOIN fiefs b ON b.id=x.endpoint_b WHERE expedition=$1 ORDER BY kind`,[d.expedition])
      return <details className="record" key={d.expedition}>
        <summary>{d.title}{d.name && ' · '+d.name}</summary>
        {d.dossier && <><p>{d.dossier}</p><p>Notice proposée pour l’Atlas</p><p>{d.public_notice}</p></>}
        {extras.map(x=><div key={x.kind}><h4>{x.kind==='passage' ? x.start+' → '+x.destination : 'Objet · '+x.identity}</h4><p>{x.description}</p>
          {x.recognized_at&&<p>Preuve vérifiée · {x.proof}</p>}</div>)}
        {!d.resolved && !d.recognized_at && <Act staff op="collectif-reconnaître-découverte" values={{id:d.expedition}} label="Reconnaître les résultats et clore le dossier">
          {d.world && <fieldset><legend>{d.kind==='système'?'Nouveau système':'Planète'}</legend>
            {extras.length>0&&<label><input name="reconnaitre_monde" type="checkbox" value="oui"/> Reconnaître cette découverte</label>}
            <label>Référence de la relecture des Sciences<input name="sciences" maxLength={500} required={!extras.length}/></label>
            <label>Référence de l’avis des Passeurs<input name="passeurs" maxLength={500} required={!extras.length}/></label>
          </fieldset>}
          {extras.map(x=><fieldset key={x.kind}><legend>{x.kind==='passage'?'Passage':'Objet remarquable'}</legend>
            <label><input name={'reconnaitre_'+x.kind} type="checkbox" value="oui"/> Reconnaître cette découverte</label>
            {x.kind==='passage' ? <label><input name="trajet_reproductible" type="checkbox" value="oui"/> Trajet reproductible vérifié par les Passeurs</label> :
              <Select name="institution_objet" label="Institution qui atteste l’identité, la provenance et l’intérêt" items={[[ 'sciences','Sciences'],['archivistes','Archivistes']]}/>}
            <label>Référence et éléments de preuve<textarea name={'preuve_'+x.kind} rows={2} maxLength={1000}/></label>
          </fieldset>)}
          <p>Vérifiez tous les résultats du dossier avant de le clore. Une seule prime sera versée, au barème le plus élevé reconnu.</p>
        </Act>}
        {d.resolved && <p>Dossier clos · {d.points} points de prime totale.</p>}
        {d.recognized_at && (d.publication_requested_at ?
          <Act staff op="collectif-publier-découverte" values={{id:d.expedition}} label="Publier la notice dans l’Atlas"/> :
          <p>Découverte reconnue. Le chef peut demander la publication.</p>)}
      </details>
    }))}
  </Panel></>
}
