'use client'
import { useEffect, useState } from 'react'

export function RpImagePicker({existing}: {existing?:string}) {
  const [preview,setPreview]=useState<string>()
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview)},[preview])
  return <div>
    <label>Image de la rencontre
      <input type="file" name="image" accept="image/jpeg,image/png,image/webp" onChange={event=>{
        const file=event.target.files?.[0]
        setPreview(file ? URL.createObjectURL(file) : undefined)
      }}/>
    </label>
    {(preview || existing) && <img className="possession-picture" src={preview || existing} alt="Aperçu de l’image"/>}
    {existing && <label><input type="checkbox" name="retirer_image" value="oui"/> Retirer l’image actuelle</label>}
  </div>
}
