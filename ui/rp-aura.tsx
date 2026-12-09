import { randomUUID } from 'node:crypto'
import { notFound } from 'next/navigation'
import { one, pool, type Actor } from '../lib/db'
import { grantDirectory, grantReasons, rpAuraOffice } from '../lib/rp-aura'
import { uuid } from '../lib/politics'
import { Area, Btn, Empty, Form, Input, Panel, Select, type Search } from './shared'

export async function RpAuraGrants({a,q}: {a:Actor;q:Search}) {
  const db=pool()
  if ((q.personne && !uuid(q.personne)) || (q.dossier && !uuid(q.dossier))) notFound()
  const directory=await grantDirectory(db,a,q.q || '',q.personne)
  const pending=q.dossier ? await one(db,`SELECT g.*,p.sheet->>'nom' name FROM rp_aura_grants_v51 g
    JOIN people p ON p.id=g.person WHERE g.id=$1 AND g.agent=$2`,[q.dossier,a.id]) : null
  if (q.dossier && !pending) notFound()
  return <Panel title="Attribuer de l’Aura" id="attribution">
    {pending ? <>
      <p><strong>{pending.name}</strong> · {pending.points} points d’Aura · {grantReasons[pending.reason as keyof typeof grantReasons]}</p>
      <p>{pending.justification}{pending.reference && ' · Référence '+pending.reference}</p>
      {pending.confirmed_at ? <p role="status">Attribution versée.</p> :
        <Form action="aura-attribution-régie" back={rpAuraOffice+'&dossier='+q.dossier} values={{demande:q.dossier,operation:'confirmer'}}>
          <Btn>Confirmer le versement</Btn>
        </Form>}
      <a href={rpAuraOffice}>Préparer une autre attribution</a>
    </> : <>
      {!q.personne && <form className="search" action="/regie/nexus" role="search">
        <input type="hidden" name="vue" value="attribution"/>
        <Input name="q" label="Chercher par nom de personnage ou pseudonyme" value={q.q} max={120}/>
        <button className="button">Rechercher</button>
      </form>}
      {!directory.length ? <Empty>Aucun personnage éligible trouvé.</Empty> :
      q.personne ? <>
        <p><strong>{directory[0].name} · {directory[0].house}</strong> · {directory[0].aura} points au portefeuille</p>
        <Form action="aura-attribution-régie" back={rpAuraOffice+'&personne='+q.personne}
          values={{demande:randomUUID(),personne:q.personne,operation:'préparer'}}>
          <Input name="points" label="Points d’Aura à attribuer" type="number" required/>
          <Select name="motif" label="Motif communicable" items={Object.entries(grantReasons)} required/>
          <Area name="justification" label="Justification privée" max={1000} required/>
          <Input name="reference" label="Référence du dossier ou du résultat" max={160}/>
          <p>La référence est obligatoire pour un fait d’armes, un service ou une contribution.</p>
          <Btn>Vérifier l’attribution</Btn>
        </Form>
      </> : <ul>{directory.map(person=><li key={person.id}>
        <a href={rpAuraOffice+'&personne='+person.id}>{person.name} · {person.house}</a>
      </li>)}</ul>}
      <p>Pour régulariser une présence, ouvrez le dossier de rencontre.</p>
    </>}
  </Panel>
}
