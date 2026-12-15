import { commissionLink, formationArt, formationVisual, type FormationImage, type FormationKind } from '../lib/formation-art'
import { chartSeed } from '../lib/territory-geometry'

const tinctures:Record<string,string> = {valdrenn:'#71ae8f',ordan:'#e75559',aelys:'#b49acd',kryos:'#97bcca',varkhan:'#bb666e',sereim:'#779ed4'}
export const houseTint=(id:string)=>tinctures[id]??`hsl(${chartSeed(id)%360} 43% 66%)`
export { formationArt }
export function FormationPortrait({kind,unit,manage=false}:{kind:FormationKind;unit:{id:string;houseId:string;shield?:string|null;strength?:number;picture?:FormationImage;canCommission?:boolean};manage?:boolean}) {
  const visual=formationVisual(kind,unit.houseId,unit.picture)
  return <figure className="map-formation">
    <div className="formation-portrait" data-scene={visual.panel}><img src={visual.src} alt={visual.alt}/>
      <FormationPiece kind={kind} houseId={unit.houseId} shield={unit.shield} size={unit.strength}/></div>
    <figcaption className="formation-credit">{visual.signature?'Œuvre signée par '+visual.signature:visual.banner?'Maison '+visual.banner:'Illustration par défaut'}
      {manage && unit.canCommission && <> · <a href={commissionLink(unit.id)}>Commander une illustration</a></>}</figcaption>
  </figure>
}
export function forceSize(n:number,kind:'legion'|'flotte') {
  return n+' '+(kind==='flotte'?'escadre':'cohorte')+(n>1?'s':'')
}
function Hull({x,y,scale,tint}:{x:number;y:number;scale:number;tint:string}) {
  return <g transform={`translate(${x} ${y}) rotate(-39) scale(${scale})`} strokeLinejoin="round">
    <path d="M-14 -4L-20 -2L-15 0L-21 2L-14 4Z" fill="#8de0e0"/>
    <path d="M18 0L6 -3L-2 -8L-11 -7L-8 -3L-15 -4L-15 4L-8 3L-11 7L-2 8L6 3Z" fill={tint} stroke="#132432" strokeWidth="2"/>
    <path d="M17 0L1 -2L-3 -5L-9 -5L-5 -1L-14 0L-5 1L4 2Z" fill="#e1dcc8"/>
    <path d="M-9 5L-1 6L5 2L-4 3Z" fill="#203647"/>
    <path d="M-6 -1H5" stroke="#f8d699" strokeWidth="1.2"/>
  </g>
}
export function FormationPiece({kind,houseId,shield,size,x,y,width=42,height=36}:{
  kind:'legion'|'flotte';houseId:string;shield?:string|null;size?:number;x?:number;y?:number;width?:number;height?:number
}) {
  const tint=houseTint(houseId)
  return <svg className={'formation-piece '+kind} aria-hidden="true" focusable="false" x={x} y={y} width={width} height={height} viewBox="0 0 48 38">
    {kind==='flotte'?<>
      {(size??1)>=2 && <Hull x={32} y={27} scale={.65} tint={tint}/>}
      {(size??1)>=3 && <Hull x={13} y={12} scale={.55} tint={tint}/>}
      <Hull x={26} y={16} scale={1.04} tint={tint}/>{size===undefined&&<text x="40" y="12" textAnchor="middle" fill="#f3d09d" fontSize="12" fontWeight="bold">?</text>}
      {shield && <image href={shield} x="2" y="23" width="12" height="14"/>}
    </>:<>
      <path d="M7 34L34 34L32 36H6Z" fill="#111e2a" opacity=".8"/>
      <path d="M11 33V5" stroke="#18242c" strokeWidth="4"/><path d="M11 33V5" stroke="#edcd86" strokeWidth="2"/>
      <path d="M8.2 5L11 1L13.8 5L11 8Z" fill="#f3d695" stroke="#494135" strokeWidth=".7"/>
      <path d="M12 7Q20 4 28 8L40 8L34 14L39 19Q31 22 24 18L13 19Z" fill={tint} stroke="#11202a" strokeWidth="2"/>
      <path d="M14 8Q21 6 28 9L37 9" fill="none" stroke="#f1d7a1" strokeWidth="1.4"/>
      <path d="M17 9H29V20L23 25L17 20Z" fill="#142d36" stroke="#f0d7a0" strokeWidth="1.5"/>
      {shield && <image href={shield} x="17" y="9" width="12" height="14" preserveAspectRatio="xMidYMid meet"/>}
    </>}
  </svg>
}
