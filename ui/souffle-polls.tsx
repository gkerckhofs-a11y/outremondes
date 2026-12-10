import { BudgetTerms, SynodBudgetFields } from './souffle-treasuries'
import { synodBudgetTerms } from '../lib/souffle-treasuries'
import { bishopDioceses } from '../lib/souffle-synods'
import { soufflePromulgationRights, soufflePublishedActs } from '../lib/souffle-acts'
import { randomUUID } from 'node:crypto'
import { auraEnabled } from '../lib/aura'
import { one, pool, rows } from '../lib/db'
import { isSouffleElection, souffleEnabled, souffleTraditions } from '../lib/souffle-offices'
import { souffleElectors, soufflePollKinds } from '../lib/souffle-polls'
import { Act, Decision, Note, type Desk, type Options } from './professional-common'
import { Panel, Select, type R } from './shared'

const kindName = (kind: keyof typeof soufflePollKinds) => soufflePollKinds[kind]
const pollLabel = (poll: R) => poll.kind==='direction'
  ? (poll.tradition==='eren' ? 'Élection du Premier Guide' : 'Élection du Premier Maître')
  : kindName(poll.kind)
const rules: Record<string,string> = {
  ordinaire: 'La moitié des sièges au moins doit participer au scrutin. Pour être adopté, le texte doit recueillir plus de la moitié de l’Aura engagée.',
  doctrine: 'Les deux tiers des sièges au moins doivent participer au scrutin. Pour être adopté, le texte doit recueillir au moins les deux tiers de l’Aura engagée.',
  synode: 'Le collège réunit les titulaires des charges du diocèse. Le quorum est fixé à la moitié des sièges. Le texte doit recueillir plus de la moitié de l’Aura engagée.',
  direction: 'Le quorum est fixé à la moitié des sièges. Pour être élu, un candidat doit recueillir plus de la moitié de l’Aura engagée.',
  conclave: 'Le quorum est fixé aux deux tiers des sièges. Pour être élu, un candidat doit recueillir au moins les deux tiers de l’Aura engagée.',
  'trois-voix': 'Le quorum est fixé à la moitié des sièges. Le texte doit recueillir plus de la moitié de l’Aura engagée et l’accord signé de chacune des trois traditions.',
}
const eligibleForCouncil = (tradition: string, office: R) => office.tradition===tradition &&
  (tradition==='naera' || office.role==='délégué')

function BallotResult({ poll, choices }: { poll: R; choices: R[] }) {
  if (!poll.result) return null
  const winner = choices.find(candidate=>candidate.person===poll.result.elected)
  return <p>{!poll.result.quorum ? 'Quorum non atteint.' :
    isSouffleElection(poll.kind) ? (winner ? 'Élu à ce tour · '+winner.name : 'Aucun élu à ce tour.') :
    poll.result.adopted ? 'Texte adopté.' :
    poll.result.agreement===false ? 'Texte non adopté. Les accords des trois traditions n’ont pas tous été signés.' : 'Texte non adopté.'}</p>
}

export async function SoufflePollDesk({ p,cycle }: { p: Desk['p']; cycle?: Desk['cycle'] }) {
  const db = pool()
  const rights = await soufflePromulgationRights(db,p)
  const dioceses = p.profession==='DESSERVANT' ? await bishopDioceses(db,p.id) : []
  const parish = dioceses.map(({place})=>place.toLowerCase())
  const acts = await soufflePublishedActs(db,p.id)
  const polls = await rows(db, `SELECT s.*,a.promulgated_at,s.closes_at>statement_timestamp() AS accepting,
    (o.state='active') AS can_vote
    FROM souffle_polls_v51 s LEFT JOIN souffle_voters_v51 v ON v.poll=s.id AND v.person=$1
    LEFT JOIN souffle_offices_v51 o ON o.id=v.office
    LEFT JOIN souffle_acts_v51 a ON a.poll=s.id
    WHERE v.person IS NOT NULL OR (s.kind IN ('conclave','direction') AND s.opened_at IS NULL AND EXISTS(
      SELECT 1 FROM souffle_offices_v51 WHERE holder=$1 AND tradition=s.tradition AND state='active'
        AND role=CASE WHEN s.kind='conclave' THEN 'cardinal' ELSE 'délégué' END))
    OR (s.kind='synode' AND lower(s.diocese)=ANY($4::text[]))
    OR ((s.tradition=ANY($2::text[]) OR ($3::boolean AND s.tradition='naera' AND s.kind='ordinaire'))
      AND s.kind NOT IN ('conclave','direction','synode') AND s.result->>'adopted'='true' AND a.poll IS NULL)
    ORDER BY s.opened_at DESC NULLS FIRST,s.id`,[p.id,rights.directions,rights.acting,parish])
  if (!polls.length && !acts.length && !dioceses.length) return null
  return <>
    {acts.length>0 && <Panel title="Actes promulgués du Souffle">
      {await Promise.all(acts.map(async act=>{
        const order = act.kind==='synode' ? await synodBudgetTerms(db,act.poll) : null
        return <details className="record" key={act.poll} id={'acte-souffle-'+act.poll}>
          <summary>{act.title} · {act.diocese || (act.tradition ? souffleTraditions[act.tradition as keyof typeof souffleTraditions].name : kindName(act.kind))}</summary>
          <p>{act.text_version}</p>
          {order && <BudgetTerms order={order}/>}
        </details>
      }))}
    </Panel>}
    <Panel title="Scrutins du Souffle">
    {dioceses.length>0 && <details className="record"><summary>Préparer un synode du diocèse</summary>
      <Act view="souffle" op="souffle-préparer-synode" label="Préparer le synode">
        <Select name="diocèse" label="Diocèse" items={dioceses.map(o=>[o.id,o.place])} required/>
        <label>Titre<input name="titre" maxLength={150} required/></label>
        <Note name="texte" label="Texte soumis au synode" max={4000}/>
        <SynodBudgetFields p={p}/>
      </Act>
    </details>}
    {await Promise.all(polls.map(async poll => {
      const budget = poll.kind==='synode' ? await synodBudgetTerms(db,poll.id) : null
      const bishop = poll.kind==='synode' && parish.includes(poll.diocese?.toLowerCase())
      const candidates = isSouffleElection(poll.kind)
        ? await rows(db,'SELECT person,name FROM souffle_candidates_v51 WHERE poll=$1 ORDER BY name,person',[poll.id])
        : []
      const choice: Options = isSouffleElection(poll.kind) ? candidates.map(candidate=>[candidate.person,candidate.name]) : [['pour','Pour'],['contre','Contre']]
      const stake = await one(db,`SELECT choice,sum(amount)::text AS total FROM souffle_vote_stakes_v51
        WHERE poll=$1 AND person=$2 AND amount>0 GROUP BY choice`,[poll.id,p.id])
      const assent = poll.kind==='trois-voix' && await one(db,
        'SELECT 1 FROM souffle_assents_v51 WHERE poll=$1 AND person=$2',[poll.id,p.id])
      return <details className="record" key={poll.id}>
        <summary>{poll.title} · {pollLabel(poll)}{poll.diocese ? ' · '+poll.diocese : ''}</summary>
        <p>{poll.text_version}</p>
        <p>{rules[poll.kind]}</p>
        <BallotResult poll={poll} choices={candidates}/>
        {budget && <BudgetTerms order={budget}/>}
        {bishop && budget && !budget.executed_operation && poll.promulgated_at && cycle?.trading &&
          <Act view="souffle" op="souffle-payer-synode" row={poll} values={{cycle:cycle.number}} label="Verser la dépense votée">
            <Decision name="accord" label="Je confirme le versement selon le mandat promulgué."/>
          </Act>}
        {!isSouffleElection(poll.kind) &&
          (poll.kind==='synode' ? bishop :
            rights.directions.includes(poll.tradition) || (rights.acting && poll.tradition==='naera' && poll.kind==='ordinaire')) &&
          poll.result?.adopted && !poll.promulgated_at &&
          <Act view="souffle" op="souffle-promulguer-acte" row={poll} label="Promulguer le texte">
            <label>Référence de l’acte<input name="acte" maxLength={400} required/></label>
          </Act>}
        {bishop && !poll.opened_at && <Act view="souffle" op="souffle-ouvrir-synode" row={poll} label="Ouvrir le vote du synode">
          <label>Durée en heures<input name="heures" type="number" min={1} max={336} required/></label>
        </Act>}
        {bishop && poll.opened_at && !poll.accepting && !poll.closed_at &&
          <Act view="souffle" op="souffle-clore-synode" row={poll} label="Dépouiller le scrutin du synode"/>}
        {!poll.opened_at && isSouffleElection(poll.kind) && (candidates.some(candidate=>candidate.person===p.id) ?
          <Act view="souffle" op="souffle-candidature" row={poll} values={{accord:'non'}} label="Retirer ma candidature"/> :
          <Act view="souffle" op="souffle-candidature" row={poll} label="Déposer ma candidature">
            <Decision name="accord" label="J’accepte de figurer au prochain tour."/>
          </Act>)}
        {poll.opened_at && !poll.closed_at && <p>Fin du vote · {new Intl.DateTimeFormat('fr-BE',{dateStyle:'long',timeStyle:'short',timeZone:'Europe/Brussels'}).format(poll.closes_at)} (Bruxelles)</p>}
        {stake && <p>Votre mise · {stake.total} Aura · {choice.find(([id])=>id===stake.choice)?.[1]}</p>}
        {poll.accepting && !poll.closed_at && poll.can_vote && p.profession==='DESSERVANT' && <>
          <Act view="souffle" op="souffle-voter" row={poll} values={{mise:randomUUID(),...(stake?{choix:stake.choice}:{})}} label="Engager ma mise">
            {!stake && <Select name="choix" label="Votre choix secret" items={choice} required/>}
            <label>Points d’Aura<input name="quantite" type="number" min={1} max={1000000} required/></label>
            <p>La mise est définitive.</p>
          </Act>
          {!stake && <Act view="souffle" op="souffle-voter" row={poll}
            values={{mise:randomUUID(),choix:'abstention',quantite:0}} label="M’abstenir sans mise"/>}
          {poll.kind==='trois-voix' && (assent ? <p>Vous avez signé l’accord de votre tradition.</p> :
            <Act view="souffle" op="souffle-assentiment" row={poll} label="Signer l’accord de ma tradition">
              <Decision name="accord" label="Ma tradition consent explicitement à ce texte."/>
            </Act>)}
        </>}
      </details>
    }))}
  </Panel></>
}

export async function SoufflePollOffice() {
  const db = pool()
  if (!await souffleEnabled(db) || !await auraEnabled(db)) return null
  const [electors,polls] = await Promise.all([souffleElectors(db),rows(db,`SELECT s.*,
    s.closes_at<=statement_timestamp() AS elapsed,a.promulgated_at,
    o.state AS installation, EXISTS(SELECT 1 FROM souffle_polls_v51 n WHERE n.previous_round=s.id) AS followed,
    EXISTS(SELECT 1 FROM pro_players p WHERE p.id::text=s.result->>'elected' AND p.profession='DESSERVANT') AS eligible,
    (SELECT count(*)::int FROM souffle_candidates_v51 WHERE poll=s.id) AS candidates
    FROM souffle_polls_v51 s LEFT JOIN souffle_acts_v51 a ON a.poll=s.id
    LEFT JOIN souffle_offices_v51 o ON o.election=s.id ORDER BY s.opened_at DESC NULLS FIRST,s.id`)])
  return <Panel title="Scrutins du Souffle">
    <details className="record"><summary>Préparer un scrutin</summary>
      <Act staff op="souffle-préparer-scrutin" label="Consigner le texte du scrutin">
        <Select name="type_scrutin" label="Instance" items={Object.entries(soufflePollKinds).filter(([id])=>id!=='synode')} required/>
        <Select name="tradition" label="Tradition pour un concile, une décision doctrinale ou une élection de direction" items={Object.entries(souffleTraditions).map(([id,t])=>[id,t.name])}/>
        <label>Référence de la vacance pour une élection<input name="vacance" maxLength={400}/></label>
        <label>Titre<input name="titre" maxLength={150} required/></label>
        <Note name="texte" label="Texte soumis ou objet du tour" max={4000}/>
      </Act>
    </details>
    {await Promise.all(polls.map(async poll => <details className="record" key={poll.id}>
      <summary>{poll.title} · {pollLabel(poll)}{poll.diocese ? ' · '+poll.diocese : ''}</summary>
      <p>{poll.text_version}</p>
      {poll.result && <BallotResult poll={poll} choices={isSouffleElection(poll.kind) ?
        await rows(db,'SELECT person,name FROM souffle_candidates_v51 WHERE poll=$1',[poll.id]) : []}/>}
      {poll.closed_at && isSouffleElection(poll.kind) && !poll.result?.elected && !poll.followed &&
        <Act staff op="souffle-tour-suivant" row={poll} values={{tour:randomUUID()}} label="Préparer le tour suivant"/>}
      {poll.result?.elected && !poll.installation &&
        <Act staff op={poll.eligible?'souffle-installer-élu':'souffle-clore-installation'} row={poll}
          label={poll.eligible?'Proposer l’installation à l’élu':'Consigner l’impossibilité d’installation'}>
          <label>Référence de l’acte motivé<input name="acte" maxLength={400} required/></label>
        </Act>}
      {poll.installation && <p>Installation · {poll.installation}</p>}
      {poll.kind==='trois-voix' && poll.result?.adopted && !poll.promulgated_at &&
        <Act staff op="souffle-promulguer-acte" row={poll} label="Consigner la promulgation">
          <label>Référence de l’acte de l’institution<input name="acte" maxLength={400} required/></label>
        </Act>}
      {!poll.opened_at && poll.kind!=='synode' && <Act staff op="souffle-ouvrir-scrutin" row={poll} label="Figer le collège et ouvrir le scrutin">
        {poll.kind==='trois-voix' && Object.entries(souffleTraditions).map(([id,t])=>
          <Select key={id} name={'siège_'+id} label={t.name} required
            items={electors.filter(e=>eligibleForCouncil(id,e)).map(e=>[e.id,e.name+' · '+e.role])}/>)}
        {isSouffleElection(poll.kind) && <p>Candidatures consenties · {poll.candidates}</p>}
        <label>Durée en heures<input name="heures" type="number" min={1} max={336} required/></label>
      </Act>}
      {poll.elapsed && !poll.closed_at && <Act staff op="souffle-clore-scrutin" row={poll} label="Dépouiller le scrutin"/>}
    </details>))}
  </Panel>
}
