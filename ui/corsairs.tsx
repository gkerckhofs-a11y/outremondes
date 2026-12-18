import {figures,confinsPath} from '../lib/confins'
import {roleSheet} from '../lib/confins-scenes'
import {registry} from '../lib/course-companies'
import { ransomDesk,ransomEnabled,settleSales } from '../lib/ransoms'
import { transaction } from '../lib/db'
import { randomUUID } from 'node:crypto'
import { notFound } from 'next/navigation'
import { allowed, pool, rows, type Actor } from '../lib/db'
import { corsairDesk } from '../lib/corsairs'
import { transportNetwork } from '../lib/marches'
import { Btn, Empty, Form, Input, Page, Panel, Select } from './shared'
import { FreightPreview } from './course-preview'

function Banner({id}:{id:string}){
  const c=registry.find(b=>b.id===id)
  if(!c)return null
  return <div style={{display:'flex',gap:16,alignItems:'center'}}>
    <div style={{position:'relative',flexShrink:0,width:'min(30%,145px)'}}>
      <img src={c.portrait} alt={c.captain} loading="lazy" style={{width:'100%',aspectRatio:'3/4',objectFit:'cover',borderRadius:8,border:'1px solid #b48b51'}}/>
    <svg aria-hidden="true" viewBox="0 0 80 94" width="36" style={{position:"absolute",bottom:-5,right:-6}}>
      <path d="M3 4H77V89L40 71L3 89Z" fill={c.color} stroke="#b48b51" strokeWidth="2"/>
      <path d="M8 9H72V81L40 65L8 81Z" fill="none" stroke="#dcbe84"/>
      <path fillRule="evenodd" d={c.mark} fill="#f3d9a0"/>
    </svg></div>
    <div><strong>Capitaine {c.captain}</strong><br/><em>{c.ship}</em><p>{c.story}</p><a href={confinsPath+'/'+c.id}>Lire le portrait public</a></div>
  </div>
}
function Scene({name,alt}:{name:string;alt:string}){
  return <img src={'/art/course/'+name+'.webp'} alt={alt} loading="lazy"
    style={{width:'100%',display:'block',aspectRatio:'16/9',objectFit:'cover',borderRadius:'0.7rem',marginBlock:'1rem'}}/>
}

export async function Corsairs({a,staff=false}:{a:Actor;staff?:boolean}){
  const db=pool(),back=staff?'/regie/corsaires':'/jeu/corsaires'
  if(staff&&!await allowed(db,a,'régie'))notFound()
  const {systems,systemById}=await transportNetwork(db)
  await transaction(settleSales)
  const chamber=await ransomDesk(db,a),sales=await ransomEnabled(db)
  const auctions=chamber.lots.filter(l=>l.phase==='enchères'),prisons=chamber.lots.filter(l=>l.phase==='garde')
  const d=await corsairDesk(db,a,staff)
  const rivals=d.signer&&d.active?await rows(db,"SELECT id,name FROM houses WHERE listed AND id<>$1 AND state IN ('reconnu','historique') ORDER BY name",[d.m!.house]):[]
  return <Page title={staff?'Greffe des compagnies corsaires':'Lettres de course et voyages'}><nav className="subnav"><a href="/jeu/voyages">Voyages civils</a><a href="/jeu/missives">Missives</a><a href="#rancons">Chambre des Rançons</a><a href="#geoles">Geôles</a></nav>
    {staff&&<Panel title="Régime des nouvelles captures">
      <p>{sales?'Enchères ouvertes':'Scènes facultatives'}. Les prises déjà engagées conservent leurs règles.</p>
      <Form action="corsaires" back={back} values={{operation:'chambre',choix:sales?'fermer':'ouvrir'}}><Btn>{sales?'Revenir aux scènes facultatives':'Activer les enchères et le risque sur le fret local'}</Btn></Form>
    </Panel>}
    {<section id="rancons"><Panel title="La Chambre des Rançons">
      <Scene name="rancons" alt="La magistrate recueille les offres sous le portrait du captif."/>
      <p>Les offres sont anonymes. Une offre personnelle libère le captif. Une Maison étrangère qui remporte la vente obtient sa garde pour 72 heures au maximum. Le lieu de détention reste confidentiel.</p>
      <p>Les crédits restent réservés tant que vous êtes en tête. Dans les cinq dernières minutes, chaque surenchère ajoute cinq minutes, dans la limite de trente minutes supplémentaires.</p>
      {!auctions.length&&<Empty>Aucune rançon aux enchères.</Empty>}
      {auctions.map(l=><article id={'prise-'+l.journey} className="article" key={l.journey}>
        <h3>{l.traveller} · Maison {l.origin}</h3>
        <p>Mise à prix · {l.demand} C — {l.amount?'Meilleure offre · '+l.amount+' C':'Aucune offre'} {l.leading&&'· Vous êtes en tête'}</p>
        <p>Clôture · {new Date(l.closes).toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})} (Bruxelles)</p>
        {chamber.active&&(!chamber.jailed||l.mine)&&<Form action="corsaires" back={back} values={{operation:'enchérir',voyage:l.journey,version:l.revision}}>
          <Input name="montant" label="Votre offre en crédits" type="number" value={String(Math.max(l.demand,l.amount+1))} required/>
          <Select name="compte" label="Financement" items={chamber.manage&&!chamber.jailed?[['personnel','Personnel · libération'],['maison','Trésor de la Maison']]:[['personnel','Personnel · libération']]} required/>
          <Btn>{l.mine?'Racheter ma liberté':'Enchérir'}</Btn>
        </Form>}
      </article>)}
    </Panel></section>}
    {(prisons.length>0||chamber.manage||staff)&&<section id="geoles"><Panel title="Les Geôles">
      <Scene name="geoles" alt="Un prisonnier écrit dans une cellule du palais orbital."/>
      {chamber.manage&&!chamber.jailed&&<p>Les propositions restent entre les deux Conseils. Elles expirent avec la garde. Un échange libère les deux captifs simultanément. La Maison sollicitée choisit lequel de vos ressortissants elle libère en retour.</p>}
      {chamber.offers.map(o=>{
        const terms=o.terms_price===0?'Échange de prisonniers':o.terms_price+' C du trésor'
        const options=chamber.held.filter(h=>h.house===o.counterpart)
        const values={voyage:o.journey,version:o.revision}
        return <article className="article" key={o.journey}>
          <h3>{o.outgoing?'Offre transmise':'Proposition de la Maison '+o.keeper} · {o.traveller}</h3>
          <p>{terms} · Jusqu’au {new Date(o.closes).toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})} (Bruxelles)</p>
          {!o.outgoing&&(o.terms_price===0&&!options.length?<p>Aucun captif de cette Maison sous votre garde.</p>:
            <Form action="corsaires" back={back} values={{...values,operation:'accepter-accord'}}>
              {o.terms_price===0&&<Select name="contrepartie" label="Personnage à libérer en retour" required items={options.map(h=>[h.journey,h.traveller])}/>}
              <Btn>{o.terms_price===0?'Échanger les deux captifs':'Payer '+o.terms_price+' C et obtenir la libération'}</Btn>
            </Form>)}
          <Form action="corsaires" back={back} values={{...values,operation:o.outgoing?'retirer-accord':'refuser-accord'}}><Btn quiet>{o.outgoing?'Retirer la proposition':'Refuser'}</Btn></Form>
        </article>
      })}
      {!prisons.length&&<Empty>Aucun prisonnier sous votre garde.</Empty>}
      {prisons.map(l=><article className="article" key={l.journey}>
        <h3>{l.traveller} · Maison {l.origin}</h3><p>Garde de la Maison {l.prison} jusqu’au {new Date(l.closes).toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})} (Bruxelles).</p>
        {chamber.held.some(h=>h.journey===l.journey)&&!chamber.offers.some(o=>o.journey===l.journey)&&<details>
          <summary>Négocier avec la Maison {l.origin}</summary>
          <Form action="corsaires" back={back} values={{operation:'proposer-rançon',voyage:l.journey,version:l.revision}}>
            <Input label="Rançon en crédits" name="montant" type="number" required/><Btn>Proposer une rançon privée</Btn>
          </Form>
          <Form action="corsaires" back={back} values={{operation:'proposer-échange',voyage:l.journey,version:l.revision}}><Btn>Proposer un échange</Btn></Form>
        </details>}
        {(staff||!l.mine&&!chamber.jailed)&&<Form action="corsaires" back={back} values={{operation:'libérer-prise',voyage:l.journey,version:l.revision}}><Btn>Libérer immédiatement</Btn></Form>}
      </article>)}
    </Panel></section>}
    <Scene name="abordage" alt="Une capitaine corsaire et ses soldats investissent la galerie d’un paquebot stellaire."/>
    <p>En cas de capture, le signataire de la lettre de course reçoit le nom de votre personnage et sa Maison. Une évasion réussie préserve votre anonymat.</p>
    {staff&&<Panel title="Incarner un capitaine en rencontre">
      <p>Choisissez une fiche à remettre à la personne qui jouera le rôle. La fiche ne donne aucun accès au Nexus ni aux lettres de course.</p>
      {figures.map(c=><details key={c.id} className="record">
        <summary>{c.captain} · {c.ship}</summary>
        <p style={{whiteSpace:'pre-line'}}>{roleSheet(c)}</p>
        <div className="actions"><a href={c.href}>Portrait public</a>
        <a download={'Outreciel-'+c.id+'.txt'} href={'data:text/plain;charset=utf-8,'+encodeURIComponent(roleSheet(c))}>Télécharger la fiche de jeu</a></div>
      </details>)}
    </Panel>}
    {staff&&<Panel title="Les douze pavillons">
      <p>Choisissez le système d’activité de chaque compagnie pour ouvrir ses contrats. Les pavillons déjà enregistrés figurent dans les conditions des rencontres.</p>
      {registry.filter(b=>!d.companies.some(c=>c.banner===b.id)).map(b=><details key={b.id} className="record">
        <summary>{b.name} · {b.price} C</summary><Banner id={b.id}/>
        <p>Rencontre {b.chance} % · Limite de prises {b.capacity} · Mise à prix {b.ransom} C</p>
        <Form action="corsaires" back={back} values={{operation:'pavillon',pavillon:b.id}}>
          <Select name="zone" label="Système d’activité" items={systems.map(s=>[s.id,s.name])} required/><Btn>Enregistrer ce pavillon</Btn>
        </Form>
      </details>)}
    </Panel>}
    {staff && <Panel title="Enregistrer une compagnie corsaire"><Form action="corsaires" back={back} values={{operation:'compagnie',id:randomUUID()}}>
      <Input name="nom" label="Nom de la compagnie" required/><Select name="zone" label="Système d’activité" items={systems.map(s=>[s.id,s.name])} required/>
      <Input name="chance" type="number" label="Chance de rencontre par trajet admissible (%)" value="15" required/><Input name="capacite" type="number" label="Rencontres par cycle" value="1" required/>
      <Input name="prix" type="number" label="Coût de la lettre (C)" value="2" required/><Input name="rancon" type="number" label="Rançon maximale (C)" value="2" required/>
      <Input name="heures" type="number" label="Durée maximale de la scène (1 à 48 h)" value="24" required/><Btn>Enregistrer ce modèle</Btn></Form></Panel>}
    {!!d.companies.length && <Panel title="Conditions des rencontres"><p>{sales?'Pirates indépendants et corsaires peuvent attaquer. Le risque pirate de base est de 5 % pour une porte, 10 % pour deux et 15 % au-delà. Une flottille active de votre Maison sur l’itinéraire réduit le risque de 25 %, une seule fois. Le risque cumulé est plafonné à 40 %. Une couverture active réduit de moitié la probabilité de ciblage corsaire. Les prises entraînent des enchères de 24 heures. Protection initiale de 7 jours et immunité de 72 heures après libération.':'À chaque départ, vous êtes libre d’accepter ou de refuser une rencontre avec les corsaires. Vous pouvez vous retirer à tout moment. Toute contribution en crédits est facultative.'}</p>
      {d.companies.map(c=><article key={c.id}><h3>{c.name}</h3><Banner id={c.banner}/><p>{systemById.get(c.zone)?.name} · Chance de rencontre si un contrat vise votre Maison et que la compagnie est disponible · {c.chance} %. {sales?'Mise à prix · '+Math.max(1,c.ransom)+' C.':'Durée maximale · '+c.hours+' h. Rançon maximale · '+c.ransom+' C.'}</p></article>)}</Panel>}
    {d.signer && d.active && !!rivals.length && !!d.companies.length && <Panel title="Financer une lettre de course"><Form action="corsaires" back={back} values={{operation:'lettre',id:randomUUID(),cycle:d.n}}>
      <Select name="compagnie" label="Contrat pour le cycle" items={d.companies.map(c=>[c.id,c.name+' · '+systemById.get(c.zone)?.name+' · '+c.price+' C'])} required/>
      {sales&&<Select name="cible" label="Cibles autorisées" items={[['voyageurs','Voyageurs'],['fret','Convois de marchandises'],['mixte','Voyageurs et convois']]} required/>}
      <Select name="rivale" label="Maison visée" items={rivals.map(h=>[h.id,h.name])} required/><p>Les alliés et votre suzerain peuvent être visés. Le prix est versé à la signature. La compagnie vous est réservée pour ce cycle. Deux contrats par Maison, trois prises au maximum par compagnie. Votre trésor reçoit 60 % des rançons encaissées, arrondis au crédit inférieur, sauf si vous remportez la garde. {sales&&'Un espion de la Maison ciblée peut retrouver la signature du commanditaire. La même part du fret saisi revient à un dépôt de votre Maison dans le système, sous réserve de place et d’accès.'} {!sales&&'Seuls les voyageurs volontaires peuvent rencontrer la compagnie.'}</p><Btn>Signer la lettre confidentielle</Btn></Form></Panel>}
    {!!d.letters.length && <Panel title="Lettres consultables">{d.letters.map((l,i)=><p key={i}>Cycle {l.cycle} · {l.company} · {l.rival} · {l.scope} · Convois pillés {l.cargo_hits}</p>)}</Panel>}
    {d.incidents.some(i=>i.state==='captif'&&i.live)&&<Scene name="geoles" alt="Un prisonnier écrit une missive derrière la paroi de sa cellule orbitale."/>}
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
    {staff&&<><Panel title="Pillage des convois · Simulation">
      <Scene name="convoi" alt="Des corsaires détachent un conteneur d’un cargo au-dessus des anneaux d’une planète."/>
      <FreightPreview/>
    </Panel></>}
  </Page>
}
