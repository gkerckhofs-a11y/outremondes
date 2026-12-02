import { pool, rows } from '../lib/db'
import { personalLetters } from '../lib/professional-secrets'
import { Act, Note, type Desk, type Options } from './professional-common'
import { Empty, Panel, Select } from './shared'
export async function LettersDesk({ p }: Desk) {
  const { invitations, missions } = await personalLetters(pool(), p.id)
  return <Panel title="Mes plis personnels">{!invitations.length && !missions.length && <Empty>Aucun pli ne vous attend.</Empty>}
    {invitations.map(v => <article className="article" key={v.id}><h3>{v.name || 'Invitation personnelle'}</h3><p>{v.invitation}</p>
      {v.state === 'proposée' ? <Act view="plis" op="lire-invitation" row={v} label="Répondre à l’invitation"><Select name="choix" label="Votre réponse" items={['accepter', 'refuser']} required /></Act> :
        <><p>{v.history}</p><details className="record"><summary>Mettre fin à ma participation</summary><Act view="plis" op="quitter-cellule" row={v} label="Quitter le cercle" /></details></>}</article>)}
    {missions.map(m => <article className="article" key={m.id}><h3>{m.title}</h3><p>{m.brief}</p><p>Échéance · {m.deadline} · {m.state}</p>
      {m.state === 'proposée' && <Act view="plis" op="répondre-mission" row={m} label="Répondre au pli"><Select name="choix" label="Votre réponse" items={m.in_time ? ['accepter', 'refuser'] : ['refuser']} required /></Act>}
      {m.state === 'acceptée' && m.in_time && <Act view="plis" op="remettre-mission" row={m} label="Remettre mon compte rendu"><Note name="rapport" label="Compte rendu personnel" max={1200} /></Act>}
      {m.report && <p>{m.report}</p>}{m.result && <p>{m.result}</p>}</article>)}</Panel>
}
export async function LettersOffice({ people }: { people: Options }) {
  const db = pool(), cells = await rows(db, 'SELECT id,name FROM pro_cells ORDER BY name,id')
  const members = await rows(db, "SELECT m.*,p.name,c.name AS cercle FROM pro_confidences m JOIN pro_players p ON p.id=m.person JOIN pro_cells c ON c.id=m.cell ORDER BY c.name,p.name")
  const missions = await rows(db, 'SELECT q.*,p.name FROM pro_private_missions q JOIN pro_confidences m ON m.id=q.membership JOIN pro_players p ON p.id=m.person ORDER BY q.deadline,q.id')
  return <Panel title="Correspondance réservée"><details className="record"><summary>Ouvrir un cercle</summary><Act staff op="fonder-cellule" label="Ouvrir le cercle"><label>Nom du cercle<input name="nom" required maxLength={130} /></label>
    <Note name="acte" label="Provenance du scénario" max={400} /></Act></details>
    {cells.map(c => <details className="record" key={c.id}><summary>{c.name}</summary><Act staff op="inviter-cellule" values={{ cellule: c.id }} label="Adresser le pli"><Select name="personne" label="Destinataire" items={people} required />
      <Note name="invitation" label="Texte lisible avant le consentement" max={600} /><Note name="histoire" label="Récit communiqué après acceptation" max={1500} /></Act></details>)}
    {members.map(m => <details className="record" key={m.id}><summary>{m.name} · {m.cercle} · {m.state}</summary>{m.state === 'acceptée' && <Act staff op="proposer-mission" values={{ membre: m.id }} label="Confier la mission"><label>Titre<input name="titre" required maxLength={150} /></label><Note name="mission" label="Objectif personnel" max={1200} /><label>Échéance<input name="fin" type="date" required /></label></Act>}
      {['acceptée', 'proposée'].includes(m.state) && <Act staff op="retirer-invitation" row={m} label="Retirer l’accès à ce cercle" />}</details>)}
    {missions.map(m => <details key={m.id} className="record"><summary>{m.title} · {m.name} · {m.state}</summary><p>{m.report || m.brief}</p>
      {m.state === 'remise' && <Act staff op="clore-mission" row={m} label="Consigner le résultat"><Note name="bilan" label="Conclusion narrative" max={1200} /></Act>}
      {['proposée', 'acceptée', 'remise'].includes(m.state) && <Act staff op="retirer-mission" row={m} label="Retirer la mission" />}</details>)}</Panel>
}
