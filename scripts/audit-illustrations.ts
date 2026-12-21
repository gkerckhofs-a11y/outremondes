import approved from '../data/iconographie-reemplois-historiques.json'
import {auditScopes,compareReuses,libraryAuditInventory,repeatedAssignments,reuseKey} from '../lib/illustration-audit'

const {list,scopes,variants,scenes}=await libraryAuditInventory()
const actual=repeatedAssignments(scopes)
if(new Set(approved.map(reuseKey)).size!==approved.length)throw Error('Inventaire des exceptions : entrée en double')
const {added,obsolete}=compareReuses(actual,approved)
const {duplicates,mismatched,assets}=await auditScopes(scopes,undefined,variants)
for(const r of added)console.error('NOUVEAU RÉEMPLOI · '+r.page+' · '+r.asset+'\n  '+r.first+'\n  '+r.second)
for(const r of obsolete)console.error('EXCEPTION À RETIRER · '+r.page+' · '+r.asset+'\n  '+r.first+'\n  '+r.second)
for(const r of duplicates)console.error('COPIE '+r.similarity.toUpperCase()+' · '+r.page+'\n  '+r.first.ref+' · '+r.first.asset+'\n  '+r.second.ref+' · '+r.second.asset)
for(const v of mismatched)console.error('VARIANTE NON CONFORME · '+v.ref+'\n  original : '+v.asset+'\n  variante : '+v.variant)
console.log(list.length+' livres/guides · '+scopes.length+' pages éditoriales · '+scenes+' scènes affichables · '+assets+' sources décodées · '+variants.length+' variantes contrôlées · '+actual.length+' paires de réemploi historiques ou candidates')
if(added.length||obsolete.length||duplicates.length||mismatched.length){
  console.error('ÉCHEC DE L’AUDIT · '+added.length+' nouveaux réemplois, '+obsolete.length+' exceptions devenues inutiles, '+duplicates.length+' copies sous des sources distinctes, '+mismatched.length+' variantes non conformes. Corriger l’association ou la ressource ; ne pas régénérer les exceptions.')
  process.exitCode=1
}else console.log('OK · aucun nouveau réemploi, aucune copie exacte ou quasi identique sous un autre nom.')
