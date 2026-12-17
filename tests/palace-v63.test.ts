import { test } from 'node:test'
import assert from 'node:assert/strict'
import { administrationHref, administrationRoom, administrationRooms, councilRoom, claimsPath, diplomaticActsPath, houseActsPath, domainRoom, domainRooms, palaceContext, palaceHref, palaceTabs, stewardshipRoom, stewardshipRooms, warRoom, warRooms } from '../lib/palace-routes'

const url=(href:string)=>new URL(href,'https://outreciel.be')
const context=(href:string)=>{const u=url(href);return palaceContext(u.pathname,u.searchParams,'aelys')}
test('V6.3 : le palais accueille et conserve les sept espaces et anciens liens',()=>{
  assert.equal(context(palaceHref('accueil')),'accueil')
  assert.equal(palaceTabs.length,7)
  for(const [id] of palaceTabs)assert.equal(context(palaceHref(id)),id)
  assert.equal(context('/jeu/ma-maison?onglet=synthese'),'intendance')
  assert.equal(context('/jeu/ma-maison?onglet=gestion'),'compagnons')
  assert.equal(context('/jeu/intendance?vue=personnel'),null)
  assert.equal(context('/jeu/ma-maison/lignage'),'archives')
  assert.equal(context('/jeu/ma-maison?onglet=lignage'),'archives')
  assert.equal(context('/jeu/ma-maison?onglet=archives&salon=lignage'),'archives')
  assert.equal(context('/maisons/autre/lignage?palais=lignage'),null)
})
test('V6.3 : les dossiers conservent leur niveau de navigation',()=>{
  for(const [id] of administrationRooms){const u=url(administrationHref(id));assert.equal(context(u.href),'compagnons');assert.equal(administrationRoom(u.pathname,u.searchParams),id)}
  for(const [id,,href] of stewardshipRooms){const u=url(href);assert.equal(context(href),'intendance');assert.equal(stewardshipRoom(u.pathname,u.searchParams),id)}
  for(const [id,,href] of warRooms){const u=url(href);assert.equal(context(href),'guerre');assert.equal(warRoom(u.pathname,u.searchParams),id)}
  assert.equal(stewardshipRoom('/jeu/intendance',new URLSearchParams('vue=argentier')),'tresorerie')
  assert.equal(stewardshipRoom('/jeu/ma-maison',new URLSearchParams('onglet=intendance&cycle=2')),'journal')
  assert.equal(councilRoom('/jeu/politique',new URLSearchParams('vue=conseil&salon=scrutins&dossier=abc')),'scrutins')
})

test('V6.3 : les revendications rejoignent les domaines sans changer les routes des expéditions',()=>{
  assert.equal(claimsPath,'/jeu/ma-maison?onglet=domaines&salon=revendications')
  assert.equal(domainRooms.length,2)
  for(const [id,,href] of domainRooms){const u=url(href);assert.equal(context(href),'domaines');assert.equal(domainRoom(u.searchParams),id)}
  assert.equal(context('/jeu/professions?vue=expeditions'),null)
  assert.equal(context('/atlas?vue=decouvertes'),null)
})

test('Le registre des actes reste dans Ma Maison → Intendance',()=>{
 assert.equal(houseActsPath,'/jeu/ma-maison?onglet=intendance&salon=actes')
 const u=url(houseActsPath)
 assert.equal(context(houseActsPath),'intendance')
 assert.equal(stewardshipRoom(u.pathname,u.searchParams),'actes')
})

test('Les projets de traités restent dans la Diplomatie du Conseil',()=>{
 const u=url(diplomaticActsPath)
 assert.equal(context(diplomaticActsPath),'conseil')
 assert.equal(councilRoom(u.pathname,u.searchParams),'diplomatie')
})

test('Le casting reste dans Recrutement, y compris via un ancien lien',()=>{
  const u=url(administrationHref('casting')+'&role=aldric')
  assert.equal(administrationRoom(u.pathname,u.searchParams),'recrutement')
  assert.equal(administrationRoom('/recrutement',new URLSearchParams()),'recrutement')
  assert.ok(!administrationRooms.some(([id])=>String(id)==='casting'))
})
