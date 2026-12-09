import { pool, type Actor } from '../lib/db'
import { majorAchievementsOffice } from '../lib/major-achievements'
import { Btn, Form, Panel, Select } from './shared'

export async function MajorAchievementOffice({a}: {a: Actor}) {
  const results = await majorAchievementsOffice(pool(),a)
  if (!results.length) return null
  return <Panel title="Réalisations à qualifier">
    {results.map(r => <details className="record" key={r.kind+'/'+r.realization}>
      <summary>{r.title} · {r.kind} · cycle {r.cycle}</summary>
      <p>{r.name ?? 'Personnage'} · Référence du résultat {r.result}</p>
      {r.category ? <p>Prime {r.category} versée · {r.points} points.</p> : r.deceased ?
        <p>Le décès reconnu éteint la prime.</p> : !r.eligible ?
        <p>Le personnage ne peut pas recevoir la prime pour le moment.</p> :
        <Form action="régie-prime-réalisation" back="/regie/nexus" values={{type:r.kind,realisation:r.realization}}>
          <Select name="categorie" label="Qualification du résultat" required
            items={Object.entries(r.rates).map(([category,rate])=>[category,category+' · '+rate.points+' Aura'])}/>
          <label>Motif de la qualification<textarea name="motif" maxLength={1000} rows={3} required/></label>
          <label>Référence de la preuve, obligatoire pour une réalisation exceptionnelle<input name="preuve" maxLength={400}/></label>
          <Btn>Verser la prime de réalisation</Btn>
        </Form>}
    </details>)}
  </Panel>
}
