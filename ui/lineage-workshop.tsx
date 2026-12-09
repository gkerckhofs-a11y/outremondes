import { LineageResearchDesk } from './lineage-research'
import { notFound } from 'next/navigation'
import { publicCousins } from '../lib/genealogy'
import { publicFamily, publicLineageTrail } from '../lib/community'
import { one, pool, type Actor } from '../lib/db'
import { lineageRecipe, visibleLineagePeople, workshopPath } from '../lib/lineage-workshop'
import type { Professional } from '../lib/professional'
import { relativesUrl } from './lineage-explorer'
import { Empty, Page, Panel, Select, type Search } from './shared'

const fold=(value:string)=>value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('fr')
const focusUrl=(id:string,mode:string,depth:number)=>workshopPath+'?personne='+id+'&sens='+mode+'&profondeur='+depth+'#branche'

export async function LineageWorkshop({a,q}:{a:Actor;q:Search}) {
  const db=pool()
  const [player,recipe]=await Promise.all([one<Professional>(db,'SELECT * FROM pro_players WHERE account=$1',[a.id]),lineageRecipe(db)])
  if(q.vue==='recherches'){
    if(!recipe || !player)notFound()
    return <LineageResearchDesk a={a} p={player}/>
  }
  const people=await visibleLineagePeople(db)
  const term=(q.q||'').trim().slice(0,120), needle=fold(term)
  const choices=people.filter(p=>[p.nom,p.maison,...p.aliases].some(value=>fold(value||'').includes(needle)))
    .sort((a,b)=>a.nom.localeCompare(b.nom,'fr'))
  const person=people.find(p=>p.id===q.personne)
  if(q.personne && !person)notFound()
  const direction=q.sens==='descendance'?'descendance':'ascendance'
  const depth=q.profondeur==='1'?1:q.profondeur==='5'?5:3
  const [trail, acts, cousins]=await Promise.all([
    person?publicLineageTrail(db,person.id,direction,depth):[],
    person?publicFamily(db,person.id,true):[],
    person?publicCousins(db,person.id,true):[],
  ])
  return <Page title="Atelier des lignages" kicker="Registre de l’Imperium">
    <nav className="actions" aria-label="Parcours généalogiques">
      <a href="/jeu/registre">Mes actes de lignage</a>
      <a href="/personnage?onglet=famille">Préparer un rattachement ou une union</a>
      <a href="/bibliotheque/lignages">Lignages de l’Imperium</a>
      {recipe && player && <a href={workshopPath+'?vue=recherches'}>Commandes et recherches</a>}
    </nav>
    <Panel title="Explorer les lignages">
      <form className="form" action={workshopPath}>
        <label>Nom, alias public ou Maison<input type="search" name="q" defaultValue={term} maxLength={120}/></label>
        <button className="button secondary">Rechercher</button>
      </form>
      {term && (choices.length ? <ul className="lineage-members">{choices.slice(0,50).map(p=><li key={p.id}>
        <a href={focusUrl(p.id,direction,depth)}>{p.nom} · {p.maison}</a>
      </li>)}</ul> : <Empty>Aucun personnage visible ne correspond à cette recherche.</Empty>)}
      <form className="form" action={workshopPath+'#branche'}>
        <Select name="personne" label="Personnage à explorer" required value={person?.id}
          items={choices.map(p=>[p.id,p.nom+' · '+p.maison])}/>
        <Select name="sens" label="Parcours" value={direction} empty={null}
          items={[[ 'ascendance','Ascendance' ],[ 'descendance','Descendance' ]]}/>
        <Select name="profondeur" label="Profondeur" value={String(depth)} empty={null}
          items={[[ '1','Une génération' ],[ '3','Trois générations' ],[ '5','Cinq générations' ]]}/>
        <button className="button">Afficher la branche</button>
      </form>
    </Panel>
    {person && <Panel id="branche" title={person.nom}>
      <nav className="actions">
        <a href={relativesUrl(person.house,person.id)}>Ouvrir son entourage et sa Maison</a>
        <a href={workshopPath}>Revenir à la recherche</a>
      </nav>
      <h3>{direction==='ascendance'?'Ascendance':'Descendance'} attestée</h3>
      {!trail.length && <Empty>Aucun lien attesté accessible pour cette branche.</Empty>}
      {Array.from({length:depth},(_,i)=>i+1).map(generation=>{
        const group=trail.filter(relative=>relative.depth===generation)
        return group.length>0 && <section key={generation}><h4>Génération {generation}</h4>
          <ul className="lineage-members">{group.map(relative=><li key={relative.id}>
            <a href={focusUrl(relative.id,direction,depth)}>{relative.nom} · {relative.maison}</a>
          </li>)}</ul></section>
      })}
      <h3>Actes reconnus et sources</h3>
      {acts.length ? <ul>{acts.map(link=><li key={link.kind+link.a+link.b}>{link.kind} · {link.nom_a} et {link.nom_b}
        {link.union_year!=null && ' · an '+link.union_year}{link.source && ' · '+link.source}</li>)}</ul> : <p>Aucun acte accessible.</p>}
      <h3>Cousinage attesté</h3>
      {cousins.length ? <ul>{cousins.map(relative=><li key={relative.id+relative.ancestor}><a href={focusUrl(relative.id,'ascendance',depth)}>{relative.nom}</a>{' · ancêtre commun '}<a href={focusUrl(relative.ancestor,'descendance',depth)}>{relative.ancestor_name}</a></li>)}</ul>
        : <p>Aucun cousinage établi par les actes accessibles.</p>}
    </Panel>}
  </Page>
}
