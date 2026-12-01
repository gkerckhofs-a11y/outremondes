'use client'
import { useState } from 'react'
import { entryUrl } from '../lib/profession-guide'
type Job = { id: string; name: string; initial: string[]; options: string[] }
type Skill = { id: string; name: string; description: string }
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
  const [id, setId] = useState(job || ''),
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
      {j && (
        <>
          <a target="_blank" rel="noreferrer" href={entryUrl('metiers', j.id)}>
            Lire la fiche métier · {j.name} (nouvel onglet)
          </a>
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
