import { randomUUID } from 'node:crypto'
import type { ReactNode } from 'react'
import { allowed, pool, rows, type Actor } from '../lib/db'
import { imperialRecipe } from '../lib/imperial-appointments'
import { commissionPath, type Commission } from '../lib/imperial-commissions'
import { commissionGuard, enactedGuardLawsSql, fiscalLawsSql, fiscalReceipts, guardOptions, imperialGuardRoster } from '../lib/imperial-delegations'
import { latestCycle } from '../lib/economy-ledger'
import { memberSql } from '../lib/politics'
import { Area, Btn, Form, Input, Panel, Select } from './shared'

const authorizationPath='/regie/politique#autorisation-garde'

function Command({ operation, fields, children, back=commissionPath }: {
  operation:string; fields?:Record<string,string>; children:ReactNode; back?:string
}) {
  return <Form action="délégation-impériale" back={back} values={{operation,...fields}}>{children}</Form>
}

export async function GuardAuthorizationOffice({ a }: {a:Actor}) {
  const db=pool()
  if(!await imperialRecipe(db) || !await allowed(db,a,'régie')) return null
  const cycle=await latestCycle(db)
  const [roster,laws,commanders]=await Promise.all([
    rows(db,imperialGuardRoster+' AND (SELECT count(*) FROM war_units u WHERE u.army=g.id AND u.retired IS NULL) BETWEEN 1 AND 3 ORDER BY name'),
    rows(db,enactedGuardLawsSql+' ORDER BY t.decision_at DESC'),
    rows(db,memberSql+" AND nullif(p.sheet->>'nom','') IS NOT NULL ORDER BY name"),
  ])
  return <Panel id="autorisation-garde" title="Autorisations de la Garde impériale">
    {!roster.length ? <p>Aucune légion n’est inscrite à la réserve impériale.</p>
      : cycle?.trading && laws.length && commanders.length ? <Command operation="autoriser-garde" back={authorizationPath}>
        <p>Cycle {cycle.number}</p>
        <Select name="legion" label="Légion impériale" items={roster.map(g=>[g.id,g.name+' · '+g.depot_name])} required/>
        <Select name="loi" label="Loi impériale publiée" items={laws.map(l=>[l.id,l.title])} required/>
        <Select name="commandant" label="Commandant désigné par l’acte" items={commanders.map(m=>[m.account,m.name])} required/>
        <Input name="plafond" label="Plafond de crédits voté pour la légion" type="number" required/>
        <Area name="clause" label="Clause votée nommant la légion, son commandant et son plafond" max={1000} required/>
        <Btn>Inscrire l’autorisation d’escorte</Btn>
      </Command> : <p>L’inscription demande un cycle ouvert, une loi publiée et un commandant actif.</p>}
  </Panel>
}

export async function CommissionDelegations({ row, own, argentier, marshal }: {
  row:Commission; own:boolean; argentier:boolean; marshal:boolean
}) {
  const db=pool()
  if(!row.published_at || !(own || argentier || marshal)) return null
  const dossier=row.id
  const fiscal=own || argentier
  const grants=fiscal ? await rows(db,`SELECT d.*,t.title,t.state law_state FROM imperial_fiscal_delegations d
    JOIN political_texts t ON t.id=d.law WHERE d.commission=$1 ORDER BY d.granted_at DESC`,[dossier]) : []
  const laws=argentier && row.active ? await rows(db,fiscalLawsSql+' ORDER BY f.first_cycle DESC') : []
  const cycle=(own || marshal) ? await latestCycle(db) : null
  const roster=marshal && row.active && cycle?.trading ? await guardOptions(db,cycle.number) : []
  const postings=own || marshal ? await commissionGuard(db,dossier) : []
  return <>
    {fiscal && <section aria-label="Fiscalité impériale">
      <h4>Fiscalité impériale</h4>
      {argentier && row.active && (laws.length ? <Command operation="déléguer-fiscalité" fields={{dossier}}>
        <Select name="loi" label="Loi fiscale impériale" items={laws.map(f=>[f.document,f.title+' · '+f.rate+' %'])} required/>
        <Area name="motif" label="Objet du contrôle fiscal" max={1000} required/>
        <Btn>Déléguer le contrôle fiscal</Btn>
      </Command> : <p>Aucune loi fiscale impériale n’est enregistrée.</p>)}
      {!grants.length && !argentier && <p>Aucune délégation fiscale enregistrée.</p>}
      {await Promise.all(grants.map(async g=>{
        const current=row.active && !g.withdrawn_at && g.law_state==='publié'
        const receipts=argentier || own && current ? await fiscalReceipts(db,{house:row.house,law:g.law}) : []
        const findings=(argentier || own && current) ? await rows(db,`SELECT n.note,n.operation,n.recorded_at
          FROM imperial_fiscal_findings n WHERE n.delegation=$1 ORDER BY n.recorded_at DESC`,[g.id]) : []
        return <details key={g.id}>
          <summary>{g.title} · {current?'délégation active':'délégation close ou suspendue'}</summary>
          <p>{g.purpose}</p>
          {argentier && !g.withdrawn_at && <Command operation="retirer-fiscalité" fields={{dossier,delegation:g.id}}><Btn quiet>Retirer la délégation</Btn></Command>}
          {receipts.length>0 ? <ul>{receipts.map(r=><li key={r.operation}>
            Cycle {r.cycle} · {r.name} · Assiette {r.gross} C · Dû {r.due} C · Payé {r.paid} C · Restant {Math.max(0,Number(r.due)-Number(r.paid))} C
          </li>)}</ul> : <p>Aucune écriture accessible pour cette délégation.</p>}
          {findings.map((n,i)=><p key={i}>{n.operation} · {n.note}</p>)}
          {own && current && receipts.length>0 && <Command operation="consigner-contrôle" fields={{dossier,delegation:g.id,référence:randomUUID()}}>
            <Select name="écriture" label="Écriture impériale à vérifier" items={receipts.map(r=>[r.operation,'Cycle '+r.cycle+' · '+r.name])} required/>
            <Area name="note" label="Constat de contrôle" max={1000} required/><Btn>Consigner le constat</Btn>
          </Command>}
        </details>
      }))}
    </section>}
    {(own || marshal) && <section aria-label="Garde impériale">
      <h4>Garde impériale</h4>
      {postings.map(p=><article key={p.army+p.cycle}>
        <p>{p.name || p.army} · Cycle {p.cycle} · {row.active && p.available?'escorte affectée':p.withdrawn_at?'rappelée':'indisponible'}</p>
        <p>{p.purpose} · {p.title} · Commandement {p.commander_name || 'indisponible'}</p>
        {marshal && !p.withdrawn_at && cycle?.trading && cycle.number===p.cycle && <Command operation="rappeler-garde" fields={{dossier,legion:p.army}}>
          <Btn quiet>Rappeler l’escorte</Btn>
        </Command>}
      </article>)}
      {marshal && row.active && cycle?.trading && (roster.length ? <Command operation="affecter-garde" fields={{dossier}}>
        <Select name="legion" label="Légion autorisée pour le cycle" items={roster.map(g=>[g.army,g.name+' · '+g.commander_name])} required/>
        <Area name="motif" label="Mission d’escorte" max={1000} required/>
        <Btn>Affecter l’escorte</Btn>
      </Command> : <p>Aucune légion impériale autorisée et disponible pour ce cycle.</p>)}
      {!postings.length && !marshal && <p>Aucune escorte impériale affectée.</p>}
    </section>}
  </>
}
