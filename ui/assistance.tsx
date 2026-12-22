import { passageRight } from '../lib/assistance-freight'
import { randomUUID } from 'node:crypto'
import { publicWorlds } from '../lib/atlas'
import { one,pool,rows,type Actor } from '../lib/db'
import { activeMember,latestCycle } from '../lib/economy-ledger'
import { individualModule } from '../lib/individual-modules'
import { commandRight,isLord,warMap } from '../lib/war-command'
import { Area,Btn,Empty,Form,Input,Page,Panel,Select } from './shared'
const back='/jeu/alliances-militaires'
import {freightRiskEnabled} from '../lib/economy-freight'
import {freightPlans,freightQuote} from '../lib/course-rules'
const labels:Record<string,string>={'don-crédits':'Don de crédits','prêt-crédits':'Prêt de crédits','don-matières':'Don de matières par convoi','prêt-matières':'Prêt de matières avec convoi de retour','appui':'Soutien opérationnel','prêt-groupe':'Prêt de groupe en station','cession':'Cession d’un groupe'}
async function PassageRegister({a,n}:{a:Actor;n:number}){
  const db=pool()
  if(!await passageRight(db,a))return null
  const awaiting=await rows(db,`SELECT a.id,a.state,s.origin_system,s.destination_system,
    CASE WHEN a.state='signé' THEN 'aller' ELSE 'retour' END leg,
    CASE WHEN a.state='signé' THEN s.origin_system ELSE s.destination_system END departure,
    CASE WHEN a.state='signé' THEN s.destination_system ELSE s.origin_system END arrival
    FROM house_assistance a JOIN assistance_routes s ON a.id=s.pact
    WHERE a.state='signé' OR (a.state='livré' AND a.due<=$1 AND a.remainder>0) ORDER BY a.cycle,a.id`,[n])
  const stores=await rows(db,`SELECT p.fief,f.name,f.system_name FROM eco_positions p JOIN fiefs f ON f.id=p.fief
    WHERE p.owner='guilde:passeurs' AND p.resource='N' AND p.available>=1 ORDER BY f.name`)
  return <Panel title="Passages des convois alliés et commerciaux">{!awaiting.length&&<Empty>Aucun passage en attente.</Empty>}
    {await Promise.all(awaiting.map(async r=>{
      const booked=await one(db,'SELECT state FROM assistance_passages WHERE pact=$1 AND cycle=$2 AND leg=$3',[r.id,n,r.leg])
      const options=stores.filter(x=>x.system_name===r.departure).map(x=>[x.fief,x.name] as [string,string])
      return <article key={r.id}><h3>{r.departure} → {r.arrival}</h3><p>Convoi · {r.id} · {r.leg} · tarif 3 C</p>
        {booked?<p>Visa {booked.state}</p>:options.length?<Form action="assistance" back={back} values={{operation:'visa',id:r.id,cycle:n,etape:r.leg}}>
          <Select name="depot" label="Réserve des Passeurs au départ" items={options} required/><Btn>Réserver 1 N pour ce cycle</Btn></Form>:<p>La réserve locale de Nacre est insuffisante.</p>}</article>
    }))}</Panel>
}
export async function Assistance({a}:{a:Actor}){
  const db=pool(),m=await activeMember(db,a.id),n=(await latestCycle(db))?.number??0,enabled=await individualModule(db,'assistance',n)
  const crossings=enabled?<PassageRegister a={a} n={n}/>:null
  if(!m||!await isLord(db,m))return <Page title="Traités d’assistance">{crossings}<Panel>Chaque Maison consulte ses propositions et ses signatures.</Panel></Page>
  const risk=enabled&&await freightRiskEnabled(db,n)
  const offers=await rows(db,`SELECT a.*,o.system_name AS origine,d.system_name AS arrivee,h.name AS donateur,b.name AS beneficiaire,coalesce(g.display_name,g.id) AS formation,g.orbital FROM house_assistance a
    LEFT JOIN fiefs o ON o.id=a.origin LEFT JOIN fiefs d ON d.id=a.destination JOIN houses h ON h.id=a.giver JOIN houses b ON b.id=a.receiver LEFT JOIN war_groups g ON g.id=a.army WHERE a.kind<>'vente-matières' AND $1 IN(a.giver,a.receiver) ORDER BY cycle DESC,id`,[m.house])
  const houses=enabled?await rows(db,"SELECT id,name FROM houses WHERE listed AND id<>$1 AND state IN('historique','reconnu') ORDER BY name",[m.house]):[]
  const groups=enabled?await rows(db,'SELECT id,coalesce(display_name,id) AS name FROM war_groups WHERE house=$1 AND (place IS NOT NULL OR orbit IS NOT NULL) ORDER BY name',[m.house]):[]
  const visible=new Set(enabled?(await publicWorlds(db)).map(w=>w.id):[])
  const sites=enabled?(await warMap(db,n)).filter(s=>!s.protected&&(s.holder===m.house||visible.has(s.id))):[]
  const names=(list:{id:string;name:string}[]):[string,string][]=>list.map(x=>[x.id,x.name])
  return <Page title="Traités d’assistance" kicker={m.name}><nav className="subnav"><a href="/jeu/table-de-guerre">Table de guerre</a><a href="/jeu/armees">Conseil de guerre</a></nav>
    {crossings}
    {enabled && houses.length>0 && <Panel title="Proposer une assistance">{Object.entries(labels).map(([kind,label])=>{
      const credit=kind.endsWith('crédits'),cargo=kind.endsWith('matières'),usesGroup=!credit&&!cargo
      if(usesGroup&&!groups.length)return null
      return <details className="record" key={kind}><summary>{label}</summary><Form action="assistance" back={back} values={{operation:'proposer',cycle:n,id:randomUUID(),type:kind}}>
        <Select name="maison" label="Maison bénéficiaire" items={houses.map(h=>[h.id,h.name])} required/>
        {usesGroup && <Select name="groupe" label="Formation de votre Maison" items={groups.map(g=>[g.id,g.name])} required/>}
        {(credit||cargo) && <Input type="number" name="quantite" label={cargo?'Unités de matière (1 à 8)':'Crédits engagés'} required/>}
        {cargo && <><Select name="ressource" label="Matière" items={[[ 'V','Vivres'],['A','Alliages'],['N','Nacre']]} required/>
          <Select name="origine" label="Dépôt de départ" items={names(sites.filter(s=>s.holder===m.house&&s.controller===m.house))} required/></>}
        {(cargo||kind==='prêt-groupe'||kind==='cession') && <Select name="destination" label={cargo?"Dépôt du bénéficiaire dans ce système ou un système adjacent":"Dépôt du bénéficiaire dans le même système"} items={names(sites.filter(s=>s.holder!==m.house&&s.controller===s.holder))} required/>}
        {kind.startsWith('prêt') && <Input type="number" name="echeance" label="Cycle de remboursement ou de fin de commandement" value={String(n+1)} required/>}
        {kind==='prêt-groupe' && <p>La Maison qui prête la garnison en conserve la propriété et assume les frais et les pertes. La Maison bénéficiaire commande sur place dans les limites fixées par le Conseil prêteur. À l’échéance, celui-ci reprend le commandement des survivants là où ils se trouvent.</p>}
        {cargo&&risk&&<><label>Protection du trajet aller<select name="protection" defaultValue="1">{freightPlans.map((plan,i)=>i>0&&<option key={i} value={i}>{plan.name} · {freightQuote(i,1,10).cost} C local / {freightQuote(i,3,10).cost} C par Porte · risque pirate de base {freightQuote(i,3,10).basisPoints/100} %</option>)}</select></label>
        <p>Une patrouille de votre Maison réduit le risque. Des corsaires peuvent aussi vous viser. L’expéditeur supporte les pertes. Seules les matières reçues sont dues en retour.</p></>}
        {cargo && <p>Fret de base à la charge de l’expéditeur · 1 C dans le système, 3 C pour une Porte directe. Les Passeurs réservent 1 N au départ. En attendant le passage, l’expéditeur peut rappeler sa cargaison.</p>}
        {kind==='prêt-matières' && <p>À l’échéance, le bénéficiaire finance le convoi de retour au tarif de base. Le solde en matières reste dû en cas de blocus, de pénurie ou de dépôt complet.</p>}
        {kind==='prêt-crédits' && <p>Le prêt est sans intérêt. À l’échéance, le trésor rembourse le capital à hauteur des fonds disponibles. Le solde reste dû.</p>}
        <Area name="clauses" label="Engagements, garanties et conditions convenus" required/><Btn>Signer la proposition</Btn></Form></details>})}</Panel>}
    <Panel title="Registre des deux signatures">{!offers.length&&<Empty>Aucun engagement à consulter.</Empty>}
      {await Promise.all(offers.map(async p=>{
        const loan=enabled&&p.kind==='prêt-groupe'&&p.state==='signé'&&m.house===p.receiver?await commandRight(db,a.id,p.army,n):undefined
        const current=loan?await one(db,'SELECT revision,instructions FROM war_orders WHERE cycle=$1 AND army=$2',[n,p.army]):undefined
        return <article key={p.id}><h3>{labels[p.kind]} · {p.donateur} → {p.beneficiaire}</h3>
        <p>Cycle {p.cycle} · {p.state} · {p.formation||p.units+' '+p.asset}{p.kind.startsWith('prêt')?' · échéance '+p.due:''}{p.remainder?' · principal restant '+p.remainder+' '+p.asset:''}</p>
        {p.origine&&<p>{p.origine} → {p.arrivee} · fret {p.origine===p.arrivee?'1 C':'3 C et visa des Passeurs'}</p>}
        {enabled&&m.house===p.giver&&p.state==='signé'&&p.origine&&p.origine!==p.arrivee&&<Form action="assistance" back={back} values={{id:p.id,operation:'rappeler',cycle:n}}><Btn quiet>Rappeler la cargaison avant son départ</Btn></Form>}
        {p.protection!=null&&<p>Aller · {freightPlans[Number(p.protection)].name} · {freightQuote(Number(p.protection),p.origine===p.arrivee?1:3,10).cost} C · Risque de pillage. Seules les matières reçues sont dues en cas de prêt.</p>}
        {p.raid_report&&<p role="status">{p.raid_report}</p>}
        <p>{p.terms}</p>{enabled&&p.state==='offert'&&p.cycle===n&&(m.house===p.giver?['retirer']:['signer','refuser']).map(op=>
          <Form key={op} action="assistance" back={back} values={{id:p.id,operation:op,cycle:n}}><Btn>{op==='signer'?'Contresigner':op==='refuser'?'Refuser':'Retirer'}</Btn></Form>)}
        {loan && <details><summary>Commander la garnison prêtée</summary>
          <p>Ordre en cours · {current?.instructions.action??'tenir'}</p>
          <Form action={p.orbital?'orbite':'guerre'} back={back} values={{operation:'ordre',cycle:n,groupe:p.army,version:current?.revision??0,depot:loan.depot??''}}>
            <Select name="ordre" label="Ordre en station" items={['tenir','défendre']} required/><Btn>Sceller cet ordre</Btn>
          </Form><a href={p.orbital?'/jeu/flottilles':'/jeu/table-de-guerre'}>Voir la position sur la carte</a></details>}</article>}))}
    </Panel></Page>
}
