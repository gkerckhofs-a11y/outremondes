import { one, pool, rows } from '../lib/db'
import { authority } from '../lib/economy-ledger'
import { studyAuraPrice } from '../lib/professional-exploration'
import { CollectiveDesk } from './collective-expeditions'
import { guilds } from '../lib/professional'
import { artAuraPrice, artRights, representsHouse } from '../lib/professional-arts'
import { Empty, Panel, Select } from './shared'
import { Act, Decision, Note, type Desk, type Options } from './professional-common'

export async function GuildDesk({ p }: Desk) {
  const db = pool(), mine = await rows(db, 'SELECT * FROM pro_affiliations WHERE person=$1', [p.id])
  const awaiting = await rows(db, `SELECT a.*,p.name FROM pro_affiliations a JOIN pro_players p ON p.id=a.person JOIN pro_mandates m
    ON m.role='admettre' AND m.scope=a.guild WHERE a.state='demandée' AND p.id<>$1 AND m.person=$1 AND m.active AND m.until_at>now() ORDER BY a.guild,p.name`, [p.id])
  return <><Panel title="Mes affiliations"><div className="pro-directory">{Object.entries(guilds).map(([id, name]) => {
    const row = mine.find(r => r.guild === id), v = { guilde: id, version: row?.revision || 0 }
    return <article className="pro-card" key={id} id={'guilde-'+id}><h3>{name}</h3>
      <p>{row?.principal ? 'Affiliation principale' : row?.state === 'active' ? 'Collaboration reconnue' : row ? 'Candidature ' + row.state : 'Admissions'}</p>
      {(!row || ['retirée', 'refusée'].includes(row.state)) && <Act op="candidater" view="guildes" values={v} label="Déposer ma candidature" />}
      {['active', 'admise'].includes(row?.state) && <Act op="confirmer-affiliation" view="guildes" values={v} label="Confirmer mon choix">
        <Select name="choix" label="Lien professionnel" items={[['principale', 'Affiliation principale'], ['collaboration', 'Collaboration']]} value={row?.principal ? 'principale' : 'collaboration'} empty={null} /></Act>}
      {['active', 'demandée', 'admise'].includes(row?.state) && <details className="record"><summary>Retrait</summary><Act op="retirer-affiliation" view="guildes" values={v} label="Retirer mon engagement" /></details>}
    </article>
  })}</div></Panel>
    {awaiting.length > 0 && <Panel title="Candidatures à examiner">{awaiting.map(r => <article className="article" key={r.person + r.guild} id={'guilde-'+r.guild+'-'+r.person}><h3>{r.name} · {guilds[r.guild]}</h3>
      <Act op="admission" view="guildes" values={{ guilde: r.guild, personne: r.person, version: r.revision }} label="Consigner la décision">
        <Select name="choix" label="Décision d’admission" items={['accepter', 'refuser']} required /></Act></article>)}</Panel>}</>
}
export async function ExplorationDesk({ p, a, cycle, paPrices }: Desk) {
  const db = pool(), n = cycle?.number || 0
  const studyPrice = await studyAuraPrice(db), studyTerms = studyPrice?.terms
  const leads = await rows(db, `SELECT l.id,l.title,l.brief,l.degree FROM pro_leads l JOIN pro_lead_readers r ON r.lead=l.id AND r.person=$1 ORDER BY l.title`, [p.id])
  const studies = await rows(db, `SELECT s.*,l.title,c.sheet->>'nom' carto,z.sheet->>'nom' savant,held.state AS aura_state,held.amount AS aura_cost
    FROM pro_studies s JOIN pro_leads l ON l.id=s.lead JOIN people c ON c.id=s.cartographer JOIN people z ON z.id=s.partner
    LEFT JOIN study_aura_funding_v51 d ON d.study=s.id LEFT JOIN aura_reservations held ON held.reference=d.reservation WHERE s.cartographer=$1 OR s.partner=$1 ORDER BY s.cycle DESC,s.id`, [p.id])
  const canManage = (await authority(db, a, p.house)).manage
  const dossiers = await rows(db, `SELECT l.id,l.title,l.recognition,r.transferable,'personnel' AS owner FROM pro_dossier_rights r JOIN pro_leads l ON l.id=r.lead WHERE r.person=$1
    UNION ALL SELECT l.id,l.title,l.recognition,r.transferable,'maison' FROM pro_house_dossiers r JOIN pro_leads l ON l.id=r.lead WHERE r.house=$2 AND $3 ORDER BY title,id,owner`, [p.id, p.house, canManage])
  const sales = await rows(db, `SELECT s.*,l.title,coalesce(hs.name,p.sheet->>'nom') AS vendor,coalesce(hb.name,q.sheet->>'nom') AS customer FROM pro_dossier_sales s JOIN pro_leads l ON l.id=s.lead JOIN people p ON p.id=s.seller
    JOIN people q ON q.id=s.buyer LEFT JOIN houses hs ON hs.id=s.seller_house LEFT JOIN houses hb ON hb.id=s.buyer_house WHERE s.seller=$1 OR s.buyer=$1 ORDER BY s.id`, [p.id])
  const depots = await rows(db, 'SELECT id,name FROM fiefs WHERE holder=$1 AND controller=$1 ORDER BY name', [p.house])
  const pay: Options = [['personnel', 'Ma bourse et mes alliages']]
  if (canManage) pay.push(['maison', 'Trésorerie et dépôt de ma Maison'])
  const contacts = await rows(db, 'SELECT id,name FROM pro_players WHERE id<>$1 AND (published OR house=$2) ORDER BY name,id', [p.id, p.house])
  return <><CollectiveDesk p={p} a={a} cycle={cycle}/><Panel title="Mes pistes d’exploration">{studyPrice && !studyTerms && <p>Les études cartographiques ouvriront dès que le barème d’Aura sera en vigueur. Vous pouvez toujours explorer les petits sites en solitaire, sans dépenser d’Aura.</p>}{!leads.length && <Empty>Aucune piste ne vous a encore été confiée.</Empty>}
    {await Promise.all(leads.map(async l => {
      const partners = await rows(db, `SELECT pp.id,pp.name FROM pro_players pp JOIN pro_lead_readers r ON r.person=pp.id
        WHERE r.lead=$1 AND pp.id<>$2 AND (pp.published OR pp.house=$3 OR EXISTS(SELECT FROM pro_listings a WHERE a.person=pp.id AND a.active AND a.kind='service' AND a.skill IN ('RECHERCHE','NAVIGATION')))
        AND pp.skills && ARRAY['RECHERCHE','NAVIGATION'] AND NOT EXISTS(SELECT 1 FROM social_blocks b JOIN people me ON me.id=$2
        WHERE (b.owner=me.account AND b.contact=pp.account) OR (b.contact=me.account AND b.owner=pp.account)) ORDER BY pp.name`, [l.id, p.id, p.house])
      return <article className="article" key={l.id}><h3>{l.title}</h3><p>{l.brief}</p><p>{l.degree} degré{l.degree > 1 ? 's' : ''} sur 3 reconnus.</p>
        {(!studyPrice || studyTerms) && cycle?.trading && l.degree < 3 && p.skills.includes('CARTOGRAPHIE') && (partners.length && depots.length ? <details className="record"><summary>Composer une équipe</summary>
          <Act op="proposer-étude" view="expeditions" values={{ cycle: n, piste: l.id, ...(studyTerms && { aura_version: studyTerms.version, aura_points: studyTerms.points }) }} label="Inviter le partenaire">
            <Select name="partenaire" label="Partenaire de recherche ou de navigation" items={partners.map(x => [x.id, x.name])} required />
            <Select name="depot" label="Dépôt d’alliages" items={depots.map(x => [x.id, x.name])} required />
            <Select name="compte" label="Financement de l’étude" items={pay} empty={null} />
            {studyTerms && <Decision name="aura_accord" label={`Je réserve ${studyTerms.points} points d’Aura pour le relevé. Mon partenaire ne paie aucun point d’Aura.`} />}
            <p>Étude locale · 2 crédits et 1 alliage. {studyTerms ? 'L’accord du partenaire réserve les ressources. L’Aura du cartographe est débitée si le relevé est achevé.' : `L’accord du partenaire réserve ces ressources et ${paPrices ? `${paPrices.étude} PA par participant` : 'l’action personnelle des deux participants'}.`}</p>
          </Act></details> : <p>Un partenaire habilité et un dépôt sont nécessaires pour préparer l’étude.</p>)}</article>
    }))}</Panel>
    <Panel title="Études de mon équipe">{!studies.length && <Empty>Aucune étude en cours.</Empty>}{studies.map(s => <article key={s.id} className="article">
      <h3>{s.title} · degré {s.step}</h3><p>{s.carto} et {s.savant} · cycle {s.cycle} · {s.state}</p>{s.result && <p>{s.result}</p>}
      {(s.aura_cost ? studyPrice && s.aura_state === 'reserved' : !studyPrice) && cycle?.trading && s.cycle === n && s.state === 'proposée' && s.partner === p.id &&
        <Act op="accepter-étude" view="expeditions" row={s} values={{ cycle: n }} label={s.aura_cost ? 'Accepter l’étude' : paPrices ? `Accepter · ${paPrices.étude} PA par participant` : 'Accepter et réserver nos deux actions'}>
          {s.aura_cost && <p>Le cartographe a réservé {s.aura_cost} points d’Aura. Votre participation ne coûte aucun point d’Aura.</p>}
        </Act>}
      {cycle?.trading && s.cycle === n && ['proposée', 'réservée'].includes(s.state) && <Act op="annuler-étude" view="expeditions" row={s} values={{ cycle: n }} label="Retirer ma participation" />}
    </article>)}</Panel>
    <Panel title="Bourse des découvertes">{!dossiers.length && !sales.length && <Empty>Les relevés reconnus et les offres qui vous sont destinées apparaîtront ici.</Empty>}
      {dossiers.map(d => <details key={d.id + d.owner} className="record"><summary>{d.title} · {d.owner === 'maison' ? 'Relevé de ma Maison' : 'Relevé personnel'}</summary><p>{d.recognition}</p>
        {d.transferable && cycle?.trading && contacts.length > 0 && <Act op="offrir-dossier" view="expeditions" values={{ cycle: n, piste: d.id, vendeur: d.owner }} label="Proposer une cession">
          <Select name="acheteur" label="Destinataire du relevé" items={contacts.map(c => [c.id, c.name])} required /><Select name="beneficiaire" label="Titulaire du droit acheté" items={[['personnel', 'Le personnage destinataire'], ['maison', 'Sa Maison, par un intendant habilité']]} empty={null} />
          <label>Prix en crédits<input type="number" min={0} required max={1000000} name="prix" defaultValue={4} /></label>
          <Select name="transmission" label="Droit transmis avec la consultation" items={[['non', 'Consultation personnelle'], ['oui', 'Droit de transmettre à son tour']]} empty={null} /><Select name="exclusivite" label="Engagement d’exclusivité du vendeur" items={[['0', 'Sans exclusivité'], ['1', 'Cycle de la vente'], ['2', 'Cycle de la vente et cycle suivant']]} empty={null} />
        </Act>}</details>)}
      {sales.map(s => <article key={s.id} className="article"><h3>{s.title}</h3><p>Offre de {s.vendor} à {s.customer}.</p>
        <p>{s.price} crédits · {s.transferable ? 'Consultation et transmission' : 'Consultation personnelle'} · {s.state}. {s.exclusive_cycles > 0 ? 'Le vendeur réserve ses cessions pendant ' + s.exclusive_cycles + ' cycle(s) à compter de la vente.' : ''}</p>
        {cycle?.trading && s.state === 'offerte' && <>{s.buyer === p.id && <Act op="acheter-dossier" view="expeditions" row={s} values={{ cycle: n }} label={s.buyer_house ? "Acheter le relevé pour la Maison" : "Acheter le droit de consultation"} />}
          <Act op="retirer-cession" view="expeditions" row={s} values={{ cycle: n }} label="Décliner ou retirer l’offre" /></>}</article>)}</Panel></>
}
export async function ArtsDesk({ p, cycle, paPrices }: Desk) {
  const db = pool(), n = cycle?.number || 0, representative = await representsHouse(db, p.id, p.house)
  const price = await artAuraPrice(db), terms = price?.terms
  const guildSeat = await one(db, "SELECT seat FROM political_seats WHERE holder=$1 AND chamber='guildes'", [p.account])
  const guildVote = guildSeat ? await one(db, 'SELECT piece FROM pro_art_guild_votes WHERE cycle=$1 AND guild=$2', [n, guildSeat.seat]) : undefined
  const editions = await rows(db, `SELECT e.work,e.version,e.title FROM editions e JOIN works w ON w.id=e.work WHERE e.author=$1 AND NOT w.hidden
    AND w.category IN ('Complainte','Article artistique','Gazette') ORDER BY e.title,e.version DESC`, [p.account])
  const houses = await rows(db, "SELECT id,name FROM houses WHERE state IN ('historique','reconnu') AND (listed OR id=$1 OR state='historique') ORDER BY name", [p.house])
  const people = await rows(db, 'SELECT id,name FROM pro_players WHERE published OR house=$1 ORDER BY name', [p.house])
  const works = await rows(db, `SELECT x.*,e.title,e.body,pp.sheet->>'nom' artist,v.house AS mine,c.votes,h.name AS subjecthouse,t.sheet->>'nom' AS subjectperson
    FROM pro_art x JOIN editions e ON e.work=x.work AND e.version=x.edition JOIN works w ON w.id=x.work JOIN people pp ON pp.id=x.author
    LEFT JOIN pro_art_votes v ON v.piece=x.id AND v.house=$2 LEFT JOIN pro_art_counts c ON c.piece=x.id
    LEFT JOIN houses h ON x.target_kind='maison' AND h.id=x.target LEFT JOIN people t ON x.target_kind='personnage' AND t.id::text=x.target
    WHERE NOT w.hidden AND (x.author=$1 OR x.state<>'retirée' AND (x.target_kind='maison' AND (h.listed OR h.state='historique' OR h.id=$2)
    OR x.target_kind='personnage' AND (t.published OR t.house=$2))) ORDER BY x.cycle DESC,e.title`, [p.id, p.house])
  const prestige = await rows(db, `SELECT DISTINCT ON (target_kind,target) * FROM pro_prestige WHERE
    (target_kind='personnage' AND target=$1) OR (target_kind='maison' AND target=$2) ORDER BY target_kind,target,cycle DESC`, [p.id, p.house])
  return <><Panel title="Jardins des Arts"><p><a href="/bibliotheque/contribuer">Écrire ou retrouver une complainte</a></p>
    {price && !terms && <p>Vous pouvez écrire et lire librement. Les œuvres pourront conférer du prestige dès que le barème d’Aura sera en vigueur.</p>}
    {(!price || terms) && artRights(p) && cycle?.trading && editions.length > 0 && <details className="record"><summary>Présenter une œuvre au cycle {n}</summary>
      {([['maison', 'une Maison', houses], ['personnage', 'un personnage', people]] as const).map(([kind, label, targets]) =>
        <details className="record" key={kind}><summary>Consacrer l’œuvre à {label}</summary><Act op="présenter-œuvre" view="arts" values={{ cycle: n, sujet_type: kind, ...(terms && { aura_version: terms.version, aura_points: terms.points }) }} label="Présenter cette version">
          <Select name="edition" label="Œuvre et version" items={editions.map(e => [e.work + '/' + e.version, e.title + ' · version ' + e.version])} required />
          <Select name="sujet" label="Sujet de l’œuvre" items={targets.map(x => [x.id, x.name])} required />
          <Select name="effet" label="Effet demandé" items={[['1', '+1 de prestige'], ['-1', '−1 de prestige']]} required />
          <Note name="fait" label="Faits ou tradition à l’origine de l’œuvre" max={700} /><Decision name="partage" label="J’autorise la présentation de cette version de mon texte aux participants de la campagne." />
          {terms && <Decision name="aura_accord" label={`Je réserve ${terms.points} points d’Aura pour l’effet de prestige.`} />}
          <small>{terms ? 'Le débit s’applique si l’œuvre est retenue. Il s’ajoute au coût de parution d’une complainte.' : paPrices ? `${paPrices.œuvre} PA.` : 'Une action du cycle.'} Deux organisations indépendantes doivent reconnaître la même version.</small></Act></details>)}</details>}
    {works.length === 0 && <Empty>Aucune œuvre présentée dans cette campagne.</Empty>}{works.map(w => <details className="record" key={w.id}><summary>{w.title} · cycle {w.cycle} · {w.state}</summary>
      <p>{w.artist} · version {w.edition} · {w.subjecthouse || w.subjectperson} · {w.effect > 0 ? '+1' : '−1'} demandé.</p><p>{w.context}</p><p className="pro-manuscript">{w.body}</p>
      {w.reason && <p>{w.reason}</p>}{w.votes != null && <p>Reconnaissances indépendantes · {w.votes}.</p>}
      {cycle?.trading && w.cycle === n && w.state === 'présentée' && <>
        {w.author === p.id && <Act op="retirer-œuvre" view="arts" row={w} values={{ cycle: n }} label="Retirer ma présentation" />}
        {guildSeat && w.author !== p.id && (guildVote?.piece === w.id ? <Act op="retirer-avis-guilde" view="arts" row={w} values={{ cycle: n, guilde: guildSeat.seat }} label="Retirer la reconnaissance de ma guilde" /> : !guildVote &&
          <Act op="avis-culturel-guilde" view="arts" row={w} values={{ cycle: n, guilde: guildSeat.seat }} label={'Reconnaître au nom de la ' + guilds[guildSeat.seat]}><Decision label="La direction de ma guilde est indépendante de l’auteur, du sujet et des autres représentants." /></Act>)}
        {representative && w.author !== p.id && (w.mine ? <Act op="retirer-avis" view="arts" row={w} values={{ cycle: n }} label="Retirer la reconnaissance de ma Maison" /> :
          <Act op="reconnaître-œuvre" view="arts" row={w} values={{ cycle: n }} label="Reconnaître cette version"><Decision label="Ma Maison est indépendante de l’auteur et du sujet et ne bénéficie pas directement de cette œuvre." /></Act>)}</>}
    </details>)}</Panel>
    {prestige.length > 0 && <Panel title="Registre de prestige">{prestige.map(r => <p key={r.target_kind}>{r.target_kind === 'maison' ? 'Ma Maison' : 'Mon personnage'} · {r.final} sur 6 après le cycle {r.cycle}.</p>)}{cycle?.trading && prestige.filter(r => r.final >= 4 && (r.target_kind === 'personnage' || representative)).map(r => <details key={r.target_kind} className="record"><summary>Demander une inscription à l’ordre du jour · {r.target_kind === 'maison' ? 'ma Maison' : 'mon personnage'}</summary><Act view="arts" op="ordre-du-jour" values={{ sujet_type: r.target_kind, cycle: n }} label="Transmettre la demande aux institutions"><Select name="chambre" label="Chambre destinataire" items={[['lords', 'Chambre des Lords'], ['guildes', 'Chambre des Guildes']]} required /><label>Question proposée<input name="titre" maxLength={140} required /></label><Note name="texte" label="Motifs de la demande consignés aux pétitions de l’Imperium" max={2500} /></Act></details>)}</Panel>}</>
}
