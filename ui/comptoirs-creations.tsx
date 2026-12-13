import {randomUUID} from 'node:crypto'
import {notFound} from 'next/navigation'
import {pool,allowed,type Actor} from '../lib/db'
import {businessOpen} from '../lib/comptoirs-business'
import {creationsDesk,inventionOffice} from '../lib/comptoirs-creations'
import {businessPath} from '../lib/comptoirs-business-rules'
import {Area,Btn,Empty,Form,Input,Page,Panel,Select} from './shared'
import type {ReactNode} from 'react'
const office='/regie/comptoirs-creations'
function Action({op,staff=false,extra={},children,label}:{op:string;staff?:boolean;extra?:Record<string,string|number>;children?:ReactNode;label:string}){
 return <Form action="comptoirs-creations" back={staff?office:businessPath+'?vue=creations'} values={{operation:op,reference:randomUUID(),...extra}}>{children}<label className="check"><input name="confirmation" value="oui" type="checkbox" required/>Je confirme cette opération.</label><Btn>{label}</Btn></Form>
}
const choices=(r:{id:string;name:string}[])=>r.map(x=>[x.id,x.name] as [string,string])
export async function CreationPanels({a}:{a:Actor}){
 const d=await creationsDesk(pool(),a)
 return <>
 <Panel title="Signer mes créations"><p>Le fabricant peut nommer et dédicacer un objet individuel qu’il possède encore. Le commanditaire éventuel doit confirmer son rôle. La signature est ensuite conservée au fil des transmissions, sans bonus mécanique.</p>
 {d.items.map(i=><article key={i.id} className="article"><h3>{i.name}</h3><Action op="signature-proposer" extra={{objet:i.id,revision:i.ownershipRevision}} label="Signer ou demander confirmation"><Input name="nom" label="Nom de cette création" required/><Area name="dedicace" label="Dédicace facultative"/><Select name="commanditaire" label="Commanditaire éventuel" items={choices(d.contacts)} empty="Sans commanditaire"/></Action></article>)}
 {!d.items.length&&<Empty>Aucune création personnelle individuelle disponible pour signature.</Empty>}
 {d.marks.map(m=><article key={m.id} className="article"><h3>{m.title} · {m.state}</h3><p>{m.maker_name}{m.commissioner_name?' · commanditaire '+m.commissioner_name:''}</p><p>{m.dedication}</p>{m.state==='offered'&&new Date(m.expires_at).getTime()>Date.now()&&<>{m.commissioner===d.p.id&&<><Action op="signature-accepter" extra={{offre:m.id}} label="Confirmer mon rôle et la dédicace"/><Action op="signature-refuser" extra={{offre:m.id}} label="Refuser"/></>}{m.maker===d.p.id&&<Action op="signature-annuler" extra={{offre:m.id}} label="Retirer la proposition"/>}</>}</article>)}
 </Panel>
 <Panel title="Des recherches aux inventions"><p>Une recherche achevée peut conduire à un nouveau savoir. Le chercheur propose le résultat, un fabricant qualifié accepte le partenariat, puis la Régie vérifie l’effet, le modèle, les composants et le coût. Aucun résultat de recherche ni récompense supplémentaire n’est créé ici.</p><a href="/jeu/professions?vue=sciences">Établissements, sciences et mécénat</a>
 {d.research.length>0&&<Action op="invention-proposer" label="Proposer une invention"><Select name="recherche" label="Recherche achevée" items={d.research.map(r=>[r.id,r.title])} required/><Select name="fabricant" label="Fabricant associé" items={choices([{id:d.p.id,name:d.p.name},...d.contacts.filter(x=>['INGENIEUR_ARTISAN','MEDECIN'].includes(x.profession))])} required/><Select name="discipline" label="Discipline" items={['artisanat','alchimie']} required/><Input name="nom" label="Nom de l’invention" required/><Area name="proposition" label="Description RP, résultat de recherche et effet proposé" required/></Action>}
 {d.inventions.map(i=><article key={i.id} className="article"><h3>{i.name}</h3><p>{i.researcher_name} · {i.maker_name} · {i.discipline} · {i.state}</p><p className="prose">{i.proposal}</p>{i.reason&&<p>Décision : {i.reason}</p>}{i.recipe&&<a href="/jeu/ateliers">Consulter les plans et recettes</a>}{i.state==='offered'&&i.maker===d.p.id&&<Action op="invention-consentir" extra={{invention:i.id}} label="Accepter le partenariat"/>}{['offered','submitted'].includes(i.state)&&<Action op="invention-annuler" extra={{invention:i.id}} label="Retirer le dossier"/>}</article>)}
 </Panel>
 </>
}
export async function InventionOffice({a}:{a:Actor}){
 const db=pool()
 if(!await allowed(db,a,'régie'))notFound()
 if(!await businessOpen(db))return <Page title="Registre des inventions"><Panel>Le module est fermé pour recette.</Panel></Page>
 const d=await inventionOffice(db,a)
 const items=(x:{model:string;version:number;name:string}[])=>x.map(r=>[r.model+'/'+r.version,r.name+' · éd. '+r.version] as [string,string])
 return <Page title="Registre des inventions" kicker="Régie des Comptoirs"><p><a href="/regie/comptoirs-imperium">Observatoire</a> · <a href="/regie/possessions">Préparer et publier un modèle ordinaire</a></p><Panel title="Dossiers soumis"><p>Les inventions sont adossées à un résultat scientifique reconnu. Cette première procédure ne valide que les nouveaux objets à effet narratif : toute nouvelle mécanique de combat, de santé, d’Aura, de stase ou de champ nobiliaire nécessite un développement séparé.</p>{!d.inventions.length&&<Empty>Aucun dossier soumis.</Empty>}{d.inventions.map(i=><article key={i.id} className="article"><h3>{i.name} · {i.state}</h3><p>{i.researcher_name} et {i.maker_name} · {i.discipline}</p><p className="prose">{i.proposal}</p><details className="record"><summary>Résultat scientifique de référence</summary><p>{i.research_result}</p></details>{i.reason&&<p>{i.reason}</p>}
 {i.state==='submitted'&&<>
  {d.outputs.some(x=>i.discipline==='alchimie'?x.category==='preparation':['equipement','prestige'].includes(x.category))&&d.ingredients.length>0&&<Action op="invention-approuver" staff extra={{invention:i.id}} label="Publier et transmettre la nouvelle recette"><Select name="resultat" label="Modèle de résultat publié" items={items(d.outputs.filter(x=>i.discipline==='alchimie'?x.category==='preparation':['equipement','prestige'].includes(x.category)))} required/><Input name="aura" label="Aura par fabrication" type="number" value="1" required/><Input name="quantite" label="Unités obtenues" type="number" value="1" required/><Select name="portee" label="Visibilité de la recette" items={['privée','publique']} required/><Select name="transmissible" label="Transmission à d’autres fabricants" items={ [['oui','Autorisée'],['non','Réservée au fabricant initial']] } required/><Select name="installation" label="Installation requise" items={['atelier','laboratoire']} empty="Aucune"/>
  {[1,2,3,4].map(n=><fieldset key={n}><legend>Composant {n}</legend><Select name={'matiere'+n} label="Matière" items={items(d.ingredients)} empty="Aucune" required={n===1}/><Input name={'unites'+n} label="Quantité" type="number" value="1"/></fieldset>)}
  <label className="check"><input name="narratif" value="oui" type="checkbox" required/>Je confirme qu’aucun nouvel effet mécanique n’est activé par ce modèle.</label><Area name="motif" label="Validation motivée" required/></Action>}
  <Action op="invention-refuser" staff extra={{invention:i.id}} label="Refuser le dossier"><Area name="motif" label="Motif de la décision" required/></Action>
 </>}</article>)}</Panel></Page>
}
