import { Ceremony } from './honour-ceremony'
import { allowed, pool, rows, type Actor } from '../lib/db'
import { candidatesSql } from '../lib/honours'
import { orders, ranks, uniqueOrder } from '../lib/honours-rules'
import { administrativeSovereign } from '../lib/imperial-appointments'
import { publicPeople } from '../lib/community'
import { Area, Btn, Form, Input, Panel, Select, type R } from './shared'

const back='/personnage?onglet=dignites#honneurs'
const regie='/regie/empereur#chancellerie'
const dates=new Intl.DateTimeFormat('fr-BE',{dateStyle:'long',timeZone:'Europe/Brussels'})
const centres=[218,533,810,1096,1396,212,517,810,1102,1407,207,505,808,1108,1413]
const grid={display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,160px),1fr))',gap:16}

function Insignia({order,grade,size=112}:{order:number;grade?:number;size?:number}){
  const title=orders[order][0]+(grade===undefined?'':' · '+ranks[grade])
  return <div style={{textAlign:'center',maxWidth:220}}>
    <span aria-hidden style={{display:'block',margin:'0 auto 6px',width:size,maxWidth:'100%',aspectRatio:'1',borderRadius:8,
      backgroundImage:order===7?'url(/art/secours/medaille.webp)':'url(/art/honneurs.webp)',
      backgroundSize:order===7?'cover':'539.67% 323.67%',
      backgroundPosition:order===7?'center':(centres[order]-150)/13.19+'% '+[1,45.3,90.5][Math.floor(order/5)]+'%'}}/>
    <strong>{title}</strong>
  </div>
}

export async function WornHonours({person}:{person:string}){
  const medals=await rows(pool(),'SELECT decoration,grade FROM imperial_honours WHERE person=$1 AND slot IS NOT NULL ORDER BY slot',[person])
  return medals.length?<div style={{display:'flex',gap:12,flexWrap:'wrap'}}>{medals.map(d=>
    <Insignia key={d.decoration} order={d.decoration} grade={d.grade} size={72}/>)}</div>:null
}

function Decree({d}:{d:R}){
  return <details><summary>{d.name} · {orders[d.decoration][0]} · {ranks[d.grade]} · {dates.format(d.signed_at)}</summary>
    <Insignia order={d.decoration} grade={d.grade}/>
    <p>Que {d.recipient_name} s’avance devant le Trône.</p>
    <blockquote>{d.citation}</blockquote>
    <p>Pour ces faits, nous conférons à {d.recipient_name} la distinction « {orders[d.decoration][0]} »{d.grade?' au degré '+ranks[d.grade]:''} et le droit d’en porter les couleurs.</p>
    <p>Signé par {d.sovereign_name} · Décret {d.id}</p>
    <Ceremony>
      <small>Imperium · Grande Chancellerie des Honneurs</small>
      <h2>{d.recipient_name}</h2>
      <Insignia order={d.decoration} grade={d.grade} size={144}/>
      <blockquote>« {d.citation} »</blockquote>
      <p>Par notre volonté, nous vous conférons cette distinction et vous accordons le droit d’en porter les couleurs devant la Cour et dans tout l’Imperium.</p>
      <p><strong>{d.sovereign_name}</strong></p>
      <footer>Décret du {dates.format(d.signed_at)} · {d.id}</footer>
    </Ceremony>
  </details>
}

export async function Chancery({a,staff=false}:{a:Actor;staff?:boolean}){
  const db=pool()
  if(!await allowed(db,a,staff?'régie':'souverain'))return null
  const crown=await administrativeSovereign(db)
  const sign=crown&&(staff?!crown.account:crown.account===a.id)
  if(!staff&&!sign)return null
  const queue=await rows(db,`SELECT d.*,p.sheet->>'nom' name,w.sheet->>'nom' author,
    (SELECT count(*)::int FROM imperial_honours x WHERE x.person=d.person AND x.decoration=d.decoration AND x.status='signed') prior
    FROM imperial_honours d JOIN people p ON p.id=d.person JOIN people w ON w.id=d.proposer
    WHERE d.status='reviewed' OR ($1 AND d.status='pending') ORDER BY d.created_at`,[staff])
  const signed=await rows(db,`SELECT id,decoration,grade,signed_at,sovereign_name,citation,recipient_name,recipient_name AS name
    FROM imperial_honours WHERE status='signed' AND ($1 OR sovereign=$2)
    ORDER BY signed_at DESC LIMIT 50`,[staff,crown?.person??null])
  return <Panel id="chancellerie" title="Grande Chancellerie des Honneurs">
    <p>{sign?'Décisions au nom de '+crown.name+'.':'Vérifiez les témoignages et les faits avant transmission au souverain.'}</p>
    {!queue.length&&<p>Aucun dossier en attente.</p>}
    {queue.map(d=><details key={d.id}><summary>{d.name} · {orders[d.decoration][0]} · {d.status==='pending'?'À instruire':'À signer'}</summary>
      <Insignia order={d.decoration} grade={uniqueOrder(d.decoration)?0:d.prior+1}/>
      <p>Proposé par {d.author} · Référence confidentielle · {d.evidence}</p>
      <blockquote>{d.citation}</blockquote>
      <Form action="honneurs" back={staff?regie:back} values={{id:d.id}}>
        {staff&&d.status==='pending'&&<Btn choice="instruire">Attester les faits et transmettre</Btn>}
        {staff&&<Btn choice="classer" quiet>Classer sans suite</Btn>}
        {sign&&d.status==='reviewed'&&<>
          <label><input type="checkbox" name="confirmer" value="oui"/> Je confirme la publication du motif et la remise définitive.</label>
          <Btn choice="signer">Signer le décret</Btn><Btn choice="refuser" quiet>Refuser</Btn>
        </>}
      </Form>
    </details>)}
    {!!signed.length&&<details><summary>Dernières investitures · lecture et impression</summary>
      {signed.map(d=><Decree key={d.id} d={d}/>)}
    </details>}
  </Panel>
}

const signedBook=(db:ReturnType<typeof pool>)=>rows(db,`SELECT d.id,d.decoration,d.grade,d.signed_at,d.sovereign_name,d.citation,d.recipient_name,p.nom name
      FROM imperial_honours d JOIN (${publicPeople}) p ON p.id=d.person WHERE d.status='signed' ORDER BY d.signed_at DESC`)

function Catalogue(){
  return <div style={grid}>{orders.map((o,i)=><div key={i}><Insignia order={i}/><p>{o[1]}</p>{uniqueOrder(i)&&<small>Distinction unique</small>}</div>)}</div>
}

export async function HonourRegister({active}:{active:boolean}){
  const book=active?await signedBook(pool()):[]
  return <>
    <Panel title="Livre d’Or" id="livre-or">
      {active?<><p><a href={back}>Mes honneurs et propositions de distinction</a></p>
        {book.length?book.map(d=><Decree key={d.id} d={d}/>):<p>Aucun décret signé sur les fiches publiques.</p>}
      </>:<p>Le registre des décrets est réservé aux membres actifs.</p>}
    </Panel>
    <Panel title="Les distinctions impériales" id="insignes"><Catalogue/></Panel>
  </>
}

export async function Honours({a,person,name}:{a:Actor;person:string;name:string}){
  const db=pool()
  const [mine,relief,people,book,sent]=await Promise.all([
    rows(db,`SELECT DISTINCT ON (decoration) * FROM imperial_honours WHERE person=$1 AND status='signed' ORDER BY decoration,grade DESC`,[person]),
    rows(db,'SELECT cycle FROM relief_medals WHERE person=$1 ORDER BY cycle DESC',[person]),
    rows(db,candidatesSql+' AND m.account<>$1 ORDER BY m.name',[a.id]),
    signedBook(db),
    rows(db,`SELECT d.id,d.decoration,d.status,p.sheet->>'nom' name FROM imperial_honours d JOIN people p ON p.id=d.person WHERE d.proposer=$1 ORDER BY d.created_at DESC`,[person])
  ])
  return <><Panel title="Mes honneurs" id="honneurs">
    <a href="/institutions/honneurs">Grande Chancellerie des Honneurs</a>
    <p>{mine.filter(d=>d.slot).length} / 3 insignes portés sur votre fiche publique.</p>
    {!mine.length&&<p>Vous n’avez reçu aucun décret impérial.</p>}
    <div style={grid}>{mine.map(d=><div key={d.id}><Insignia order={d.decoration} grade={d.grade}/>
      <Form action="honneurs" back={back} values={{id:d.id}}><Btn choice={d.slot?'retirer':'porter'}>{d.slot?'Retirer':'Arborer'}</Btn></Form>
      <Decree d={{...d,name}}/>
    </div>)}</div>
    {!!relief.length&&<p>Citations du Secours impérial sans Aura · cycles {relief.map(d=>d.cycle).join(', ')}. Elles peuvent appuyer une candidature à l’Étoile.</p>}
    <details><summary>Les quinze distinctions impériales</summary>
      <p>Bronze, argent et or rapportent respectivement 3, 5 et 8 points d’Aura au total. Chaque promotion exige un fait nouveau. Les distinctions uniques sont honorifiques.</p>
      <Catalogue/>
    </details>
    <details><summary>Proposer un personnage à la Chancellerie</summary>
      <Form action="honneurs" back={back}>
        <Select name="person" label="Récipiendaire" items={people.map(p=>[p.person,p.name+' · '+p.maison] as [string,string])} required/>
        <Select name="decoration" label="Distinction" items={orders.map((o,i)=>[String(i),o[0]] as [string,string])} required/>
        <Input name="reference" label="Référence confidentielle du fait (mission, date et témoin)" max={200} required/>
        <Area name="citation" label="Motif du décret, publié après signature. N’indiquez aucune donnée privée." max={600} required/>
        <Btn choice="proposer">Soumettre ma proposition</Btn>
      </Form>
      {sent.map(d=><p key={d.id}>{d.name} · {orders[d.decoration][0]} · {d.status==='signed'?'Décernée':d.status==='declined'?'Classée':d.status==='reviewed'?'Transmise':'Déposée'}</p>)}
    </details>
    <details><summary>Livre d’Or · {book.length} décret{book.length===1?'':'s'} sur les fiches publiques</summary>
      {book.map(d=><Decree key={d.id} d={d}/>)}
    </details>
  </Panel><Chancery a={a}/></>
}
