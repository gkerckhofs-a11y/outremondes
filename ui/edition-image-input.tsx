'use client'
import { useEffect, useState } from 'react'

function NewImage({ slot, remove }: { slot: number; remove: () => void }) {
  const [file,setFile] = useState<File>()
  const [preview,setPreview] = useState('')
  useEffect(() => {
    if (!file) { setPreview(''); return }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  },[file])
  return <fieldset><legend>Nouvelle fresque</legend>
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
    <label>Titre de la fresque<input name={'nouvelleLegende_' + slot} required maxLength={300}/></label>
    <label>Crédit ou provenance<input name={'nouveauCredit_' + slot} required maxLength={200}/></label>
    <label>Description de l’image pour l’accessibilité<input name={'nouvelAlt_' + slot} required maxLength={400}/></label>
    <label>Après le paragraphe (facultatif)<input type="number" min="1" max="99999" name={'nouveauParagraphe_' + slot}/></label>
    <button type="button" className="button secondary" onClick={remove}>Annuler cet ajout</button>
  </fieldset>
}
export function EditionImageInput({ uploadChoice }: { uploadChoice: string }) {
  const [slots,setSlots] = useState<number[]>([])
  return <section className="edition-input"><h3>Déposer vos fresques</h3>
    <p>Les fresques portent la signature de votre personnage.</p>
    <p>JPEG, PNG ou WebP, jusqu’à 5 Mo et 20 mégapixels par image. Vous pouvez ajouter quatre images par envoi. Un saut de ligne vide sépare deux paragraphes. Sans emplacement, l’image paraît en fin de texte.</p>
    {slots.map(slot => <NewImage key={slot} slot={slot} remove={() => setSlots(current => current.filter(i => i !== slot))}/>)}
    <div className="actions">
      {slots.length < 4 && <button type="button" className="button secondary"
        onClick={() => setSlots(current => [...current,[0,1,2,3].find(n => !current.includes(n))!])}>Ajouter une fresque</button>}
      {slots.length > 0 && <button type="submit" className="button" name="choix" value={uploadChoice}>Signer et déposer les fresques</button>}
    </div>
  </section>
}
