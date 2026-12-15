import { randomUUID } from 'node:crypto'
import { notFound } from 'next/navigation'
import { allowed, pool, rows, type Actor } from '../lib/db'
import { corsairDesk } from '../lib/corsairs'
import { transportNetwork } from '../lib/marches'
import { Btn, Empty, Form, Input, Page, Panel, Select } from './shared'
export async function Corsairs({a,staff=false}:{a:Actor;staff?:boolean}){
  const db=pool(),back=staff?'/regie/corsaires':'/jeu/corsaires'
  if(staff&&!await allowed(db,a,'régie'))notFound()
  const {systems,systemById}=await transportNetwork(db)
  const d=await corsairDesk(db,a,staff)
  const rivals=d.signer&&d.active?await rows(db,"SELECT id,name FROM houses WHERE listed AND id<>$1 AND state IN ('reconnu','historique') ORDER BY name",[d.m!.house]):[]
  return <Page title={staff?'Greffe des compagnies corsaires':'Lettres de course et voyages'}><nav className="subnav"><a href="/jeu/voyages">Voyages civils</a><a href="/jeu/missives">Missives</a></nav>
    {staff && <Panel title="Enregistrer une compagnie corsaire"><Form action="corsaires" back={back} values={{operation:'compagnie',id:randomUUID()}}>
      <Input name="nom" label="Nom de la compagnie" required/><Select name="zone" label="Système d’activité" items={systems.map(s=>[s.id,s.name])} required/>
      <Input name="chance" type="number" label="Chance de rencontre par trajet admissible (%)" value="15" required/><Input name="capacite" type="number" label="Rencontres par cycle" value="1" required/>
      <Input name="prix" type="number" label="Coût de la lettre (C)" value="2" required/><Input name="rancon" type="number" label="Rançon maximale (C)" value="2" required/>
      <Input name="heures" type="number" label="Durée maximale de la scène (1 à 48 h)" value="24" required/><Btn>Enregistrer ce modèle</Btn></Form></Panel>}
    {!!d.companies.length && <Panel title="Conditions des rencontres"><p>À chaque départ, vous êtes libre d’accepter ou de refuser une rencontre avec les corsaires. Vous pouvez vous retirer à tout moment. Toute contribution en crédits est facultative.</p>
      {d.companies.map(c=><article key={c.id}><h3>{c.name}</h3><p>{systemById.get(c.zone)?.name} · Chance de rencontre si un contrat vise votre Maison et que la compagnie est disponible · {c.chance} %. Durée maximale · {c.hours} h. Rançon maximale · {c.ransom} C.</p></article>)}</Panel>}
    {d.signer && d.active && !!rivals.length && !!d.companies.length && <Panel title="Financer une lettre de course"><Form action="corsaires" back={back} values={{operation:'lettre',id:randomUUID(),cycle:d.n}}>
      <Select name="compagnie" label="Contrat pour le cycle" items={d.companies.map(c=>[c.id,c.name+' · '+systemById.get(c.zone)?.name+' · '+c.price+' C'])} required/>
      <Select name="rivale" label="Maison rivale" items={rivals.map(h=>[h.id,h.name])} required/><p>Le prix est versé à la signature. Seuls les voyageurs volontaires peuvent rencontrer la compagnie.</p><Btn>Signer la lettre confidentielle</Btn></Form></Panel>}
    {!!d.letters.length && <Panel title="Lettres consultables">{d.letters.map((l,i)=><p key={i}>Cycle {l.cycle} · {l.company} · {l.rival}</p>)}</Panel>}
    <Panel title="Rencontres en voyage">{!d.incidents.length && <Empty>Votre carnet ne mentionne aucune rencontre avec des corsaires.</Empty>}{d.incidents.map(i=>{
      const own=i.person===d.m?.id,values={voyage:i.journey,version:i.revision}
      return <article className="article" key={i.journey}><h3>{i.traveller} · {i.name}</h3><p>{i.outcome||(!i.live?'Libération à échéance':i.state)} · {new Date(i.until_at).toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})} (Bruxelles)</p>
        {i.live && i.state!=='libéré' && <><p>Rançon proposée · {i.demand} C. Contributions en réserve · {i.pledged} C.</p>
          {own && i.state==='incident' && ['évasion','reddition'].map(op=><Form key={op} action="corsaires" back={back} values={{...values,operation:op}}><Btn>{op==='évasion'?'Tenter de s’évader':'Entrer en négociation'}</Btn></Form>)}
          {(own||d.delegate) && i.state==='captif' && <><Form action="corsaires" back={back} values={{...values,operation:'contribuer',id:randomUUID()}}>
            <Select name="compte" label="Compte de la contribution" items={[[ 'personnel','Bourse personnelle'],...(d.delegate?[[ 'maison','Trésor de la Maison'] as [string,string]]:[])]} required/>
            <Input type="number" name="montant" label="Crédits à réserver" value={String(i.demand-i.pledged)} required/><Btn>Réserver la contribution</Btn></Form>
            <Form action="corsaires" back={back} values={{...values,operation:'négocier'}}><Input type="number" name="montant" label="Contre-offre en crédits" required/><Btn>Demander une médiation</Btn></Form></>}
          {staff && i.offer!==null && <Form action="corsaires" back={back} values={{...values,operation:'accepter-offre'}}><Btn>Accepter la contre-offre de {i.offer} C</Btn></Form>}
          {(own||staff) && <Form action="corsaires" back={back} values={{...values,operation:'sortir'}}><Btn quiet>Quitter immédiatement la rencontre</Btn></Form>}</>}</article>})}</Panel>
  </Page>
}
