'use client'
import { useEffect, useState } from 'react'
import type { EditionImage } from '../lib/edition-images'
import { imageUrl } from './edition-gallery'

function NewImage({ slot, remove }: { slot: number; remove: () => void }) {
  const [file,setFile] = useState<File>()
  const [preview,setPreview] = useState('')
  useEffect(() => {
    if (!file) { setPreview(''); return }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  },[file])
  return <fieldset><legend>Nouvelle illustration</legend>
    <label>Fichier image<input type="file" name={'illustration_' + slot} accept="image/jpeg,image/png,image/webp" required
      onChange={event => {
        const input = event.currentTarget, chosen = input.files?.[0]
        const message = chosen && (chosen.size < 1 || chosen.size > 5_000_000)
          ? 'Choisissez une image non vide de 5 Mo maximum.' : ''
        input.setCustomValidity(message)
        if (message) input.reportValidity()
        setFile(message ? undefined : chosen)
      }}/></label>
    {preview && <img className="edition-preview" src={preview} alt="Aperçu de l’image choisie"/>}
    <label>Légende<input name={'nouvelleLegende_' + slot} required maxLength={300}/></label>
    <label>Crédit ou provenance<input name={'nouveauCredit_' + slot} required maxLength={200}/></label>
    <label>Texte alternatif si la légende ne décrit pas l’image<input name={'nouvelAlt_' + slot} maxLength={400}/></label>
    <label>Après le paragraphe (facultatif)<input type="number" min="1" max="99999" name={'nouveauParagraphe_' + slot}/></label>
    <button type="button" className="button secondary" onClick={remove}>Annuler cet ajout</button>
  </fieldset>
}
function Existing({ work, version, image }: { work: string; version: number; image: EditionImage }) {
  const [removed,setRemoved] = useState(false)
  const n = image.position
  return <fieldset><legend>Illustration {n}</legend>
    <img className="edition-preview" src={imageUrl(work,version,n)} alt={image.alt}/>
    <label><input type="checkbox" name={'retirer_' + n} value="oui" checked={removed}
      onChange={e => setRemoved(e.target.checked)}/> Retirer de cette version</label>
    <label>Légende<input name={'legende_' + n} disabled={removed} defaultValue={image.caption} required maxLength={300}/></label>
    <label>Crédit ou provenance<input name={'credit_' + n} disabled={removed} defaultValue={image.credit} required maxLength={200}/></label>
    <label>Texte alternatif<input name={'alt_' + n} disabled={removed} defaultValue={image.alt} required maxLength={400}/></label>
    <label>Après le paragraphe (facultatif)<input name={'apres_' + n} type="number" min="1" max="99999" disabled={removed} defaultValue={image.afterParagraph || ''}/></label>
  </fieldset>
}
export function EditionImageInput({ work, version, images = [] }: { work?: string; version?: number; images?: EditionImage[] }) {
  const [slots,setSlots] = useState<number[]>([])
  return <section className="edition-input"><h3>Illustrations du texte</h3>
    <p>JPEG, PNG ou WebP, jusqu’à 5 Mo et 20 mégapixels par image. Vous pouvez ajouter quatre images par envoi. Un saut de ligne vide sépare deux paragraphes. Sans emplacement, l’image paraît en fin de texte.</p>
    {work && version && images.map(i => <Existing key={i.position} work={work} version={version} image={i}/>)}
    {slots.map(slot => <NewImage key={slot} slot={slot} remove={() => setSlots(current => current.filter(i => i !== slot))}/>)}
    {slots.length < 4 && <button type="button" className="button secondary"
      onClick={() => setSlots(current => [...current,[0,1,2,3].find(n => !current.includes(n))!])}>Ajouter une illustration</button>}
  </section>
}
