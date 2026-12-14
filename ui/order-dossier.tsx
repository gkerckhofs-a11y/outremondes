import type {ReactNode} from 'react'

export function OrderDossierHeader({kind,cycle,revision,draft,formation,origin,mode}:{kind:string;cycle:number;revision:number;draft?:boolean;formation?:string;origin?:string;mode?:string}){
 return <header className="order-dossier-header">
  <div className="order-dossier-seal" aria-hidden="true">✦</div>
  <div className="order-dossier-title"><small>ÉTAT-MAJOR · INSTRUCTIONS CONFIDENTIELLES</small><strong>{kind}</strong>{formation&&<span>{formation}</span>}</div>
  <dl><div><dt>Cycle</dt><dd>{cycle}</dd></div><div><dt>Statut</dt><dd>{draft?'Brouillon personnel':revision?'Scellé · v'+revision:'À préparer'}</dd></div>{origin&&<div><dt>Position initiale</dt><dd>{origin}</dd></div>}{mode&&<div><dt>Doctrine</dt><dd>{mode}</dd></div>}</dl>
 </header>
}
export function OrderSection({number,title,children}:{number:string;title:string;children:ReactNode}){
 return <section className="order-dossier-section"><h3><span aria-hidden="true">{number}</span>{title}</h3>{children}</section>
}
export function OrderSummary({action,target,retreat,children}:{action:string;target?:string;retreat?:string;children:ReactNode}){
 return <div className="order-dossier-summary" role="status"><small>RÉCAPITULATIF DE MISSION</small><strong>{action}</strong>{target&&<p>Objectif · {target}</p>}{retreat&&<p>Repli · {retreat}</p>}{children}</div>
}
