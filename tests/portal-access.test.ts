import test from 'node:test'
import assert from 'node:assert/strict'
import { portalLinks,publicPortalPath } from '../lib/portal-access'
const allowed=(path:string)=>publicPortalPath(path.split('/').filter(Boolean))
test('V5.4 : la lecture publique est limitée aux ouvrages et index autorisés',()=>{
  for(const path of ['/','/decouvrir','/premiers-pas','/maisons','/maisons/varkhan','/atlas','/atlas/systemes/veyr','/bibliotheque/mondes','/bibliotheque/monde-1','/bibliotheque/monde-9/p13','/regles','/regles/regles-vii/p4','/regles/numeros/103','/regles/lexique','/regles/metiers/intendant','/regles/competences/protocole']) assert.ok(allowed(path),path)
  for(const path of ['/premiers-pas/prive','/bibliotheque','/bibliotheque/monde-10','/bibliotheque/monde-1/articles','/bibliotheque/monde-1/p4/secret','/bibliotheque/mondes/x','/bibliotheque/articles/x','/bibliotheque/complaintes','/bibliotheque/wiki','/bibliotheque/contribuer','/bibliotheque/revelations','/bibliotheque/ecritures','/bibliotheque/lignages','/bibliotheque/armorial/atelier','/regles/articles/x','/regles/complaintes','/regles/regles-i/secret','/regles/metiers/intendant/secret','/personnages/x','/maisons/varkhan/lignage','/jeu/oracle','/institutions','/carte','/rencontres','/regie']) assert.ok(!allowed(path),path)
  assert.deepEqual(portalLinks,[['/premiers-pas','Premiers pas'],['/bibliotheque/mondes','Le Monde'],['/regles','Règles'],['/maisons','Maisons'],['/atlas','Atlas'],['/contact','Contact']])
  for (const [path] of portalLinks) assert.ok(allowed(path),path)
})
