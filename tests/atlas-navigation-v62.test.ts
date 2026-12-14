import test from 'node:test'
import assert from 'node:assert/strict'
import {atlasResumeHref,atlasSection,atlasTabs,atlasView,atlasWarHref,atlasWorldHref} from '../lib/atlas-routes'
import {playerSection} from '../lib/player-routes'
import {characterContext} from '../lib/character-routes'
import {sectionNavigation,courtTabs,libraryCollections} from '../lib/section-navigation'
import {palaceContext} from '../lib/palace-routes'
import {publicPortalPath} from '../lib/portal-access'
import {safePath} from '../lib/db'
import {atlasSecretTabs,isResearchView,researchHome,researchTabs,secretHref} from '../lib/secrets-navigation'

test('Atlas impérial : six entrées et classement cohérent des URL existantes',()=>{
 const expected=[
  ['/atlas',null,'carte'],['/atlas','classique','carte'],['/atlas','observatoire','carte'],
  ['/atlas/systemes/meros',null,'carte'],['/atlas/ronce',null,'mondes'],
  ['/atlas','mondes','mondes'],['/atlas','decouvertes','decouvertes'],
  ['/atlas/reseau',null,'voyages'],['/jeu/voyages',null,'voyages'],
  ['/jeu/secrets',null,'astrolabe'],['/jeu/secrets','astrolabe','astrolabe'],
  ['/jeu/secrets','gazette','astrolabe'],['/jeu/secrets','expeditions','expeditions'],
  ['/jeu/exploration',null,'expeditions'],['/jeu/professions','expeditions','expeditions'],
 ] as const
 assert.equal(atlasTabs.length,6)
 assert.equal(courtTabs.length,7)
 assert.ok(courtTabs.some(t=>t.label==='Atlas'&&t.href==='/atlas'))
 assert.ok(!courtTabs.some(t=>t.label==='Carte stratégique'))
 for(const [path,view,tab] of expected){
  assert.equal(atlasSection(path,view),tab)
  assert.equal(playerSection(path,view,'varkhan','personnage'),'court')
  assert.equal(characterContext(path,view,'personnage'),undefined)
  const q=new URLSearchParams(view?{vue:view}:{})
  const plan=sectionNavigation('court',path,q,{oracle:true,pilot:true})
  assert.equal(plan?.current,'atlas')
  assert.equal(plan?.subCurrent,tab)
  assert.deepEqual(plan?.subItems?.map(i=>i.id),atlasTabs.map(t=>t[0]))
 }
 assert.equal(playerSection('/jeu/secrets','echoppes','varkhan'),'person')
 assert.equal(playerSection('/jeu/professions','sciences','varkhan'),'person')
 assert.equal(playerSection('/bibliotheque/mondes',null,'varkhan'),'books')
 assert.equal(playerSection('/jeu/comptoirs-imperium',null,'varkhan'),'person')
 assert.ok(libraryCollections.some(c=>c.id==='monde'))
})

test('L’Atlas ouvre le réseau en 3D et respecte les favoris de la carte classique', () => {
  const view = (search: string) => {
    const query = new URLSearchParams(search)
    return atlasView(key => query.get(key))
  }
  for (const search of ['', '?vue=carte', '?systeme=meros', '?monde=ronce', '?vue=observatoire']) {
    assert.equal(view(search), 'observatoire')
  }
  for (const search of ['?vue=classique', '?selection=%22meros%22', '?systeme=%22meros%22', '?zoom=1.5', '?recherche=%22Ronce%22']) {
    assert.equal(view(search), 'classique')
  }
  assert.equal(view('?vue=mondes&recherche=%22Ronce%22'), 'mondes')
  assert.equal(view('?vue=decouvertes'), 'decouvertes')
})

test('Un lien de reprise garde la position sans recopier les autres paramètres', () => {
  assert.equal(atlasResumeHref(''), '/atlas')
  assert.equal(atlasResumeHref('?galaxie=1&monde=ronce'), '/atlas')
  assert.equal(atlasResumeHref('?systeme=meros'), '/atlas?vue=observatoire&systeme=meros')
  assert.equal(atlasResumeHref('?systeme=meros&monde=ronce&retour=/jeu'), '/atlas?vue=observatoire&monde=ronce')
  assert.equal(atlasResumeHref('?vue=observatoire'), '/atlas?vue=observatoire')
  assert.equal(atlasResumeHref('?retour=/jeu'), '/atlas')
})

test('Atlas et commandement : même identifiant de monde, routes militaires préservées',()=>{
 const href=atlasWarHref('meros','ronce'),u=new URL(href,'https://outreciel.be')
 assert.equal(u.pathname,'/jeu/ma-maison')
 assert.equal(u.searchParams.get('onglet'),'guerre')
 assert.equal(u.searchParams.get('systeme'),'meros')
 assert.equal(u.searchParams.get('monde'),'ronce')
 assert.equal(palaceContext(u.pathname,u.searchParams,'varkhan'),'guerre')
 assert.equal(atlasWorldHref(u.searchParams.get('monde')!),'/atlas/ronce')
 assert.equal(safePath(href),href)
 assert.equal(playerSection('/carte',null,'varkhan'),'house')
 assert.equal(playerSection('/carte/manoeuvres',null,'varkhan'),'house')
 assert.equal(playerSection('/jeu/table-de-guerre',null,'varkhan'),'house')
 assert.equal(atlasSection('/carte',null),undefined)
})

test('Les nouveaux liens ne rendent publiques ni les opérations ni les secrets',()=>{
 assert.equal(publicPortalPath(['atlas']),true)
 assert.equal(publicPortalPath(['atlas','systemes','meros']),true)
 assert.equal(publicPortalPath(['atlas','ronce']),true)
 assert.equal(publicPortalPath(['jeu','secrets']),false)
 assert.equal(publicPortalPath(['jeu','voyages']),false)
 assert.equal(publicPortalPath(['jeu','exploration']),false)
 assert.equal(publicPortalPath(['jeu','professions']),false)
 assert.equal(publicPortalPath(['regie','secrets']),false)
 assert.equal(publicPortalPath(['carte']),false)
})

test('Les dossiers personnels rejoignent Mon Nexus et gardent leurs anciennes URL',()=>{
 assert.equal(researchHome,'/jeu/secrets?vue=recherches')
 assert.deepEqual(researchTabs.map(t=>t[0]),['recherches','curiosites','carnet','localisations','transmissions','cercles'])
 for(const [view] of researchTabs){
  const u=new URL(secretHref(view),'https://outreciel.be')
  assert.equal(u.pathname,'/jeu/secrets')
  assert.equal(u.searchParams.get('vue'),view)
  assert.equal(safePath(u.pathname+u.search),u.pathname+u.search)
  assert.equal(isResearchView(view),true)
  assert.equal(atlasSection(u.pathname,view),undefined)
  assert.equal(characterContext(u.pathname,view),'nexus')
  assert.equal(playerSection(u.pathname,view,'varkhan'),'person')
  assert.equal(publicPortalPath(['jeu','secrets']),false)
 }
 assert.deepEqual(atlasSecretTabs.map(t=>t[0]),['astrolabe','gazette'])
 for(const [view] of atlasSecretTabs){
  assert.equal(isResearchView(view),false)
  assert.equal(atlasSection('/jeu/secrets',view),'astrolabe')
  assert.equal(characterContext('/jeu/secrets',view),undefined)
 }
 assert.equal(atlasSection('/jeu/secrets','expeditions'),'expeditions')
 assert.equal(isResearchView('echoppes'),false)
 assert.equal(playerSection('/atlas','observatoire','varkhan'),'court')
})
