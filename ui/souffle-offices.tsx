import { pool, rows } from '../lib/db'
import { ownSouffleOffices, souffleEnabled, souffleTraditions } from '../lib/souffle-offices'
import { Act, Decision, type Desk, type Options } from './professional-common'
import { Panel, Select } from './shared'

const traditionName = (id: keyof typeof souffleTraditions) => souffleTraditions[id].name

export async function SouffleDesk({ p }: { p: Desk['p'] }) {
  const offices = await ownSouffleOffices(pool(), p.id)
  return <Panel title="Mes charges du Souffle">
    <p>Les charges religieuses s’exercent avec votre accord. Elles sont distinctes des responsabilités de votre Maison et des Ordres de chevalerie.</p>
    {!offices.length && <p>Aucune charge à votre nom.</p>}
    {offices.map(office => <details className="record" key={office.id}>
      <summary>{traditionName(office.tradition)} · {office.role} · {office.place} · {office.state==='active' && office.expired ? 'mandat échu' : office.state}</summary>
      <p>{office.source}</p>
      {office.term_until_cycle && <p>Fin du mandat à l’ouverture du cycle {office.term_until_cycle}.</p>}
      {office.state==='proposée' && <Act view="souffle" op="souffle-répondre" row={office} label="Confirmer ma réponse">
        <Select name="choix" label="Votre réponse" items={['accepter','refuser']} required/>
        <Decision name="accord" label="Je confirme ma décision."/>
      </Act>}
      {office.state==='active' && !office.expired && <Act view="souffle" op="souffle-quitter" row={office} label="Renoncer à cette charge">
        <Decision name="accord" label="Je confirme ma renonciation."/>
      </Act>}
      {office.end_reason && <p>{office.end_reason}</p>}
    </details>)}
  </Panel>
}

export async function SouffleOffice() {
  const db = pool()
  if (!await souffleEnabled(db)) return null
  const people = await rows(db, "SELECT id,name FROM pro_players WHERE profession='DESSERVANT' ORDER BY name,id")
  const offices = await rows(db, `SELECT o.*,coalesce(p.sheet->>'nom','Personnage') name FROM souffle_offices_v51 o
    JOIN people p ON p.id=o.holder WHERE o.state IN ('proposée','active') ORDER BY o.tradition,o.role,o.place`)
  return <Panel title="Registre des charges du Souffle">
    {people.length>0 && Object.entries(souffleTraditions).map(([id, tradition]) => <details className="record" key={id}>
      <summary>Proposer une charge · {tradition.name}</summary>
      <Act staff op="souffle-proposer-charge" values={{tradition:id}} label="Soumettre au titulaire">
        <Select name="personne" label="Titulaire proposé" items={people.map(p=>[p.id,p.name]) as Options} required/>
        <Select name="charge" label="Charge" items={[...tradition.roles]} required/>
        <label>Siège, communauté ou diocèse<input name="siège" maxLength={120} required/></label>
        <label>Référence de l’acte d’ordination ou de nomination<input name="acte" maxLength={400} required/></label>
      </Act>
    </details>)}
    {offices.map(office => <details className="record" key={office.id}>
      <summary>{office.name} · {office.role} · {office.place} · {office.state}</summary>
      <p>{office.source}</p>
      <Act staff op="souffle-clore-charge" row={office} label="Consigner la fin de la charge">
        <label>Référence et motif de fin<input name="motif" maxLength={400} required/></label>
      </Act>
    </details>)}
  </Panel>
}
