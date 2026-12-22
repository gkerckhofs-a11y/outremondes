import {canNegotiate} from '../lib/representation'
import {pool} from '../lib/db'
import {houseDuty,houseDuties} from '../lib/house-duties'
import {credentialHref,commandHref,warHref,dutyNominations,financeNominations,nominationHref,palaceRoot} from '../lib/palace-routes'
import {distributionDelegates} from '../lib/individual-distribution'
import {Area,Btn,Form,Panel,Select,type R} from './shared'
import {argentierDesk} from './individual-treasury'

export function ServiceDuties({home,members,titular,diplomat,military}:{military:{cycle:number;groups:number;assignments:{id:string;name:string;orbital:boolean;pending:boolean;officer?:{name:string}}[]}|null;home:string;members:R[];titular:boolean;diplomat:boolean}){
  const values={maison:home,operation:'registre-interne'}
  const free=members.filter(p=>!p.duty)
  return <Panel id="fonctions-service" title="Fonctions de service">
    <p>Chaque membre peut tenir une fonction de service, en plus de ses mandats. Plusieurs personnes peuvent se partager la même fonction. Elle ne donne aucun droit de signature.</p>
    <p>Le membre reçoit sa mission dans le <a href={palaceRoot+'#registre-maison'}>Registre</a> et peut la terminer. La direction peut la remplacer ou la retirer.</p>
    <details className="record"><summary>Découvrir les {houseDuties.length} fonctions</summary>
      {houseDuties.map(([key,title,job])=><p key={key}><strong>{title}</strong> · {job}</p>)}
    </details>
    <h3>{free.length} sur {members.length} sans fonction de service</h3>
    {[...free,...members.filter(p=>p.duty)].map(p=><details className="record" key={p.id}>
      <summary>{p.name||p.alias} · {houseDuty(p.duty)?.[1]||'Confier une fonction'}</summary>
      {diplomat&&canNegotiate({skills:p.skills})&&<p><a href={credentialHref(p.id)}>Diplomate · Délivrer une lettre de créance</a></p>}
      {titular&&p.skills.includes('COMMANDEMENT')&&<div>
        {military?.assignments.length?<details><summary>Proposer {p.name||p.alias} au commandement · Cycle {military.cycle}</summary>
          <ul>{military.assignments.map(g=><li key={g.id}><a href={commandHref(g.id,p.id)}>{g.orbital?'Amiral':'Général'} · {g.name}</a> · {g.pending?'À vérifier':g.officer?.name||'À pourvoir'}</li>)}</ul>
          <p>Vérifiez le commandement et la suppléance à l’État-major avant de confirmer.</p>
        </details>:<p>{!military?'Nominations militaires fermées.':military.groups?'Aucune formation sous mandat disponible.':'Aucune formation en station.'} <a href={warHref('etat-major')}>Voir l’État-major</a></p>}
      </div>}
      {p.duty&&<p>{houseDuty(p.duty)?.[2]}</p>}
      <Form action="maison-v54" back={dutyNominations} values={{...values,acte:'fonction',membre:p.id,precedente:p.duty_id||''}}>
        <Select name="fonction" label={p.duty?'Nouvelle fonction':'Fonction à confier'} required
          items={houseDuties.filter(([key])=>key!==p.duty).map(([id,title])=>[id,title])}/>
        <Btn>{p.duty?'Remplacer la fonction':'Confier la fonction'}</Btn>
      </Form>
      {p.duty_id&&<Form action="maison-v54" back={dutyNominations} values={{...values,acte:'annulé',id:p.duty_id}}>
        <Btn quiet>Retirer la fonction</Btn>
      </Form>}
    </details>)}
  </Panel>
}

type Delegate=Awaited<ReturnType<typeof distributionDelegates>>[number]
function Withdraw({d,cycle}:{d:Delegate;cycle:number}){
  return <details className="record"><summary>Révoquer la redistribution · {d.name}</summary>
    <Form action="distribution" back={financeNominations} values={{operation:'révoquer',cycle,personne:d.person}}>
      <Area name="motif" label="Motif du retrait" required max={500}/>
      <Btn quiet>Confirmer le retrait</Btn>
    </Form>
  </details>
}

export async function FinanceNominations({home,members,titular,enabled,cycle}:{
  home:string;members:R[];titular:boolean;enabled:boolean;cycle?:number
}){
  const brokers=members.filter(p=>p.profession==='BANQUIER_COURTIER'&&!p.leader)
  const delegates=titular&&cycle?(await distributionDelegates(pool(),home,cycle)).filter(d=>d.active):[]
  const inactive=delegates.filter(d=>!brokers.some(p=>p.id===d.person))
  return <Panel title="Finances de la Maison" id="finances-maison">
    <div className="gov-grid">
      <article className="gov-card"><h3>Intendant · Gestion du trésor</h3>
        <p>Le mandat permet de gérer les stocks, les achats et les projets. Une vente exige aussi Négoce. Le métier seul ne permet pas de signer.</p>
        <p>Le conseiller peut consulter les comptes. Le titulaire et l’administration disposent déjà de la gestion.</p>
        <a href={nominationHref({role:'intendance'})}>Nommer un Intendant</a>
        {members.some(m=>!m.leader&&m.roles.includes('intendance'))&&<a href={nominationHref({role:'intendance',remove:true})}>Retirer le mandat d’intendance</a>}
      </article>
      <article className="gov-card"><h3>Argentier · Deux délégations</h3>
        <p>Le mandat fiscal permet de fixer les forfaits féodaux dans les limites des hommages. La redistribution permet de verser des crédits aux membres avec un plafond par cycle.</p>
        <p>Ces délégations sont indépendantes. Elles ne donnent pas la gestion générale du trésor.</p>
        {enabled&&<p><a href="/jeu/fiscalite">Fiscalité</a> · <a href={argentierDesk}>Bureau de l’Argentier</a></p>}
      </article>
    </div>
    {!titular?<p>Seul le titulaire peut déléguer la fiscalité et la redistribution.</p>:!enabled?<p>Les opérations financières sont fermées.</p>:<>
      {members.filter(p=>p.roles.includes('fiscalité')&&!brokers.includes(p)).map(p=>
        <Form key={p.id} action="fiscalité" back={financeNominations} values={{operation:'mandat',person:p.id,mode:'retirer'}}>
          <p>{p.name||p.alias} · Mandat fiscal direct conservé après changement de fonction. Son retrait ne modifie pas les droits du titre.</p>
          <Btn quiet>Retirer le mandat fiscal</Btn>
        </Form>)}
      {!brokers.length&&<p>Aucun autre membre actif n’exerce le métier d’Argentier.</p>}
      {brokers.map(p=>{
        const d=delegates.find(x=>x.person===p.id)
        const direct=p.roles.includes('fiscalité')
        return <article className="record finance-broker" key={p.id}>
          <h3>{p.name||p.alias}</h3>
          <div className="gov-grid">
            <section className="gov-card"><strong>Fiscalité · {direct?'Mandat direct':p.administrator?'Par administration':'Non déléguée'}</strong>
              {p.administrator&&<small>Les droits fiscaux hérités restent actifs tant que ce membre est administrateur et Argentier.</small>}
              {(direct||!p.administrator)&&<Form action="fiscalité" back={financeNominations} values={{operation:'mandat',person:p.id,mode:direct?'retirer':'accorder'}}>
                <Btn quiet={direct}>{direct?'Retirer le mandat fiscal':'Accorder le mandat fiscal'}</Btn>
              </Form>}
            </section>
            <section className="gov-card"><strong>Redistribution · {cycle?'Cycle '+cycle:'Fermée'}</strong>
              {!cycle?<small>La délégation nécessite un cycle ouvert avec la redistribution activée.</small>:<>
                <p>{d?d.remaining+' C restants sur '+d.limit+' C · '+d.used+' C versés':'Aucune délégation active.'}</p>
                <details className="record"><summary>{d?'Modifier le plafond':'Déléguer les versements'}</summary>
                  <Form action="distribution" back={financeNominations} values={{operation:'déléguer',cycle,personne:p.id}}>
                    <label>Plafond par cycle en crédits<input type="number" name="plafond" min="1" step="1" max="2147483647" defaultValue={d?.limit} required/></label>
                    <small>Les crédits déjà versés ce cycle restent déduits du plafond.</small>
                    <Area name="motif" label="Motif du mandat" max={500} required/>
                    <Btn>Enregistrer le plafond</Btn>
                  </Form>
                </details>
                {d&&<Withdraw d={d} cycle={cycle}/>}
              </>}
            </section>
          </div>
        </article>
      })}
      {cycle&&inactive.length>0&&<><h3>Délégations à vérifier</h3>{inactive.map(d=><Withdraw key={d.person} d={d} cycle={cycle}/>)}</>}
    </>}
  </Panel>
}
