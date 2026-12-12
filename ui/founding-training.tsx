
import { available, houseAccount, latestCycle } from '../lib/economy-ledger'
import { allowed, one, pool, rows, type Actor } from '../lib/db'
import { foundingTrial, foundingTrialAt, foundingTrialPath, foundingTrialTerms } from '../lib/founding-test-grants'
import { foundingHomeworlds } from '../lib/founding-training'
import { foundingHouses, launchMode } from '../lib/feudal-v54'
import { neighbours, systemById } from '../lib/gate-network'
import { porters, orbitalCycle } from '../lib/war-orbit'
import { Btn, Empty, Form, LinkBtn, Panel, Select } from './shared'

export async function FoundingTrainingPanel({a}:{a:Actor}) {
  const db=pool()
  if(!await allowed(db,a,'régie'))return null
  const [trial,cycle,phase]=await Promise.all([foundingTrial(db),latestCycle(db),launchMode(db)])
  const t=foundingTrialTerms
  const current=cycle?.trading&&await foundingTrialAt(db,cycle.number)
  const granted=Number((await one(db,"SELECT count(*)::int n FROM eco_operations WHERE kind='dotation-manoeuvres-joueur'"))?.n??0)
  const homes=await rows<{id:string;name:string;ancestral:string;house:string;profile:string|null;ready:boolean}>(db,`SELECT f.id,f.name,f.ancestral,h.name house,r.profile,
    (f.holder=f.ancestral AND f.controller=f.ancestral AND f.reserved_for IS NULL) ready
    FROM fiefs f JOIN houses h ON h.id=f.ancestral LEFT JOIN eco_world_records r ON r.fief=f.id
    WHERE f.ancestral=ANY($1::text[]) ORDER BY h.name`,[foundingHouses])
  const stock=trial?await Promise.all(homes.map(async h=>{
    const owner=houseAccount(h.ancestral)
    const units=await one(db,`SELECT count(u.id) FILTER(WHERE NOT g.orbital)::int land,
      count(u.id) FILTER(WHERE g.orbital)::int fleet FROM war_groups g
      LEFT JOIN war_units u ON u.army=g.id AND u.retired IS NULL WHERE g.house=$1`,[h.ancestral])
    return {...h,credits:await available(db,owner,'C'),v:await available(db,owner,'V',h.id),
      alloys:await available(db,owner,'A',h.id),nacre:await available(db,owner,'N',h.id),
      passes:await available(db,porters,'N',h.id),land:units?.land??0,fleet:units?.fleet??0}
  })):[]
  const fleets=current&&await orbitalCycle(db,cycle!.number)?await rows(db,`SELECT g.id,g.orbit,g.house,g.depot,h.name house_name,
    coalesce(nullif(g.display_name,''),g.id) label, p.destination,p.depot pass_depot,p.active
    FROM war_groups g JOIN houses h ON h.id=g.house
    LEFT JOIN war_passages p ON p.army=g.id AND p.cycle=$1
    WHERE g.orbit IS NOT NULL AND g.house=ANY($2::text[]) AND EXISTS(SELECT 1 FROM war_units u WHERE u.army=g.id AND u.retired IS NULL)
    ORDER BY h.name,g.orbit`,[cycle!.number,foundingHouses]):[]
  return <Panel id="manoeuvres-fondatrices" title="Manœuvres des six duchés">
    <p>Campagne d’exercice réelle sur les registres de l’Imperium. Les crédits et forces sont fictifs, les décisions modifient la campagne d’essai. Sauvegardez la base avant l’ouverture. Aucun retour automatique à l’état initial.</p>
    <p><strong>Dotation unique, par complément aux avoirs existants :</strong> {t.credits} C, {t.vivres} vivres, {t.alliages} alliages, {t.nacre} Nacre au fief ancestral, une légion, une flottille d’une escadre et un chantier naval si absents. Dépôt des Passeurs : {t.passeurs} Nacre par berceau. Enveloppe d’opérations : {t.budget} C par cycle (non cumulée à la trésorerie).</p>
    <p>Chaque personnage joueur actif et admissible des six duchés reçoit une seule fois un complément jusqu’à {t.personalCredits} crédits personnels et {t.personalAura} Aura disponibles. Les nouveaux personnages admissibles de cette phase le reçoivent à leur activation ou à l’ouverture suivante.</p>
    {!trial&&<>
      <p>Les quatre cycles d’exercice ouvrent l’Expansion gratuitement aux six duchés, sans modifier définitivement leur orientation ni ouvrir les inscriptions. Le profil de Meros est agricole, celui de Veyr industriel ; les autres productions restent celles déjà attestées.</p>
      <ul>{foundingHomeworlds.map(home=>{const found=homes.find(h=>h.id===home.fief&&h.ancestral===home.house);return <li key={home.house}>{found?.house||home.house} · {found?.name||home.fief} · {found?.ready?'Titre et contrôle reconnus':'À vérifier avant ouverture'} · {found?.profile||home.profile||'Profil non attesté'}</li>})}</ul>
      {phase==='public'?<Empty>L’ouverture publique interdit une nouvelle dotation fondatrice.</Empty>:cycle&&cycle.state!=='publié'?<Empty>Le cycle {cycle.number} doit être clôturé et publié normalement avant de lancer cette initialisation.</Empty>:
        <Form action="regie-manoeuvres" back={foundingTrialPath} values={{operation:'ouvrir'}}>
          <label><input type="checkbox" name="confirmer" value="oui" required/> Je confirme la sauvegarde et l’ouverture de la campagne d’exercice des six duchés, avec les dotations indiquées.</label>
          <Btn>Activer économie et Wargame · ouvrir le premier cycle</Btn>
        </Form>}
    </>}
    {trial&&<>
      <p><strong>Initialisée</strong> · cycles {trial.firstCycle} à {trial.lastCycle} · {granted} dotation(s) personnelle(s) comptabilisée(s). {current?'Exercice ouvert.':'Aucun cycle d’exercice ouvert actuellement.'}</p>
      {current&&<Form action="regie-manoeuvres" back={foundingTrialPath} values={{operation:'joueurs'}}><Btn quiet>Rapprocher les dotations des nouveaux joueurs actifs</Btn></Form>}
      <div className="table-scroll"><table><caption>Avoirs disponibles et forces actuellement en service</caption><thead><tr><th>Maison / fief</th><th>C</th><th>V</th><th>A</th><th>N</th><th>N Passeurs</th><th>Terre</th><th>Orbite</th></tr></thead><tbody>
        {stock.map(h=><tr key={h.id}><th scope="row">{h.house} · {h.name}</th><td>{h.credits}</td><td>{h.v}</td><td>{h.alloys}</td><td>{h.nacre}</td><td>{h.passes}</td><td>{h.land}</td><td>{h.fleet}</td></tr>)}
      </tbody></table></div>
      <div className="actions"><LinkBtn href="/regie/economie">Simuler et publier les cycles</LinkBtn><LinkBtn quiet href="/regie/table-de-guerre">Table de guerre</LinkBtn><LinkBtn quiet href={trial.pilot?'/regie/pilote?suivi='+trial.pilot:'/regie/pilote'}>Suivi et anomalies du pilote</LinkBtn></div>
      {fleets.length>0&&<><h3>Visas militaires des Passeurs</h3><p>Un passage par flottille et par cycle. Seules les liaisons directes sont proposées ; les autres conditions du moteur restent applicables.</p>{await Promise.all(fleets.map(async g=>{
        const local=await rows(db,'SELECT id,name FROM fiefs WHERE system_name=$1 ORDER BY name',[systemById.get(g.orbit)?.name||''])
        const destinations=(neighbours.get(g.orbit)||[]).map(id=>[id,systemById.get(id)!.name] as [string,string])
        const deposits=await Promise.all(local.map(async d=>[d.id,d.name+' · '+await available(db,porters,'N',d.id)+' N Passeurs'] as [string,string]))
        return <details className="record" key={g.id}><summary>{g.house_name} · {g.label} · {systemById.get(g.orbit)?.name||g.orbit}{g.active?' · Visa actif':''}</summary>
          {destinations.length>0&&deposits.length>0&&<Form action="orbite" back={foundingTrialPath} values={{operation:'passage',cycle:cycle!.number,groupe:g.id}}>
            <Select name="destination" label="Porte d’arrivée" items={destinations} value={g.destination||''} required/>
            <Select name="depot" label="Dépôt des Passeurs au départ" items={deposits} value={g.pass_depot||g.depot} required/>
            <Select name="actif" label="Visa" items={ [['oui','Autoriser'],['non','Révoquer']] } value="oui" required/><Btn>Enregistrer le visa</Btn>
          </Form>}
        </details>
      }))}</>}
    </>}
  </Panel>
}
