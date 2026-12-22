import {pool,type Actor} from '../lib/db'
import {government} from '../lib/house-government'
import type {HouseMember} from '../lib/house-board'
import {houseAdministrationMandate,localFunctions,mandateGroups,type LocalMandate} from '../lib/house-mandates'
import {administrationHref,diplomaticCredentialsPath,governmentHref,warHref} from '../lib/palace-routes'
import {argentierDesk} from './individual-treasury'
import {HouseOrganigram,MemberPortrait} from './house-organigram'
import {Btn,Form,Page,Panel,Select} from './shared'

type Government=Awaited<ReturnType<typeof government>>

function Assignment({home,role,people,remove=false}:{home:string;role:LocalMandate;people:HouseMember[];remove?:boolean}){
  if(!people.length)return null
  return <details>
    <summary>{remove?'Révoquer':'Nommer'}</summary>
    <Form action="maison-v54" back={governmentHref+'#fonction-'+role}
      values={{maison:home,role,operation:'mandat',choix:remove?'retirer':'accorder'}}>
      <Select name="compte" label={localFunctions[role].title+' · '+(remove?'mandat à retirer':'membre à nommer')}
        items={people.map(p=>[p.account,p.name])} required/>
      {remove&&people.some(p=>p.effective.includes(houseAdministrationMandate))&&
        <small>Les droits hérités de l’administration resteront actifs.</small>}
      <Btn quiet={remove}>{remove?'Confirmer le retrait':'Confirmer la nomination'}</Btn>
    </Form>
  </details>
}

function Office({office,home,data}:{office:Government['offices'][number];home:string;data:Government}){
  const {role,direct,inherited,available}=office
  const canEdit=data.manager&&(role!=='hommage'||data.titular)
  const {task,title}=localFunctions[role]
  const state=direct.length?'direct':inherited.length?'included':'vacant'
  return <article className="gov-card" id={'fonction-'+role} aria-label={title}>
    <div className="gov-heading"><h3>{title}</h3>
      <span className={'gov-state '+state}>{direct.length?'Attribué':inherited.length?'Couvert':'À pourvoir'}</span>
    </div>
    <p>{task}</p>
    {direct.map(p=><MemberPortrait key={p.id} person={p}/>)}
    {inherited.length>0&&<small>Par l’administration · {inherited.map(p=>p.name).join(', ')}</small>}
    {canEdit?<div className="gov-actions">
      <Assignment home={home} role={role} people={available.filter(p=>!p.leader)}/>
      {!available.some(p=>!p.leader)&&<small>Aucun autre membre actif à nommer.</small>}
      <Assignment home={home} role={role} people={direct.filter(p=>!p.leader)} remove/>
    </div>:data.manager&&<small>Seul le titulaire peut déléguer les hommages.</small>}
  </article>
}

function SpecialOffices({data}:{data:Government}){
  const {military,fiscal,delegates,diplomats,titular}=data
  return <Panel title="Responsabilités spécialisées">
    <div className="gov-grid">
      <article className="gov-card"><h3>Argentier</h3>
        <p>Le métier seul ne donne pas les clés du trésor. Le titulaire délègue séparément la fiscalité et les versements.</p>
        {fiscal&&<><strong>Fiscalité</strong>
          {fiscal.map(p=><MemberPortrait key={p.id} person={p}/>)}
          {!fiscal.length&&<small>{data.argentiers.length?'Aucun mandat fiscal délégué.':'Aucun Argentier actif dans la Maison.'}</small>}
          <a href="/jeu/fiscalite">{titular&&data.argentiers.length?'Gérer le mandat fiscal':'Consulter la fiscalité'}</a></>}
        {delegates&&<><strong>Redistribution</strong>
          {delegates.map(p=><MemberPortrait key={p.id} person={p}/>)}
          {!delegates.length&&<small>Aucune délégation active pour un Argentier.</small>}
          <a href={argentierDesk}>Ouvrir le cabinet de l’Argentier</a></>}
      </article>
      <article className="gov-card"><h3>Général et Amiral</h3>
        <p>Le titulaire désigne les officiers et leurs suppléants par formation et par cycle. Compétence requise · Commandement.</p>
        {military&&<>
          <strong>Cycle {military.cycle}</strong>
          {military.assignments.map(g=><div key={g.id}>
            <strong>{g.name}</strong>
            {g.pending?<p>Commandement à vérifier à l’État-major.</p>:<>
              <p>{g.orbital?'Amiral':'Général'} · {g.officer?.name??'À pourvoir'}</p>
              <p>Suppléant · {g.deputy?.name??'Non désigné'}</p>
            </>}
          </div>)}
          {!military.assignments.length&&<small>{military.groups?'Aucune formation sous mandat disponible.':'Aucune formation en station.'}</small>}
        </>}
        {titular&&!military&&<small>Nominations fermées pour le moment.</small>}
        <a href={warHref('etat-major')}>Voir l’État-major</a>
        {titular&&<a href={warHref('recrutement')}>Recruter une armée ou une flotte</a>}
      </article>
      <article className="gov-card"><h3>Représentation diplomatique</h3>
        <p>Le titulaire ou un conseiller peut mandater un membre possédant Contrats ou Protocole pour négocier auprès d’une autre Maison.</p>
        {diplomats?.map(d=><p key={d.id}><strong>{d.name}</strong> · {d.partner}</p>)}
        {diplomats?.length===0&&<small>Aucune mission en vigueur.</small>}
        <a href={diplomaticCredentialsPath}>{diplomats?'Gérer les lettres de créance':'Consulter les lettres de créance'}</a>
      </article>
    </div>
  </Panel>
}

export async function HouseGovernment({a,home,name}:{a:Actor;home:string;name:string}){
  const data=await government(pool(),a,home)
  const {members,leader,administrators,casting,offices,manager}=data
  const vacant=offices.filter(o=>!o.direct.length&&!o.inherited.length)
  return <Page title="Gouvernement de la Maison" kicker={name}>
    <div className="house-government">
      <section className="gov-direction" aria-label="Direction de la Maison">
        <div><h2>Titulaire de la Maison</h2>
          {leader?<MemberPortrait person={leader}/>:<p>Aucun titulaire actif.</p>}
        </div>
        <div><h2>Administration</h2>
          {administrators.some(p=>p.leader)&&<p>Le titulaire assure aussi l’administration.</p>}
          {administrators.filter(p=>!p.leader).map(p=><MemberPortrait key={p.id} person={p}
            detail={p.roles.includes(houseAdministrationMandate)?'Désignation de la Régie':'Fondateur titulaire'}/>)}
          {!administrators.length&&<p>Aucun administrateur actif. La Régie peut en désigner un.</p>}
        </div>
      </section>
      <Panel title="Mandats internes">
        <p>{vacant.length?<><strong>À pourvoir</strong> · {vacant.map(o=>localFunctions[o.role].title).join(', ')}</>:
          <strong>Les cinq fonctions sont assurées.</strong>}</p>
        <p>« Couvert » signifie que l’administration peut exercer cette fonction. Une même charge peut être confiée à plusieurs membres.</p>
        {manager&&<p><a href={administrationHref('mandats')}>Gérer plusieurs mandats par membre</a></p>}
        {mandateGroups.map(group=><section key={group.title} className="gov-group" aria-label={group.title}>
          <div className="gov-label">{group.title}</div>
          <div className="gov-grid">{group.roles.map(role=><Office key={role} home={home} data={data} office={offices.find(o=>o.role===role)!}/>)}</div>
        </section>)}
        {casting&&<section className="gov-group"><h3>Casting de la Maison</h3>
          {casting.map(p=><MemberPortrait key={p.id} person={p}/>)}
          {!casting.length&&<p>La Régie peut désigner un responsable du casting.</p>}
          {casting.some(p=>p.account===a.id)&&<a href={administrationHref('recrutement')}>Ouvrir le recrutement</a>}
        </section>}
      </Panel>
      <SpecialOffices data={data}/>
      <HouseOrganigram members={members} government/>
    </div>
  </Page>
}
