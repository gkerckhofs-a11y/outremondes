import { pool, rows } from '../lib/db'
import { emblems } from '../lib/professional-awards'
import { Act, Note, type Desk } from './professional-common'
import { Empty, Panel, Select } from './shared'
export async function HonorsDesk({ p }: Desk) {
  const db = pool(), works = await rows(db, "SELECT x.id,e.title FROM pro_art x JOIN works w ON w.id=x.work AND NOT w.hidden JOIN editions e ON e.work=x.work AND e.version=x.edition WHERE x.author=$1 AND x.state='retenue' ORDER BY e.title,x.id", [p.id])
  const awards = await rows(db, `SELECT d.*,e.title,coalesce(h.name,z.name) who,x.author=$1 AS own FROM pro_distinctions d JOIN pro_art x ON x.id=d.piece JOIN works w ON w.id=x.work AND NOT w.hidden
    JOIN editions e ON e.work=x.work AND e.version=x.edition LEFT JOIN houses h ON d.kind='maison' AND h.id=d.beneficiary LEFT JOIN pro_players z ON d.kind='personnage' AND z.id::text=d.beneficiary
    WHERE x.author=$1 OR (d.public AND d.state='proclamée' AND (h.listed OR h.state='historique' OR h.id=$2 OR z.published OR z.house=$2)) ORDER BY e.title,d.id`, [p.id, p.house])
  return <Panel title="Distinctions dorées">{awards.map(v => <article className="article" key={v.id}><h3>{v.emblem} · {v.who}</h3><p>{v.title} · {v.state}</p>{v.own && <p>{v.motive} {v.verification}</p>}{v.proclamation && <p>{v.proclamation}</p>}</article>)}
    {!awards.length && <Empty>Aucune distinction inscrite dans ce registre.</Empty>}{works.length > 0 && <details className="record"><summary>Proposer une distinction pour le sujet d’une œuvre</summary>
      <Act op="proposer-distinction" view="arts" label="Adresser ma proposition"><Select name="oeuvre" label="Œuvre reconnue" items={works.map(w => [w.id, w.title])} required />
        <Select name="embleme" label="Emblème" items={Object.entries(emblems).map(([k, v]) => [k, k + ' · ' + v])} required /><label>Référence du fait célébré<input name="reference" required maxLength={200} /></label>
        <Note name="motif" label="Motivation" max={950} /><Note name="sources" label="Sources du fait" max={850} /></Act></details>}</Panel>
}
export async function HonorsOffice() {
  const records = await rows(pool(), `SELECT d.*,e.title,coalesce(h.name,p.name,d.beneficiary) who FROM pro_distinctions d JOIN pro_art x ON x.id=d.piece JOIN editions e ON e.work=x.work AND e.version=x.edition
    LEFT JOIN houses h ON d.kind='maison' AND h.id=d.beneficiary LEFT JOIN pro_players p ON d.kind='personnage' AND p.id::text=d.beneficiary ORDER BY d.id`)
  return <Panel title="Vérification des distinctions">{!records.length && <Empty>Aucun fait à vérifier.</Empty>}{records.map(v => <details key={v.id} className="record"><summary>{v.emblem} · {v.who} · {v.state}</summary><p>{v.title} · {v.event_ref}</p><p>{v.motive}</p><p>{v.sources}</p>
    {v.state === 'proposée' && <Act staff op="vérifier-distinction" row={v} label="Consigner le constat"><Select name="choix" label="Décision" items={['reconnaître', 'refuser']} required /><Note name="constat" label="Vérification du fait" max={850} /></Act>}
    {v.state === 'vérifiée' && <Act staff op="proclamer-distinction" row={v} label="Inscrire la proclamation"><Select name="support" label="Lieu de proclamation" items={['Jardin des Arts', 'Gazette']} required /><Note name="acte" label="Référence de la proclamation" max={500} /><label><input name="diffusion" type="checkbox" value="oui" /> Rendre la proclamation visible aux lecteurs autorisés</label></Act>}</details>)}</Panel>
}
