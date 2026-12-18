import { ransomDesk,ransomEnabled,settleSales } from '../lib/ransoms'
import { transaction } from '../lib/db'
import { randomUUID } from 'node:crypto'
import { notFound } from 'next/navigation'
import { allowed, pool, rows, type Actor } from '../lib/db'
import { corsairDesk } from '../lib/corsairs'
import { transportNetwork } from '../lib/marches'
import { Btn, Empty, Form, Input, Page, Panel, Select } from './shared'
import { FreightPreview } from './course-preview'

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
      {!prisons.length&&<Empty>Aucun prisonnier sous votre garde.</Empty>}
      {prisons.map(l=><article className="article" key={l.journey}>
        <h3>{l.traveller} · Maison {l.origin}</h3><p>Garde de la Maison {l.prison} jusqu’au {new Date(l.closes).toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})} (Bruxelles).</p>
        {(staff||!l.mine&&!chamber.jailed)&&<Form action="corsaires" back={back} values={{operation:'libérer-prise',voyage:l.journey,version:l.revision}}><Btn>Libérer immédiatement</Btn></Form>}
      </article>)}
    </Panel></section>}
    <Scene name="abordage" alt="Une capitaine corsaire et ses soldats investissent la galerie d’un paquebot stellaire."/>
    <p>En cas de capture, le signataire de la lettre de course reçoit le nom de votre personnage et sa Maison. Une évasion réussie préserve votre anonymat.</p>
    {staff && <Panel title="Enregistrer une compagnie corsaire"><Form action="corsaires" back={back} values={{operation:'compagnie',id:randomUUID()}}>
      <Input name="nom" label="Nom de la compagnie" required/><Select name="zone" label="Système d’activité" items={systems.map(s=>[s.id,s.name])} required/>
      <Input name="chance" type="number" label="Chance de rencontre par trajet admissible (%)" value="15" required/><Input name="capacite" type="number" label="Rencontres par cycle" value="1" required/>
      <Input name="prix" type="number" label="Coût de la lettre (C)" value="2" required/><Input name="rancon" type="number" label="Rançon maximale (C)" value="2" required/>
      <Input name="heures" type="number" label="Durée maximale de la scène (1 à 48 h)" value="24" required/><Btn>Enregistrer ce modèle</Btn></Form></Panel>}
    {!!d.companies.length && <Panel title="Conditions des rencontres"><p>{sales?'Pirates indépendants et corsaires peuvent attaquer. Le risque pirate de base est de 5 % pour une porte, 10 % pour deux et 15 % au-delà. Une flottille active de votre Maison sur l’itinéraire réduit le risque de 25 %, une seule fois. Le risque cumulé est plafonné à 40 %. Une couverture active réduit de moitié la probabilité de ciblage corsaire. Les prises entraînent des enchères de 24 heures. Protection initiale de 7 jours et immunité de 72 heures après libération.':'À chaque départ, vous êtes libre d’accepter ou de refuser une rencontre avec les corsaires. Vous pouvez vous retirer à tout moment. Toute contribution en crédits est facultative.'}</p>
      {d.companies.map(c=><article key={c.id}><h3>{c.name}</h3><p>{systemById.get(c.zone)?.name} · Chance de rencontre si un contrat vise votre Maison et que la compagnie est disponible · {c.chance} %. {sales?'Mise à prix · '+Math.max(1,c.ransom)+' C.':'Durée maximale · '+c.hours+' h. Rançon maximale · '+c.ransom+' C.'}</p></article>)}</Panel>}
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
