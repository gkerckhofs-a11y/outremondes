'use client'
import { useState } from 'react'
import { entryUrl } from '../lib/profession-guide'
type Job = { id: string; name: string; initial: string[]; options: string[] }
type Skill = { id: string; name: string; description: string }
const hooks:Record<string,string>={
  "INTENDANT": "un registre de vivres dont une page a disparu",
  "DIPLOMATE": "un traité portant deux sceaux ennemis",
  "HERAUT": "un blason revendiqué par deux héritiers",
  "COURTISAN": "une invitation au bal adressée à un défunt",
  "OFFICIER": "un ordre de repli que vous avez refusé",
  "NEGOCIANT": "une cargaison livrée avant son départ",
  "BANQUIER_COURTIER": "une dette effacée par un inconnu",
  "CHERCHEUR_ARCHIVISTE": "un fragment interdit des archives",
  "INGENIEUR_ARTISAN": "une machine qui reconnaît votre voix",
  "MEDECIN": "un patient sauvé sous un nom d’emprunt",
  "NAVIGATEUR_PASSEUR": "un passage que vous avez juré de taire",
  "EXPLORATEUR": "une balise allumée sur un monde désert",
  "MENESTREL_ARTISTE": "un portrait dont le modèle a disparu",
  "CHRONIQUEUR": "une dépêche que vous avez refusé de publier",
  "ECLAIREUR_COURTIER": "un message vendu à deux Maisons rivales",
  "DESSERVANT": "un verset absent des autres exemplaires",
  "ECUYER": "une lame confiée par votre maître",
  "GARDIEN_CEREMONIALS": "une préséance contestée devant la cour",
  "LEGIONNAIRE": "un camarade laissé derrière les lignes",
  "GARDE": "une porte ouverte durant votre garde",
  "DUELLISTE_COUR": "un duel gagné avec une arme empruntée",
  "LAME_LIBRE": "un contrat refusé au prix de votre exil"
}
export function JobPicker({
  jobs,
  skills,
  job,
  extra,
}: {
  jobs: Job[]
  skills: Skill[]
  job: string
  extra: string
}) {
  const [id, setId] = useState(jobs.some(j=>j.id===job)?job:''),
    [choice, setChoice] = useState(extra || '')
  const j = jobs.find((o) => o.id === id),
    get = (s: string) => skills.find((o) => o.id === s)
  return (
    <>
      <p>
        Tous les métiers, compétences et fonctions de ban sont ouverts à chaque personnage, quel que
        soit son genre.
      </p>
      <label>
        Métier civil
        <select
          name="métier"
          value={id}
          onChange={(e) => {
            setId(e.target.value)
            setChoice('')
          }}
        >
          <option value="">Choisissez votre métier</option>
          {jobs.map((j) => (
            <option key={j.id} value={j.id}>
              {j.name}
            </option>
          ))}
        </select>
      </label>
      {job==='GARDE'&&!id&&<p>La Garde est devenue une spécialisation. Choisissez Légionnaire pour vous y préparer.</p>}
      {id==='LEGIONNAIRE'&&<p>Vous pourrez servir dans une légion et accéder à la Garde de Maison après trois missions reconnues, une formation et un serment.</p>}
      {j && (
        <>
          <a target="_blank" rel="noreferrer" href={entryUrl('metiers', j.id)}>
            Lire la fiche métier · {j.name} (nouvel onglet)
          </a>
          {hooks[j.id]&&<details className="record">
            <summary>Besoin d’inspiration ? · {j.name}</summary>
            <p>Imaginez {hooks[j.id]}. Qui vous a aidé ? Qui aurait intérêt à vous faire taire ?</p>
            <p>Pour vos trois rumeurs, racontez une faveur rendue, laissez planer un doute sur votre rôle et indiquez où rencontrer un témoin.</p>
          </details>}
          <fieldset>
            <legend>Compétences initiales</legend>
            {j.initial.map((s) => (
              <div key={s}>
                <b>{get(s)?.name}</b> · {get(s)?.description}
              </div>
            ))}
          </fieldset>
          <label>
            Compétence complémentaire
            <select name="complément" value={choice} onChange={(e) => setChoice(e.target.value)}>
              <option value="">Choisissez une compétence</option>
              {j.options.map((s) => (
                <option key={s} value={s}>
                  {get(s)?.name}
                </option>
              ))}
            </select>
          </label>
          {choice && <p>{get(choice)?.description}</p>}
        </>
      )}
    </>
  )
}
