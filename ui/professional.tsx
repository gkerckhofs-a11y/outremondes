import { FencingOffice } from './escrime'
import { auraEnabled } from '../lib/aura'
import { SouffleTreasuryDesk } from './souffle-treasuries'
import { SouffleOrdinations } from './souffle-ordinations'
import { SoufflePollDesk, SoufflePollOffice } from './souffle-polls'
import { SouffleDesk, SouffleOffice } from './souffle-offices'
import { souffleEnabled } from '../lib/souffle-offices'
import { CollectiveMissionOffice } from './collective-missions'
import { SalonDesk, SalonOffice, ReadingSheet } from './professional-salons'
import { HonorsDesk, HonorsOffice } from './professional-awards'
import { LettersDesk, LettersOffice } from './professional-secrets'
import { ChapterDesk, ChapterOffice } from './professional-chapters'
import { SciencesDesk } from './professional-sciences'
import { notFound } from 'next/navigation'
import { allowed, one, pool, rows, type Actor } from '../lib/db'
import { economyTest, latestCycle } from '../lib/economy-ledger'
import { activityPointPrices, activityPoints } from '../lib/individual-pa'
import { civilSkills, guilds, chapters, skillName, type Professional } from '../lib/professional'
import { rooms } from '../lib/court'
import { Empty, Panel, Page, Select, type Search } from './shared'
import { Act, at, Note } from './professional-common'
import { ProfessionalMarket, ProfessionalOrders } from './professional-market'
import { EvidenceReview, ProfessionalLearning } from './professional-learning'
import { ArtsDesk, ExplorationDesk, GuildDesk } from './professional-societies'
import { lineageOfficePath, lineagePractitioner, lineageRecipe, workshopPath } from '../lib/lineage-workshop'
import { ActivityBalance } from './individual-treasury'
import { careerHome, careerCurrent } from '../lib/career-actions'

const professionalAreas = { annuaire: 'Annuaire', commandes: 'Mes commandes', parcours: 'Apprentissage', guildes: 'Mes guildes', arts: 'Jardins des Arts', sciences: 'Établissements et sciences', expeditions: 'Expéditions', chapitres: 'Ordres de chevalerie', salons: 'Salons et lectures', plis: 'Mes plis' }
export async function ProfessionalDesk({ a, q }: { a: Actor; q: Search }) {
  const db = pool()
  if (!await economyTest(db)) {
    if(q.vue==='expeditions')return <Page title="Bureau des Explorateurs" kicker="Atlas impérial"><Panel><p>Le registre des expéditions collectives n’est pas ouvert pour cette campagne.</p><a href="/jeu/exploration">Exploration planétaire</a></Panel></Page>
    notFound()
  }
  const p = await one<Professional>(db, 'SELECT * FROM civil_players WHERE account=$1', [a.id])
  if (!p) return <Page title="Comptoirs professionnels" room={rooms.guildes}><Panel>Rejoignez une Maison avec votre personnage actif pour accéder aux Comptoirs.</Panel></Page>
  const cycle = await latestCycle(db), view = q.vue || 'annuaire'
  if(!p.house&&!['annuaire','commandes'].includes(view))return <Page title="Comptoirs professionnels"><Panel><p>Cette activité demande une Maison reconnue.</p><a href="/jeu/professions?vue=annuaire">Annuaire des services</a></Panel></Page>
  const areas = {...professionalAreas,...(await souffleEnabled(db)?{souffle:'Institutions du Souffle'}:{})}
  if (!Object.hasOwn(areas, view)) notFound()
  const title = areas[view as keyof typeof areas]
  if (!title) notFound()
  if (view === 'salons' && q.fiche === 'papier') return <ReadingSheet p={p} id={q.support || ''} />
  const [points, paPrices] = cycle ? await Promise.all([
    activityPoints(db, cycle.number, p.id), activityPointPrices(db, cycle.number),
  ]) : [null, null]
  const slot = cycle && !points ? await one(db, "SELECT kind,state FROM pro_slots WHERE person=$1 AND cycle=$2 AND state<>'libérée' AND pa_cost IS NULL", [p.id, cycle.number]) : null
  const desk = { p, a, cycle, paPrices }
  const inCharacter = q.origine === 'personnage'
  const showPoints = !inCharacter || !await auraEnabled(db)
  const personalView=careerCurrent('/jeu/professions',view)
  return <Page title={title} kicker={p.name+(view==='expeditions'?' · Atlas impérial':' · Carrière')} room={view === 'arts' ? rooms.saison : view === 'expeditions' ? rooms.atlas : rooms.guildes}>
    {p.profession==='MEDECIN'&&<nav className="actions"><a href="/jeu/sante">Mon cabinet médical</a><a href="/bibliotheque/medecine#officine">Collège impérial de médecine · Pharmacopée</a></nav>}
    {view==='expeditions'?<nav className="subnav" aria-label="Expéditions"><a href="/jeu/exploration">Exploration planétaire</a><a href="/jeu/professions?vue=expeditions" aria-current="page">Bureau des Explorateurs</a><a href="/jeu/secrets?vue=expeditions">Demandes de missions</a></nav>:<p className="actions">{personalView==='bureau'&&<a href={careerHome}>← Retour à mon bureau de métier</a>}<a href="/jeu/comptoirs">Comptoirs de marchandises</a><a href="/regles/regles-iii">Livre des Métiers</a>{lineagePractitioner(p) && <a href={workshopPath}>Atelier des lignages</a>}</p>}
    <div className="pro-cycle"><strong>{cycle ? 'Cycle ' + cycle.number + ' · ' + cycle.state : 'Avant le premier cycle'}</strong>
      {points && showPoints ? <ActivityBalance points={points} /> : showPoints ? <span>{slot ? 'Action personnelle ' + slot.state + ' · ' + slot.kind : cycle?.trading ? 'Votre action personnelle est disponible.' : 'Les actions de cycle sont closes.'}</span> : <span>Le registre de l’Aura est ouvert.</span>}
      {cycle?.trading && <small>Clôture le {new Intl.DateTimeFormat('fr-BE', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Brussels' }).format(cycle.ends)} (Bruxelles)</small>}</div>
    {view === 'souffle' ? <><SouffleDesk p={p}/><SouffleOrdinations p={p}/><SouffleTreasuryDesk p={p} cycle={cycle}/><SoufflePollDesk p={p} cycle={cycle}/></> : view === 'annuaire' ? <ProfessionalMarket {...desk} q={q} /> : view === 'commandes' ? <ProfessionalOrders {...desk} /> : view === 'parcours' ? <ProfessionalLearning {...desk} /> : view === 'guildes' ? <GuildDesk {...desk} /> : view === 'arts' ? <><p><a href="/jeu/illustrations-militaires#chevalet">Illustrer une légion ou une flotte</a></p><ArtsDesk {...desk} /><HonorsDesk {...desk} /></> : view === 'sciences' ? <SciencesDesk {...desk} /> : view === 'expeditions' ? <ExplorationDesk {...desk} /> : view === 'chapitres' ? <ChapterDesk {...desk} /> : view === 'salons' ? <SalonDesk {...desk} q={q} /> : <LettersDesk {...desk} />}
  </Page>
}
export async function ProfessionalOffice({ a }: { a: Actor }) {
  const db = pool()
  if (!await economyTest(db) || !await allowed(db, a, 'régie')) notFound()
  const people = await rows(db, 'SELECT id,name FROM pro_players ORDER BY name,id')
  const cycle = await latestCycle(db)
  const proofs = await rows(db, `SELECT e.* FROM pro_evidence e WHERE state IN ('à examiner','en recours') AND witness IS DISTINCT FROM $1
    AND NOT EXISTS(SELECT FROM people p WHERE p.account=$1 AND (p.id=e.person OR p.id=e.party)) ORDER BY cycle,id`, [a.id])
  const leads = await rows(db, 'SELECT id,title,degree,recognition FROM pro_leads ORDER BY title,id')
  const charges = await rows(db, `SELECT m.*,coalesce(p.sheet->>'nom','Personnage') name FROM pro_mandates m JOIN people p ON p.id=m.person
    WHERE active AND until_at>now() ORDER BY name,role,scope`)
  return <Page title="Greffe des professions" kicker="Campagne d’essai" room={rooms.guildes}>
    <nav className="subnav"><a href="/regie/economie">Cycles et bilans à blanc</a><a href="/regie">Retour à la régie</a>{await lineageRecipe(db) && <a href={lineageOfficePath}>Archives généalogiques</a>}</nav>
    <CollectiveMissionOffice/><SouffleOffice/><SoufflePollOffice/><Panel title="Mandats professionnels">{charges.map(m => <p key={m.person + m.role + m.scope}>{m.name} · {m.role} · {guilds[m.scope] || chapters[m.scope] || skillName(m.scope)} · {m.source}</p>)}
      {people.length > 0 && <details className="record"><summary>Consigner ou retirer un mandat</summary>{(['admettre', 'enseigner', 'attester', 'examiner', 'trésor-guilde', 'maître-chevalier', 'garde-chapitre'] as const).map(role =>
        <details className="record" key={role}><summary>{({ admettre: 'Admissions de guilde', enseigner: 'Transmission du savoir', attester: 'Attestation des réalisations', examiner: 'Examen des maîtrises', 'trésor-guilde': 'Trésorerie de guilde', 'maître-chevalier': 'Formation des écuyers', 'garde-chapitre': 'Garde du chapitre' })[role]}</summary>
          <Act staff op="mandat" values={{ charge: role }} label="Enregistrer l’acte"><Select name="personne" label="Titulaire" items={people.map(p => [p.id, p.name])} required />
            <Select name="domaine" label="Domaine du mandat" items={['admettre', 'trésor-guilde'].includes(role) ? Object.entries(guilds) : ['maître-chevalier', 'garde-chapitre'].includes(role) ? Object.entries(chapters) : civilSkills.map(s => [s.id, s.name])} required />
            <Select name="choix" label="Décision" items={['accorder', 'retirer']} empty={null} />
            <label>Échéance du mandat (jour UTC)<input name="fin" type="date" /></label><label>Acte de référence<input name="acte" required maxLength={350} /></label>
          </Act></details>)}</details>}</Panel>
    <Panel title="Accomplissements et recours">{proofs.length ? proofs.map(e => <EvidenceReview staff key={e.id} e={e} />) : <Empty>Aucune pièce en attente d’examen.</Empty>}</Panel>
    <Panel title="Modèles scientifiques documentaires"><details className="record"><summary>Consigner un modèle</summary><Act staff op="modèle-scientifique" label="Enregistrer le modèle">
      <Select name="type" label="Type de recherche" items={['relevé de vestige', 'étude de liaison']} required /><label>Intitulé<input name="titre" required maxLength={160} /></label>
      <Note name="objet" label="Question accessible aux chercheurs" max={700} /><Note name="resultat" label="Résultat réservé aux participants après deux cycles" max={1200} />
      <label>Référence du modèle<input name="source" required maxLength={300} /></label></Act></details></Panel>
    <FencingOffice a={a}/>
    <HonorsOffice /><SalonOffice people={people.map(p => [p.id, p.name])} />
    <ChapterOffice people={people.map(p => [p.id, p.name])} cycle={cycle?.trading ? cycle.number : 0} />
    <LettersOffice people={people.map(p => [p.id, p.name])} />
    <Panel title="Pistes locales"><details className="record"><summary>Préparer une piste</summary><Act staff op="préparer-piste" label="Enregistrer le modèle privé">
      <label>Titre connu des lecteurs autorisés<input name="titre" maxLength={180} required /></label><Note name="indice" label="Indice initial" />
      <label>Source du scénario<input name="source" maxLength={300} required /></label>{[1, 2, 3].map(i => <Note key={i} name={'degre' + i} label={'Révélation préparée du degré ' + i} max={1200} />)}
      <small>Étude locale sans franchissement de porte. Chaque révélation reste privée jusqu’à sa résolution.</small></Act></details>
      {leads.map(l => <details key={l.id} className="record"><summary>{l.title} · degré {l.degree}/3</summary>
        {people.length > 0 && <Act staff op="confier-piste" row={l} label="Confier l’indice à ce personnage"><Select name="personne" label="Lecteur autorisé" items={people.map(p => [p.id, p.name])} required /></Act>}
        {l.degree === 3 && !l.recognition && <Act staff op="reconnaître-piste" row={l} label="Reconnaître le relevé"><Note name="reconnaissance" label="Conclusions attestées et degré de certitude" max={1300} /></Act>}
        {l.recognition && <p>{l.recognition}</p>}</details>)}</Panel>
  </Page>
}
