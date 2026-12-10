import { availableCups } from '../lib/chapter-cups'
import { one, pool, rows } from '../lib/db'
import { chapters, hasMandate, knightAt } from '../lib/professional'
import { authority } from '../lib/economy-ledger'
import { commandRight } from '../lib/war-command'
import { Act, Decision, Note, type Desk, type Options } from './professional-common'
import { Empty, Panel, Select, type R } from './shared'
const options = (r: R[]): Options => r.map(x => [x.id, x.name])
const orderOptions = Object.entries(chapters) as Options
export async function ChapterDesk({ p, a, cycle }: Desk) {
  const cups=cycle?await availableCups(pool(),p.id,cycle.number):[]
  const db = pool(), n = cycle?.number || 0, open = cycle?.trading
  const recognition = await one(db, 'SELECT chapter FROM pro_knights WHERE person=$1', [p.id])
  const chapter = recognition && await knightAt(db, p.id, recognition.chapter) ? recognition.chapter : ''
  const guard = Boolean(chapter && await hasMandate(db, p.id, 'garde-chapitre', chapter))
  const masters = await rows(db, `SELECT p.id,p.name,k.chapter FROM pro_knights k JOIN pro_players p ON p.id=k.person JOIN nobility_recognitions r ON r.source=k.act AND r.status='ACTIVE' AND r.kind='MERIT'
    JOIN pro_mandates m ON m.person=k.person AND m.scope=k.chapter AND m.role='maître-chevalier' AND m.active AND m.until_at>now() WHERE p.id<>$1 AND (p.published OR p.house=$2) ORDER BY p.name`, [p.id, p.house])
  const novices = await rows(db, `SELECT v.*,p.name pupil,m.name master FROM pro_novices v JOIN pro_players p ON p.id=v.person JOIN pro_players m ON m.id=v.mentor
    WHERE v.person=$1 OR v.mentor=$1 OR (v.state='examen' AND v.chapter=$2) ORDER BY since,id`, [p.id, chapter])
  const eligible = await rows(db, "SELECT id,title,cycle FROM pro_evidence WHERE person=$1 AND state='reconnue' ORDER BY cycle,id", [p.id])
  const attachments = await rows(db, 'SELECT id,title,proof,reason FROM pro_evidence WHERE id=ANY($1::text[])', [novices.flatMap(x => x.proofs)])
  const items = await rows(db, `SELECT r.*,c.id AS deed,c.state,c.knight,p.name holder FROM pro_relics r LEFT JOIN pro_custody c ON c.item=r.id AND c.state IN ('active','proposée')
    LEFT JOIN pro_players p ON p.id=c.knight WHERE c.knight=$1 OR ($2 AND r.chapter=$3) ORDER BY r.name`, [p.id, guard, chapter])
  const sameOrder = guard ? await rows(db, "SELECT p.id,p.name FROM pro_knights k JOIN pro_players p ON p.id=k.person JOIN nobility_recognitions r ON r.source=k.act AND r.status='ACTIVE' WHERE k.chapter=$1 ORDER BY p.name", [chapter]) : []
  const people = await rows(db, 'SELECT id,name FROM pro_players WHERE published OR house=$1 ORDER BY name,id', [p.house])
  const depots = await rows(db, "SELECT f.id,f.name,f.holder FROM fiefs f JOIN houses h ON h.id=f.holder WHERE f.controller=f.holder AND (h.listed OR h.state='historique' OR h.id=$1) ORDER BY f.name", [p.house])
  const mine = items.filter(i => i.knight === p.id && i.state === 'active'), blades = mine.filter(i => i.kind === 'lame'), armor = mine.filter(i => i.kind === 'armure')
  const communions = await rows(db, `SELECT v.*,p.name FROM pro_communions v JOIN pro_players p ON p.id=v.knight WHERE v.knight=$1 OR v.patron=$1 OR ($2 AND v.chapter=$3) ORDER BY cycle DESC,v.id`, [p.id, guard, chapter])
  const ownArmy = await rows(db, "SELECT g.id,f.name FROM war_groups g JOIN fiefs f ON f.id=g.place WHERE g.house=$1 ORDER BY f.name,g.id", [p.house])
  const commanded: R[] = []; for (const g of ownArmy) if (await commandRight(db, a.id, g.id, n)) commanded.push(g)
  const nominated = await rows(db, `SELECT c.*,f.name,p.name knight_name FROM pro_champions c JOIN war_groups g ON g.id=c.army JOIN fiefs f ON f.id=g.depot JOIN pro_players p ON p.id=c.knight WHERE cycle=$1 AND (c.knight=$2 OR c.army=ANY($3::text[])) ORDER BY f.name`, [n, p.id, commanded.map(g => g.id)])
  const candidates = commanded.length ? await rows(db, "SELECT p.id,p.name FROM pro_communions v JOIN pro_players p ON p.id=v.knight WHERE cycle=$1 AND p.house=$2 AND chapter<>'seuil' ORDER BY p.name", [n, p.house]) : []
  const housePay = (await authority(db, a, p.house)).manage
  return <><Panel title="Chapitre des Ordres">{chapter && <p>Investiture reconnue · {chapters[chapter]}.</p>}{!novices.length && !chapter && <p>Après deux cycles auprès de votre maître, présentez trois services attestés et trois sceaux d’honneur pour demander l’adoubement. Le chapitre attend ensuite deux avis, celui de votre maître et celui d’un autre chevalier de l’Ordre.</p>}
    {open && !chapter && !novices.some(v => v.person === p.id && v.state !== 'retiré') && orderOptions.filter(([k]) => masters.some(x => x.chapter === k)).map(([k, name]) => <details className="record" key={k}><summary>Solliciter {name}</summary><Act view="chapitres" op="demander-noviciat" values={{ cycle: n, chapitre: k }} label="Demander à devenir écuyer"><Select name="maitre" label="Maître de l’Ordre" items={options(masters.filter(x => x.chapter === k))} required /></Act></details>)}
    {novices.map(v => <details className="record" key={v.id}><summary>{v.pupil} · {chapters[v.chapter]} · {v.state === 'noviciat' ? 'Formation d’écuyer' : v.state}</summary><p>Maître · {v.master}. Début du parcours au cycle {v.since}.</p>
      {attachments.filter(e => v.proofs.includes(e.id)).map(e => <p key={e.id}><strong>{e.title}</strong> · {e.proof} {e.reason}</p>)}
      {open && v.mentor === p.id && v.state === 'demandé' && <Act view="chapitres" op="accepter-noviciat" row={v} values={{ cycle: n }} label="Accepter cet écuyer" />}
      {open && v.person === p.id && v.state === 'noviciat' && <Act view="chapitres" op="demander-adoubement" row={v} values={{ cycle: n }} label="Demander l’examen d’adoubement">
        {[1, 2, 3].map(i => <Select key={i} name={'piece' + i} label={'Service attesté ' + i} items={eligible.filter(e => e.cycle >= v.since).map(e => [e.id, e.title])} required />)}
        <label><input type="checkbox" name="publication" value="oui" /> Rendre publique ma reconnaissance de mérite</label></Act>}
      {open && v.person !== p.id && v.chapter === chapter && v.state === 'examen' && <Act view="chapitres" op="avis-adoubement" row={v} values={{ cycle: n }} label="Consigner mon avis chevaleresque"><Decision label="J’ai examiné personnellement les trois actes et je suis indépendant des services cités." /><Note name="avis" label="Avis sur les services" max={750} /></Act>}
      {open && [v.person, v.mentor].includes(p.id) && ['demandé', 'noviciat', 'examen'].includes(v.state) && <Act view="chapitres" op="retirer-noviciat" row={v} values={{ cycle: n }} label="Retirer ce dossier" />}</details>)}</Panel>
    <Panel title="Registre de garde">{!items.length && <Empty>Aucune relique ne vous est confiée.</Empty>}{items.map(i => <details key={i.id} className="record"><summary>{i.name} · {i.kind}</summary><p>{i.origin} · {i.state ? i.state + ' · ' + i.holder : 'au chapitre'}.</p>
      {guard && !i.deed && <Act view="chapitres" op="confier-relique" values={{ relique: i.id }} label="Proposer la garde"><Select name="chevalier" label="Chevalier ou chevalière" items={options(sameOrder)} required /><Note name="acte" label="Acte de garde" max={350} /></Act>}
      {i.knight === p.id && <>{i.state === 'proposée' && <Act view="chapitres" op="accepter-relique" values={{ id: i.deed }} label="Accepter la garde" />}
        <Act view="chapitres" op="restituer-relique" values={{ id: i.deed }} label={i.state === 'active' ? 'Restituer au chapitre' : 'Décliner la garde'} /></>}</details>)}</Panel>
    <Panel title="Communion">{open && chapter && blades.length > 0 && armor.length > 0 && !communions.some(v => v.knight === p.id && v.cycle === n) && <details className="record"><summary>Demander la communion du cycle {n}</summary>
      <Act view="chapitres" op="demander-communion" values={{ cycle: n, chapitre: chapter }} label="Déposer la demande"><Select name="lame" label="Lame confiée" items={options(blades)} required /><Select name="armure" label="Armure confiée" items={options(armor)} required />
        <Select name="mecene" label="Mécène sollicité" items={options(people)} required /><Select name="depot" label="Dépôt convenu avec le mécène" items={options(depots)} required />{!!cups.length && <Select name="calice" label="Calice personnel préparé" empty="Rite habituel du chapitre" items={cups.map(c=>[c.id,c.name])}/>}<p>Le mécène engage une unité de Nacre pour ce cycle. Un calice présenté est consommé si le chapitre valide la communion.</p></Act></details>}
      {open && depots.some(d => d.holder === p.house) && <details className="record"><summary>Doter un chapitre de Nacre</summary><Act view="chapitres" op="doter-chapitre" values={{ cycle: n }} label="Consigner le don au chapitre"><Select name="chapitre" label="Chapitre destinataire" items={orderOptions} required />
        <Select name="depot" label="Dépôt de Nacre" items={options(depots.filter(d => d.holder === p.house))} required /><Select name="compte" label="Compte du donateur" items={housePay ? ['personnel', 'maison'] : ['personnel']} required />
        <label>Unités de Nacre<input name="nacre" type="number" min={1} required /></label></Act></details>}
      {!communions.length && <Empty>Aucune communion à examiner.</Empty>}{communions.map(v => <article key={v.id} className="article"><h3>{v.name} · cycle {v.cycle}</h3><p>{v.state}</p>{open && v.cycle === n && <>
        {v.state === 'demandée' && guard && chapter === v.chapter && <Act view="chapitres" op="autoriser-communion" row={v} values={{ cycle: n }} label="Autoriser au nom du chapitre" />}
        {v.state === 'autorisée' && v.patron === p.id && <Act view="chapitres" op="financer-communion" row={v} values={{ cycle: n }} label="Engager une unité de Nacre"><Select name="compte" label="Compte du mécène" items={[...(housePay ? ['personnel', 'maison'] : ['personnel']), ...(guard && chapter === v.chapter ? ['chapitre'] : [])]} required /></Act>}</>}</article>)}</Panel>
    {(nominated.length > 0 || open && commanded.length > 0 && candidates.length > 0) && <Panel title="Champion de Maison">
      {open && commanded.length > 0 && candidates.length > 0 && <Act view="chapitres" op="désigner-champion" values={{ cycle: n, choix: 'accepter' }} label="Proposer une désignation"><Select name="groupe" label="Groupe terrestre" items={options(commanded)} required /><Select name="chevalier" label="Chevalier disponible" items={options(candidates)} required /></Act>}
      {nominated.map(v => <article key={v.army}><p>{v.name} · {v.knight_name} · {v.consent ? 'consentement reçu' : 'en attente'}</p>{open && v.knight === p.id && <Act view="chapitres" op="consentir-champion" values={{ cycle: n, groupe: v.army, chevalier: p.id }} label="Inscrire mon choix"><Select name="choix" label="Désignation" items={['accepter', 'retirer']} required /></Act>}
        {open && commanded.some(g => g.id === v.army) && <Act view="chapitres" op="désigner-champion" values={{ cycle: n, groupe: v.army, chevalier: v.knight, choix: 'retirer' }} label="Retirer la désignation" />}</article>)}</Panel>}</>
}
export async function ChapterOffice({ people, cycle }: { people: Options; cycle: number }) {
  const db = pool(), judgments = await rows(db, `SELECT v.id,p.name,v.chapter,v.proofs FROM pro_novices v JOIN pro_players p ON p.id=v.person WHERE v.state='examen' ORDER BY p.name`)
  const previous = await rows(db, `SELECT a.id,p.name,a.attest FROM nobility_acts a JOIN pro_players p ON p.id=a.person JOIN nobility_recognitions r
    ON r.source=a.id AND r.status='ACTIVE' AND r.kind='MERIT' WHERE act_type='KNIGHTHOOD' AND NOT EXISTS(SELECT FROM pro_knights k WHERE k.act=a.id) ORDER BY p.name,a.id`)
  return <Panel title="Actes des Ordres">{cycle > 0 && <details className="record"><summary>Consigner un constat d’honneur du cycle {cycle}</summary><Act staff op="constater-honneur" values={{ cycle }} label="Inscrire le constat"><Select name="personne" label="Titulaire des sceaux" items={people} required /><label>Nombre de sceaux<input name="sceaux" type="number" min={0} required /></label><Note name="acte" label="Source du constat" max={350} /></Act></details>}
    <details className="record"><summary>Enregistrer une investiture antérieure de l’essai</summary><Act staff op="investiture-attestée" label="Transcrire l’acte d’essai"><Select name="personne" label="Personnage investi" items={people} required /><Select name="precedent" label="Acte de chevalerie déjà inscrit au registre" items={previous.map(v => [v.id, v.name + ' · ' + v.attest])} empty="Première transcription de l’investiture" /><Select name="chapitre" label="Ordre de chevalerie" items={orderOptions} required /><Note name="acte" label="Provenance de l’investiture" max={500} /></Act></details>
    <details className="record"><summary>Inscrire une relique au chapitre</summary><Act staff op="inscrire-relique" label="Inscrire la relique"><Select name="chapitre" label="Ordre dépositaire" items={orderOptions} required /><Select name="type" label="Nature de la relique" items={['lame', 'armure']} required /><label>Nom au registre<input name="nom" required maxLength={160} /></label><Note name="acte" label="Provenance" max={500} /></Act></details>
    {await Promise.all(judgments.map(async v => {
      const reviews = await rows(db, 'SELECT p.name,r.reason FROM pro_knight_reviews r JOIN pro_players p ON p.id=r.knight WHERE novice=$1 ORDER BY p.name', [v.id]), facts = await rows(db, 'SELECT title,proof FROM pro_evidence WHERE id=ANY($1::text[])', [v.proofs])
      return <details key={v.id} className="record"><summary>{v.name} · {chapters[v.chapter]} · {reviews.length} avis</summary>{facts.map((e, i) => <p key={i}>{e.title} · {e.proof}</p>)}{reviews.map(r => <p key={r.name}>{r.name} · {r.reason}</p>)}
        {reviews.length >= 2 && <Act staff op="adoubement" row={v} label="Reconnaître l’adoubement"><Note name="acte" label="Référence de la cérémonie ou de l’acte à distance" max={500} /></Act>}</details>
    }))}</Panel>
}
