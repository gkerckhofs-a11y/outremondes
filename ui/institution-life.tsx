import {randomUUID} from 'node:crypto'
import {one,pool,type Actor} from '../lib/db'
import {activeRoster,adminSql,affiliations,archives,bodies,institutionPath,isGuild,registerPath} from '../lib/institution-life'
import {Area,Btn,Form,Input,Panel,Select} from './shared'


const date=new Intl.DateTimeFormat('fr-BE',{dateStyle:'long',timeZone:'Europe/Brussels'})
export async function Annals({id,manage=false}:{id:string;manage?:number|false}){
  const list=await archives(pool(),id)
  const back=registerPath(id)+'#archives'
  const values={institution:id,version:manage===false?0:manage}
  return <Panel title="Archives de l’institution" id="archives">
    {manage!==false&&<details className="record"><summary>Consigner une décision ou une publication</summary>
      <p>Ce texte sera visible par les joueurs actifs. Gardez les candidatures et les échanges privés confidentiels. Une publication ne confère aucun mandat.</p>
      <Form action="institution" back={back} values={{...values,archive:randomUUID()}}>
        <Select name="type" label="Nature du texte" items={['Décision','Publication']} required/>
        <Input name="titre" label="Titre" max={140} required/>
        <Area name="texte" label="Texte à publier" max={5000} required/>
        <Btn choice="publier">Publier dans les archives</Btn>
      </Form>
    </details>}
    {!list.length&&<p>Aucun acte publié à ce jour.</p>}
    {list.map(r=><details id={'acte-'+r.id} className="record" key={r.kind+r.id}>
      <summary>{date.format(r.created_at)} · {r.kind} · {r.title}{r.name?' · '+r.name:''}</summary>
      {r.body?<p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{r.body}</p>:<p>{r.name||'Identité non publiée'}</p>}
      {manage!==false&&['Décision','Publication'].includes(r.kind)&&<Form action="institution" back={back} values={{...values,archive:r.id}}>
        <Btn quiet choice="retirer-archive">Retirer ce texte de la consultation</Btn>
      </Form>}
    </details>)}
  </Panel>
}

export async function InstitutionLife({id,a}:{id:string;a:Actor|null}){
  if(!a)return null
  const db=pool(),me=await one(db,activeRoster+' AND p.account=$1',[a.id])
  if(!me)return null
  const back=institutionPath(id),guild=isGuild(id)
  const [roster,admin,request]=await Promise.all([
    affiliations(db,id),
    one(db,`SELECT a.person,a.revision,CASE WHEN p.published AND h.listed THEN p.sheet->>'nom' END AS name,
      NOT EXISTS(SELECT FROM social_blocks b WHERE (b.owner=$2 AND b.contact=a.account) OR (b.contact=$2 AND b.owner=a.account)) contactable
      FROM (${adminSql}) a JOIN people p ON p.id=a.person JOIN houses h ON h.id=p.house`,[id,a.id]),
    guild?one(db,'SELECT state FROM pro_affiliations WHERE guild=$1 AND person=$2',[id,me.person]):
      one(db,'SELECT id,outcome FROM institution_requests WHERE institution=$1 AND person=$2 ORDER BY created_at DESC LIMIT 1',[id,me.person])
  ])
  const managing=admin?.person===me.person
  const joined=!managing&&!guild&&(roster.some(r=>r.person===me.person)||
    (await affiliations(db,id,true)).some(r=>r.person===me.person))
  return <>
    <div className="cols">
      <Panel title="Direction et membres" id="effectifs">
        <div>
          <p>Administration du registre<br/><b>{managing?'Vous':admin?admin.name||'Identité non publiée':'Mandat vacant'}</b></p>
        </div>
        {managing&&<p><a className="button" href={registerPath(id)}>Gérer le registre et les archives</a></p>}
        <p>Seules les fiches publiées dans l’annuaire sont présentées ici.</p>
        <div className="listing">{roster.map(r=><a key={r.person} href={'/personnages/'+r.person}>
          <span>{r.name}<small>{r.roles.join(' · ')}</small></span><span aria-hidden="true">→</span>
        </a>)}</div>
      </Panel>
      <Panel title="Correspondance et admission" id="rejoindre">
        {managing?<p>Vous recevez les missives de cette institution dans vos correspondances.</p>:
          admin?.contactable?<details className="record"><summary>Écrire à l’institution</summary>
            <p>Cette missive privée sera remise à la personne chargée du registre de l’institution. Elle pourra vous répondre dans les Correspondances.</p>
            <Form action="politique" back={back+'#rejoindre'} values={{institution:id,operation:'message',canal:'lettre',document:randomUUID(),version:admin.revision}}>
              <Input name="titre" label="Objet" max={90} required/>
              <Area name="texte" label={'Missive · '+bodies[id]} max={5000} required/>
              <Btn>Envoyer la missive</Btn>
            </Form>
          </details>:<p>Le bureau de correspondance est actuellement indisponible.</p>}
        {guild?<p><a href="/jeu/professions?vue=guildes">{request?.state==='admise'?'Confirmer mon affiliation':request?.state==='demandée'?'Suivre ma candidature':request?.state==='active'?'Gérer mon affiliation':'Déposer ma candidature dans Mes guildes'}</a></p>:
          !managing&&<>
            {joined&&<p>Vous faites partie de cette institution.</p>}
            {request&&!request.outcome?<><p>Votre candidature est en attente.</p>
              <Form action="institution" back={back} values={{institution:id,demande:request.id}}><Btn quiet choice="retirer-demande">Retirer ma candidature</Btn></Form>
            </>:!joined&&<details className="record"><summary>Déposer ma candidature</summary>
              {request?.outcome==='refusée'&&<p>Votre dernière demande a été refusée.</p>}
              <p>L’admission au registre ne confère ni titre, ni droit de vote, ni compétence. {id==='medecine'&&'Le serment des médecins se prête dans le cabinet médical.'}</p>
              {!admin&&<p>Votre demande attendra la nomination d’un administrateur.</p>}
              <Form action="institution" back={back} values={{institution:id}}>
                <Area name="motif" label="Votre motivation, réservée à l’administration du registre" max={1200} required/>
                <Btn choice="postuler">Présenter ma candidature</Btn>
              </Form>
            </details>}
          </>}
        <p><a href="#archives">Consulter les archives</a></p>
      </Panel>
    </div>
    <Annals id={id}/>
  </>
}
