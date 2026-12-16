import assert from 'node:assert/strict'
import { test } from 'node:test'
import { destinations, playerSection } from '../lib/player-routes'
import { palaceContext } from '../lib/palace-routes'
import { libraryTabs, sectionNavigation } from '../lib/section-navigation'
import { encounterCategories, formats, encounterModeChoices, encounterMode, validEncounterMode, meetingAttendanceAura } from '../lib/encounter-formats'

const flags={oracle:true,scriptures:true,pilot:true}
function context(url:string, options=flags) {
  const {pathname,searchParams}=new URL(url,'https://outreciel.invalid')
  const palace=palaceContext(pathname,searchParams,'varkhan')
  const primary=palace?'house':playerSection(pathname,searchParams.get('vue'),'varkhan',searchParams.get('origine'))
  const plan=sectionNavigation(primary,pathname,searchParams,options)
  return [primary,plan?.current,plan?.subCurrent,plan] as const
}
test('V6.2 : six entrées principales, Atlas impérial et commandement distincts',()=>{
  assert.deepEqual(destinations.map(d=>d.id),['today','person','house','atlas','court','books'])
  assert.deepEqual(context('/atlas').slice(0,3),['atlas','carte',undefined])
  assert.deepEqual(context('/atlas/ronce?palais=domaines').slice(0,3),['atlas','mondes',undefined])
  assert.deepEqual(context('/atlas/reseau').slice(0,3),['atlas','voyages',undefined])
  assert.equal(context('/carte?monde=ronce&palais=domaines')[0],'house')
  assert.equal(context('/carte/manoeuvres')[0],'house')
  assert.equal(context('/decouvrir/campagne-de-ronce')[0],'house')
  for(const path of ['/jeu/table-de-guerre','/jeu/ma-maison?onglet=guerre','/jeu/armees','/jeu/flottilles'])
    assert.equal(context(path)[0],'house',path)
})
test('V5.2 : les routes des Chambres, de la cour et des rencontres conservent leurs onglets',()=>{
  for(const [path,tab,room] of [
    ['/institutions/couronne','institutions','couronne'],
    ['/institutions/gouvernement','institutions','gouvernement'],
    ['/jeu/casting','institutions','dynasties'],
    ['/jeu/politique?vue=lois&chambre=lords','politique','lords'],
    ['/jeu/politique?vue=lois&chambre=guildes','politique','guildes'],
    ['/jeu/politique?vue=agora','politique','agora'],
    ['/jeu/politique?vue=saison','rencontres','avenir'],
    ['/jeu/rencontres?rencontre=abc&vue=programme','rencontres','avenir'],
    ['/jeu/rencontres?vue=rendez-vous','rencontres','avenir'],
    ['/rencontres','rencontres','avenir'],
    ['/rencontres?vue=proposer&type=Expédition','rencontres','proposer'],
    ['/contact?vue=proposer','rencontres','proposer'],
    ['/jeu/encheres','cour','encheres'],
    ['/gazette','actualites','gazette'],
  ]) assert.deepEqual(context(path).slice(0,3),['court',tab,room],path)
})
test('V5.2 : la Bibliothèque garde le contexte du catalogue aux ouvrages et à l’Oracle',()=>{
  for(const [path,tab,room] of [
    ['/bibliotheque/monde-9/p13','monde','livres'],
    ['/regles/regles-i/p4','regles','guides'],
    ['/regles/numeros/103','regles','index'],
    ['/regles/lexique','regles','lexique'],
    ['/regles/metiers/intendant?origine=personnage','encyclopedie','metiers'],
    ['/bibliotheque/wiki/protocole','encyclopedie','wiki'],
    ['/bibliotheque/lignages/varkhan','archives','lignages'],
    ['/maisons/varkhan/lignage','archives','lignages'],
    ['/bibliotheque/armorial/atelier','archives','armorial'],
    ['/bibliotheque/articles/abc?collection=complaintes','archives','complaintes'],
    ['/jeu/oracle?origine=personnage','oracle','interroger'],
    ['/jeu/oracle?vue=versets','oracle','recueil'],
    ['/bibliotheque/ecritures?chapitre=1','oracle','ecritures'],
    ['/bibliotheque/revelations/REV-000001','oracle','revelations'],
    ['/bibliotheque/revelations?vue=dossiers','oracle','dossiers'],
  ]) assert.deepEqual(context(path).slice(0,3),['books',tab,room],path)
  assert.equal(context('/jeu/ma-maison/lignage')[0],'house')
  assert.equal(context('/jeu/registre')[0],'house')
})
test('V5.2 : droits et anciens liens ne sont pas confondus avec la navigation',()=>{
  const closed={oracle:false,scriptures:false,pilot:false}
  assert.deepEqual(libraryTabs(closed).find(t=>t.id==='oracle'),{id:'oracle',label:'L’Oracle',href:'/jeu/oracle',symbol:'✧'})
  assert.deepEqual(context('/jeu/oracle',closed)[3]!.subItems!.map(t=>t.id),['interroger'])
  const sacred=context('/bibliotheque/ecritures',{...closed,scriptures:true})[3]!
  assert.equal(sacred.current,'oracle')
  assert.deepEqual(sacred.subItems!.map(t=>t.id),['interroger','ecritures'])
  assert.deepEqual(context('/jeu/oracle?vue=versets',closed).slice(0,3),['books','oracle','interroger'])
  assert.deepEqual(context('/rencontres',closed)[3]!.subItems!.map(t=>t.id),['avenir'])
  assert.deepEqual(context('/rencontres')[3]!.subItems!.map(t=>t.id),['avenir','proposer'])
  assert.deepEqual(context('/jeu/politique?vue=lettre').slice(0,2),['mail','historique'])
  assert.deepEqual(context('/jeu/correspondances?onglet=envoyees').slice(0,2),['mail','envoyees'])
  assert.deepEqual(context('/jeu/correspondances')[3]?.items.map(i=>i.id),['rediger','recues','envoyees','bloques'])
  for(const path of ['/jeu/professions','/jeu/ateliers','/jeu/sante'])
    assert.equal(context(path)[0],'person')
  for(const [path,tab] of [['/jeu/voyages','voyages'],['/jeu/exploration','expeditions'],['/jeu/secrets','astrolabe']])assert.deepEqual(context(path).slice(0,3),['atlas',tab,undefined])
  for(const url of ['/jeu/vie-imperiale','/bibliotheque','/jeu/correspondances','/jeu/oracle','/atlas']) {
    const plan=context(url)[3]!
    for(const entries of [plan.items,plan.subItems||[]]) {
      assert.equal(new Set(entries.map(t=>t.id)).size,entries.length)
      assert.equal(new Set(entries.map(t=>t.href)).size,entries.length)
    }
  }
})

test('V5.2.2 : les familles couvrent les 20 formats historiques sans modifier leur identifiant',()=>{
  const keys=encounterCategories.flatMap<string>(group=>group.types.map(([kind])=>kind))
  assert.equal(keys.length,20)
  assert.equal(new Set(keys).size,keys.length)
  assert.deepEqual([...keys].sort(),Object.keys(formats).sort())
})

test('V5.2.2 : les deux expériences gardent tous les formats et la même prime de présence',()=>{
  const union=new Set([...encounterModeChoices.salon,...encounterModeChoices.aventure].map(([id])=>id))
  assert.deepEqual([...union].sort(),Object.keys(formats).sort())
  assert.equal(validEncounterMode('salon','Expédition'),false)
  assert.equal(validEncounterMode('aventure','Bal'),false)
  assert.equal(validEncounterMode('aventure','Format libre'),true)
  assert.equal(validEncounterMode('salon','Format libre'),true)
  assert.equal(encounterMode(undefined,'Expédition'),'aventure')
  assert.equal(encounterMode(undefined,'Bal'),'salon')
  assert.equal(meetingAttendanceAura,5)
})
