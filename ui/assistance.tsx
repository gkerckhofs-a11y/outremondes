import { randomUUID } from 'node:crypto'
import { publicWorlds } from '../lib/atlas'
import { one,pool,rows,type Actor } from '../lib/db'
import { activeMember,latestCycle } from '../lib/economy-ledger'
import { individualModule } from '../lib/individual-modules'
import { commandRight,isLord,warMap } from '../lib/war-command'
import { Area,Btn,Empty,Form,Input,Page,Panel,Select } from './shared'
const back='/jeu/alliances-militaires'
const labels:Record<string,string>={'don-crédits':'Don de crédits','prêt-crédits':'Prêt de crédits','don-matières':'Don de matières par convoi','prêt-matières':'Prêt de matières avec convoi de retour','appui':'Soutien opérationnel','prêt-groupe':'Prêt de groupe en station','cession':'Cession d’un groupe'}
export async function Assistance({a}:{a:Actor}){
  const db=pool(),m=await activeMember(db,a.id),n=(await latestCycle(db))?.number??0,enabled=await individualModule(db,'assistance',n)
  if(!m||!await isLord(db,m))return <Page title="Traités d’assistance"><Panel>Les actes sont accessibles aux signataires des Maisons concernées.</Panel></Page>
  const offers=await rows(db,`SELECT a.*,h.name AS donateur,b.name AS beneficiaire,coalesce(g.display_name,g.id) AS formation,g.orbital FROM house_assistance a
    JOIN houses h ON h.id=a.giver JOIN houses b ON b.id=a.receiver LEFT JOIN war_groups g ON g.id=a.army WHERE $1 IN(a.giver,a.receiver) ORDER BY cycle DESC,id`,[m.house])
  const houses=enabled?await rows(db,"SELECT id,name FROM houses WHERE listed AND id<>$1 AND state IN('historique','reconnu') ORDER BY name",[m.house]):[]
  const groups=enabled?await rows(db,'SELECT id,coalesce(display_name,id) AS name FROM war_groups WHERE house=$1 AND (place IS NOT NULL OR orbit IS NOT NULL) ORDER BY name',[m.house]):[]
  const visible=new Set(enabled?(await publicWorlds(db)).map(w=>w.id):[])
  const sites=enabled?(await warMap(db,n)).filter(s=>!s.protected&&(s.holder===m.house||visible.has(s.id))):[]
  const names=(list:{id:string;name:string}[]):[string,string][]=>list.map(x=>[x.id,x.name])
  return <Page title="Traités d’assistance" kicker={m.name}><nav className="subnav"><a href="/jeu/table-de-guerre">Table de guerre</a><a href="/jeu/armees">Conseil de guerre</a></nav>
    {enabled && houses.length>0 && <Panel title="Proposer une assistance">{Object.entries(labels).map(([kind,label])=>{
      const credit=kind.endsWith('crédits'),cargo=kind.endsWith('matières'),usesGroup=!credit&&!cargo
      if(usesGroup&&!groups.length)return null
      return <details className="record" key={kind}><summary>{label}</summary><Form action="assistance" back={back} values={{operation:'proposer',cycle:n,id:randomUUID(),type:kind}}>
        <Select name="maison" label="Maison bénéficiaire" items={houses.map(h=>[h.id,h.name])} required/>
        {usesGroup && <Select name="groupe" label="Formation de votre Maison" items={groups.map(g=>[g.id,g.name])} required/>}
        {(credit||cargo) && <Input type="number" name="quantite" label={cargo?'Unités de matière (1 à 8)':'Crédits engagés'} required/>}
        {cargo && <><Select name="ressource" label="Matière" items={[[ 'V','Vivres'],['A','Alliages'],['N','Nacre']]} required/>
          <Select name="origine" label="Dépôt de départ" items={names(sites.filter(s=>s.holder===m.house&&s.controller===m.house))} required/></>}
        {(cargo||kind==='prêt-groupe'||kind==='cession') && <Select name="destination" label="Dépôt du bénéficiaire dans le même système" items={names(sites.filter(s=>s.holder!==m.house&&s.controller===s.holder))} required/>}
        {kind.startsWith('prêt') && <Input type="number" name="echeance" label="Cycle de remboursement ou de fin de commandement" value={String(n+1)} required/>}
        {kind==='prêt-groupe' && <p>Le titre, les frais et les pertes restent au prêteur. Le titulaire bénéficiaire commande sur place sous l’enveloppe du Conseil prêteur. Le commandement revient au prêteur à l’échéance sur la position des survivants.</p>}
        {kind==='prêt-matières' && <p>Le prêteur finance le convoi aller (1 C). À l’échéance, le bénéficiaire finance le retour (1 C par convoi). Le solde en matières reste dû en cas de blocus, de pénurie ou de dépôt complet.</p>}
        {kind==='prêt-crédits' && <p>Le prêt est sans intérêt. À l’échéance le trésor rembourse le principal disponible. Le solde reste dû.</p>}
        <Area name="clauses" label="Engagements, garanties et conditions convenus" required/><Btn>Signer la proposition</Btn></Form></details>})}</Panel>}
    <Panel title="Registre des deux signatures">{!offers.length&&<Empty>Aucun engagement à consulter.</Empty>}
      {await Promise.all(offers.map(async p=>{
        const loan=enabled&&p.kind==='prêt-groupe'&&p.state==='signé'&&m.house===p.receiver?await commandRight(db,a.id,p.army,n):undefined
        const current=loan?await one(db,'SELECT revision,instructions FROM war_orders WHERE cycle=$1 AND army=$2',[n,p.army]):undefined
        return <article key={p.id}><h3>{labels[p.kind]} · {p.donateur} → {p.beneficiaire}</h3>
        <p>Cycle {p.cycle} · {p.state} · {p.formation||p.units+' '+p.asset}{p.kind.startsWith('prêt')?' · échéance '+p.due:''}{p.remainder?' · principal restant '+p.remainder+' '+p.asset:''}</p>
        <p>{p.terms}</p>{enabled&&p.state==='offert'&&p.cycle===n&&(m.house===p.giver?['retirer']:['signer','refuser']).map(op=>
          <Form key={op} action="assistance" back={back} values={{id:p.id,operation:op,cycle:n}}><Btn>{op==='signer'?'Contresigner':op==='refuser'?'Refuser':'Retirer'}</Btn></Form>)}
        {loan && <details><summary>Commander la garnison prêtée</summary>
          <p>Ordre en cours · {current?.instructions.action??'tenir'}</p>
          <Form action={p.orbital?'orbite':'guerre'} back={back} values={{operation:'ordre',cycle:n,groupe:p.army,version:current?.revision??0,depot:loan.depot??''}}>
            <Select name="ordre" label="Ordre en station" items={['tenir','défendre']} required/><Btn>Sceller cet ordre</Btn>
          </Form><a href={p.orbital?'/jeu/flottilles':'/jeu/table-de-guerre'}>Voir la position sur la carte</a></details>}</article>}))}
    </Panel></Page>
}
