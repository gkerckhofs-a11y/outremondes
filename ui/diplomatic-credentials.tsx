import { randomUUID } from 'node:crypto'
import { credentialsDesk } from '../lib/diplomatic-credentials'
import { diplomaticCredentialsPath, councilHref, diplomaticActsPath } from '../lib/palace-routes'
import { pool, type Actor } from '../lib/db'
import { Area, Btn, Empty, Form, Input, LinkBtn, Panel, Select } from './shared'
const when=(d:Date)=>new Intl.DateTimeFormat('fr-BE',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Brussels'}).format(new Date(d))
export async function DiplomaticCredentials({a,candidate}:{a:Actor;candidate?:string}){
 const desk=await credentialsDesk(pool(),a)
 if(!desk)return <Panel><Empty>Un personnage actif est nécessaire.</Empty></Panel>
 const selected=desk.members.find(m=>m.id===candidate)
 return <>
  <nav className="actions"><LinkBtn href={councilHref('diplomatie')} quiet>Retour à la diplomatie</LinkBtn><LinkBtn href={diplomaticActsPath} quiet>Préparer un traité</LinkBtn><LinkBtn href="/jeu/politique?vue=lettre" quiet>Échanger des missives</LinkBtn></nav>
  <Panel title="Lettres de créance et missions">
   <p>Une lettre de créance présente le représentant mandaté pour négocier au nom de sa Maison auprès d’une autre Maison. Son identité, son mandat et sa validité sont consultables par les personnages actifs. Les objectifs et instructions restent réservés au représentant et à l’autorité de sa Maison.</p>
   <p>Elle n’autorise ni la signature d’un traité, ni un vote, ni une dépense. Les procédures habituelles des Conseils restent obligatoires.</p>
  </Panel>
  {desk.manage&&<Panel id="nouvelle-creance" title="Délivrer une lettre de créance">
   {candidate&&!selected&&<p role="alert">Ce membre n’est plus éligible. Vérifiez la Maison et la compétence Contrats ou Protocole.</p>}
   {desk.members.length&&desk.partners.length?<Form action="créance" back={diplomaticCredentialsPath} values={{id:randomUUID(),operation:'délivrer'}}>
    <Select name="destinataire" value={selected?.id} label="Représentant de votre Maison" items={desk.members.map(m=>[m.id,m.name])} required/>
    <Select name="maison" label="Maison auprès de laquelle il négociera" items={desk.partners.map(m=>[m.id,m.name])} required/>
    <Input name="objet" label="Objet officiel (public en jeu)" max={140} required/>
    <Area name="instructions" label="Objectifs et instructions confidentiels" max={4000} rows={6} required/>
    <label>Validité en jours<input name="jours" type="number" min={1} max={365} defaultValue={30} required/></label>
    <label><input type="checkbox" name="confirmer" value="oui" required/> Je confirme la publication de la lettre, sans conférer de droit de signature.</label>
    <Btn>Délivrer la lettre</Btn>
   </Form>:<Empty>Il faut un membre actif possédant Contrats ou Protocole et une autre Maison reconnue.</Empty>}
  </Panel>}
  <Panel title="Registre des lettres de créance">
   {desk.letters.length?desk.letters.map(c=><article className="article" key={c.id} id={"creance-"+c.id}>
    <h3>{c.holder_name} · {c.house_name}</h3>
    <p className="meta">{c.status} · auprès de {c.partner_name} · valable jusqu’au {when(c.until_at)}</p>
    <p><strong>{c.subject}</strong></p><p>Délivrée par {c.issuer_name} le {when(c.issued_at)}.</p>
    {c.instructions!==null&&<details><summary>Objectifs et instructions confidentiels</summary><p style={{whiteSpace:'pre-wrap'}}>{c.instructions}</p></details>}
    {c.own&&c.status==='en vigueur'&&<div className="actions"><LinkBtn href="/jeu/politique?vue=lettre">Négocier par missive</LinkBtn><LinkBtn href={diplomaticActsPath} quiet>Préparer un projet de traité</LinkBtn></div>}
    {c.mayRevoke&&<Form action="créance" back={diplomaticCredentialsPath} values={{id:c.id,operation:'révoquer'}}>
     <label><input type="checkbox" name="confirmer" value="oui" required/> Révoquer cette lettre de créance.</label><Btn quiet>Révoquer</Btn>
    </Form>}
   </article>):<Empty>Aucune lettre de créance enregistrée.</Empty>}
  </Panel>
 </>
}
