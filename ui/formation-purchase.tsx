'use client'

import {useEffect,useState} from 'react'
import {formationVisual,recruitmentArt} from '../lib/formation-art'
import {projectCosts} from '../lib/economy-rules'

type Props={
  land:boolean;house:string;limit:number;size:number;pending:number;reinforce:boolean
  officers:{account:string;name:string}[];credits:number;alloys:number
}

export function FormationPurchase({land,house,limit,size,pending,reinforce,officers,credits,alloys}:Props){
  const [amount,setAmount]=useState(1),[art,setArt]=useState('maison'),[preview,setPreview]=useState('')
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview)},[preview])
  const kind=land?'legion':'flotte',cost=projectCosts[land?'légion':'escadre'],total=size+pending+amount
  const gallery={maison:formationVisual(kind,house),...recruitmentArt[kind]}
  const price=cost.C*amount,metal=cost.A*amount
  return <>
    {!reinforce&&<>
      <label>{land?'Nom de la légion':'Nom de la flotte'}<input name="nom" required maxLength={80}
        placeholder={land?'Les Lions de Meros':'Les Voiles de l’Aube'}/></label>
      <label>Devise (facultatif)<input name="devise" maxLength={90}/></label>
      <label>Histoire (facultatif)<textarea name="histoire" rows={3} maxLength={500}/></label>
      <fieldset className="recruit-art"><legend>Illustration de la formation</legend>
        {Object.entries(gallery).map(([id,image])=><label key={id}>
          <img alt={image.alt} src={image.src} data-scene={'panel' in image?image.panel:undefined} loading="lazy"/>
          <span><input type="radio" name="visuel" value={id} checked={art===id} onChange={()=>{setPreview('');setArt(id)}}/>
            {id==='maison'?'Illustration par défaut' : image.alt}</span>
        </label>)}
        <label className="recruit-import"><span><input type="radio" name="visuel" value="import" checked={art==='import'} onChange={()=>setArt('import')}/>Mon illustration</span></label>
      </fieldset>
      {art==='import'&&<>
        <label>JPEG, PNG ou WebP · 5 Mo maximum<input type="file" name="image" required accept="image/jpeg,image/png,image/webp"
          onChange={e=>{const file=e.target.files?.[0];setPreview(file?URL.createObjectURL(file):'')}}/></label>
        {preview&&<img className="recruit-preview" src={preview} alt="Aperçu de l’illustration"/>}
        <label><input type="checkbox" required name="accord" value="oui"/> Je suis l’auteur de cette image et j’autorise sa publication sous le nom de mon personnage.</label>
      </>}
      <label>{land?'Général':'Amiral'}<select name="officier" defaultValue="">
        <option value="">Nommer plus tard</option>
        {officers.map(o=><option key={o.account} value={o.account}>{o.name}</option>)}
      </select></label>
      <small>La nomination prend effet au cycle de livraison si le mandat militaire est actif et si le membre possède toujours Commandement.</small>
    </>}
    {land&&!reinforce?<strong>Première cohorte incluse · 1/3</strong>:
      <label>{land?'Cohortes à ajouter':reinforce?'Escadres à ajouter':'Escadres à construire'}
        <select name="effectif" value={amount} onChange={e=>setAmount(Number(e.target.value))}>
          {Array.from({length:limit},(_,i)=><option key={i} value={i+1}>{i+1}</option>)}
        </select>
      </label>}
    <div className="recruit-bill" aria-live="polite">
      <strong>Achat · {price} crédits et {metal} alliages</strong>
      <span>Effectif prévu · {total}/3{pending>0&&' (dont '+pending+' en attente)'}</span>
      <span>Entretien de référence par cycle · {total} C et {total} V</span>
      <span>Disponibles · {credits} C et {alloys} A sur ce fief</span>
      {(price>credits||metal>alloys)&&<strong>Ressources insuffisantes à ce jour.</strong>}
    </div>
    <small>Chaque unité est financée séparément à la clôture selon les ressources restantes.</small>
  </>
}
