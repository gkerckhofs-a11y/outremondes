'use client'
import type { CSSProperties } from 'react'
import type { DrillFormation, DrillPhase, FormationDrill } from '../lib/formation-exercise'
import { forceSize, formationArt, FormationPiece, houseTint } from './formation-piece'

type Props={drill:FormationDrill;house:string;selected?:string;onHouse:(s:string)=>void;onPick:(unit:DrillFormation)=>void;phaseLink:(p:DrillPhase)=>string}
export function FormationGallery({drill,house,selected,onHouse,onPick,phaseLink}:Props) {
  const banners=drill.units.filter(u=>u.kind==='legion'),units=drill.units.filter(u=>u.houseId===house)
  return <section className="formation-gallery" aria-label="Forces des trois Maisons">
    <div className="drill-sequence"><nav aria-label="Étapes de la simulation">
      <a href={phaseLink('deploiement')} aria-current={drill.phase==='deploiement'?'step':undefined}>Déploiement</a>
      <span aria-hidden="true">→</span>
      <a href={phaseLink('bilan')} aria-current={drill.phase==='bilan'?'step':undefined}>Après la manœuvre</a>
    </nav><p>{drill.phase==='deploiement'?'Les Verrières stationnent sur Ilyne. Ordan garde Ronce. À Halys, Sereïm attend l’ouverture de la Porte vers Solance.':'Valdrenn occupe Ronce. Les Veilleurs d’Ordan se replient sur Sélas. Avec l’accord des Passeurs, la flottille de Sereïm rejoint Solance.'}</p></div>
    <div className="drill-banners" role="group" aria-label="Choisir une Maison">{banners.map(b=>
      <button key={b.houseId} onClick={()=>onHouse(b.houseId)} aria-pressed={house===b.houseId} style={{'--house-tint':houseTint(b.houseId)} as CSSProperties}>
        <img src={b.shield} alt=""/>{b.house}</button>)}</div>
    <div className="drill-cards">{units.map(u=><button key={u.id} onClick={()=>onPick(u)} aria-pressed={selected===u.id}
      aria-label={'Localiser '+u.name} className="drill-card" style={{'--house-tint':houseTint(u.houseId)} as CSSProperties}>
      <span className="drill-illustration"><img src={formationArt[u.kind].src} alt={formationArt[u.kind].alt}/><FormationPiece kind={u.kind} houseId={u.houseId} shield={u.shield} size={u.size} width={58} height={44}/></span>
      <span className="drill-caption"><small>{u.kind==='flotte'?'Flottille en orbite':'Légion au sol'}</small><strong>{u.name}</strong>
        <span>{u.place} · {forceSize(u.size,u.kind)}</span></span></button>)}</div>
  </section>
}
