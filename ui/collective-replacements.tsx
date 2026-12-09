import { DiscoveryAlternatives } from './discovery-allocation'
import { discoveryRewardTotals } from '../lib/collective-discoveries'
import { one, pool, rows } from '../lib/db'
import { mayContact } from '../lib/professional'
import { Act, Decision, type Desk, type Options } from './professional-common'
import { Select, type R } from './shared'

async function ReplacementAgreement({ p, project, proposal, invitation = false }: { p: Desk['p']; project: R; proposal: R; invitation?: boolean }) {
  const shares = await rows(pool(), `SELECT s.person,s.points,s.signed_at,
      CASE WHEN NOT $2::boolean OR p.published OR p.house=$3 OR p.id=$4
        THEN coalesce(nullif(p.sheet->>'nom',''),'Personnage') ELSE 'Membre de l’équipage' END AS name
    FROM collective_replacement_shares_v51 s JOIN people p ON p.id=s.person
    WHERE s.replacement=$1 ORDER BY name,p.id`, [proposal.id, invitation, p.house, p.id])
  const mine = shares.find(share => share.person === p.id)
  if (!mine) return null
  const values = { replacement: proposal.id }
  const totals = await discoveryRewardTotals(pool(),project.id)
  const retired = totals.length > 1 ? await rows<{person:string;points:number;name:string}>(pool(), `
    SELECT s.person,s.points,'Ancien membre' AS name FROM collective_reward_shares_v51 s
    JOIN collective_crew_v51 c USING(expedition,person)
    WHERE s.expedition=$1 AND c.consent='retiré'`,[project.id]) : []
  return <section>
    <h4>Accord de remplacement</h4>
    <p>{shares.find(share => share.person === proposal.outgoing)?.name} céderait sa place à {shares.find(share => share.person === proposal.incoming)?.name}.
      La répartition s’applique si la première découverte est reconnue.</p>
    <ul>{shares.map(share => <li key={share.person}>{share.name} · {share.points} points · {share.signed_at ? 'Signé' : 'À signer'}</li>)}</ul>
    <DiscoveryAlternatives totals={totals} shares={[...shares.map(s=>({person:s.person,points:s.points,name:s.name})),...retired]}/>
    {!mine.signed_at && <Act view="expeditions" op="collectif-signer-remplacement" row={project} values={values} label="Signer le remplacement">
      <Decision name="accord" label="J’accepte le remplacement et le partage affiché."/>
    </Act>}
    <Act view="expeditions" op="collectif-refuser-remplacement" row={project} values={values} label="Refuser cette proposition"/>
    {project.leader === p.id && shares.every(share => share.signed_at) &&
      <Act view="expeditions" op="collectif-appliquer-remplacement" row={project} values={values} label="Confirmer le transfert de rôle"/>}
  </section>
}

const pendingAgreement = 'SELECT r.id,r.outgoing,r.incoming FROM collective_replacements_v51 r'

export async function CrewReplacement({ p, project, contacts, crew, shares }: {
  p: Desk['p']; project: R; contacts: Options; crew: R[]; shares: R[];
}) {
  if (project.state !== 'en route' || project.consent !== 'accepté') return null
  const db = pool()
  const pending = await one(db, pendingAgreement + " WHERE r.expedition=$1 AND r.state='proposé'", [project.id])
  if (pending) return <ReplacementAgreement p={p} project={project} proposal={pending}/>
  if (project.leader !== p.id) return null

  const pauses = await rows(db, 'SELECT person FROM collective_pauses_v51 WHERE expedition=$1 AND active', [project.id])
  const outgoing: Options = crew.filter(member => pauses.some(pause => pause.person === member.person))
    .map(member => [member.person, member.name])
  if (!outgoing.length || !contacts.length) return null
  const available = shares.filter(share => crew.some(member => member.person === share.person))
    .reduce((total, share) => total + share.points, 0)
  return <details className="record">
    <summary>Proposer un remplacement</summary>
    <Act view="expeditions" op="collectif-proposer-remplacement" row={project} label="Soumettre le nouvel accord">
      <Select name="sortant" label="Membre à remplacer" items={outgoing} required/>
      <Select name="volontaire" label="Volontaire" items={contacts} required/>
      <fieldset><legend>Répartir {available} points d’Aura, dont la part du membre sortant</legend>
        {crew.map(member => <label key={member.person}>{member.name}
          <input type="number" min={0} max={available} required name={'part_' + member.person}
            defaultValue={shares.find(share => share.person === member.person)?.points ?? 0}/>
        </label>)}
        <label>Volontaire<input name="part_volontaire" type="number" min={0} max={available} defaultValue={0} required/></label>
      </fieldset>
    </Act>
  </details>
}

export async function ReplacementRecords({ p }: { p: Desk['p'] }) {
  const db = pool()
  const [invitations, departures] = await Promise.all([
    rows(db, `SELECT e.id,e.title,e.revision,e.leader,r.id AS proposal
      FROM collective_replacements_v51 r JOIN collective_expeditions_v51 e ON e.id=r.expedition
      WHERE r.incoming=$1 AND r.state='proposé' AND e.state='en route' ORDER BY e.created_at DESC`, [p.id]),
    rows(db, `SELECT e.id,e.title,s.points,r.report_through FROM collective_replacements_v51 r
      JOIN collective_expeditions_v51 e ON e.id=r.expedition
      JOIN collective_replacement_shares_v51 s ON s.replacement=r.id AND s.person=r.outgoing
      WHERE r.outgoing=$1 AND r.state='appliqué' ORDER BY e.created_at DESC`, [p.id]),
  ])
  return <>
    {await Promise.all(invitations.map(async project => {
      if (!await mayContact(db, p.id, project.leader)) return null
      const proposal = await one(db, pendingAgreement + " WHERE r.id=$1 AND r.incoming=$2 AND r.state='proposé'", [project.proposal, p.id])
      return proposal && <article className="article" key={project.id}>
        <h3>{project.title}</h3>
        <ReplacementAgreement p={p} project={project} proposal={proposal} invitation/>
      </article>
    }))}
    {await Promise.all(departures.map(async project => {
      const reports = await rows(db, 'SELECT phase,result FROM collective_log_v51 WHERE expedition=$1 AND phase<=$2 ORDER BY phase',
        [project.id, project.report_through])
      return <details className="record" key={project.id}>
        <summary>{project.title} · rôle transmis</summary>
        <p>Votre part convenue est de {project.points} points d’Aura si la première découverte est reconnue.</p>
        {reports.map(report => <div key={report.phase}><h4>Rapport de la phase {report.phase}</h4><p>{report.result}</p></div>)}
      </details>
    }))}
  </>
}
