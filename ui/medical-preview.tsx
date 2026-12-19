'use client'
import {useState} from 'react'
import {preview} from '../lib/medical-preview'
export function MedicalPreview(){
 const [active,setActive]=useState(20),[cases,setCases]=useState(1),[level,setLevel]=useState(2)
 const [imperial,setImperial]=useState(false),[ship,setShip]=useState(false)
 const result=preview(active,cases,level,imperial)
 return <details><summary>Exercice du Collège · alertes et quarantaines</summary>
   <p>Simulation locale à seuils provisoires. Aucun dossier, ordre ou déplacement ne sera modifié.</p>
   <label>Lieu <select value={ship?'bord':'sol'} onChange={e=>setShip(e.target.value==='bord')}><option value="sol">Planète</option><option value="bord">Vaisseau</option></select></label>
   <label>Population active <input type="number" min={1} value={active} onChange={e=>setActive(Number(e.target.value))}/></label>
   <label>Cas en jeu <input type="number" min={0} max={active} value={cases} onChange={e=>setCases(Number(e.target.value))}/></label>
   <label>Indice du milieu (1 à 6) <input type="number" min={1} max={6} value={level} onChange={e=>setLevel(Number(e.target.value))}/></label>
   <label><input type="checkbox" checked={imperial} onChange={e=>setImperial(e.target.checked)}/> Intervention impériale simulée</label>
   <p aria-live="polite">{result?result.alert+' · Risque de base '+result.risk+' %'+(result.review?(ship?' · Étudier un maintien en orbite avec accès aux secours.':' · Soumettre au seigneur une mesure temporaire avec sauf-conduit médical.'):' · Aucune quarantaine recommandée.'):'Vérifiez les effectifs et le niveau.'}</p>
 </details>
}