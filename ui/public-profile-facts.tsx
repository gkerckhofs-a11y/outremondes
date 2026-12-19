import { WornHonours } from './honours'
import { catalogue } from '../lib/catalogue'
import { dynastyAge, lifeStatus } from '../lib/dynasty-tree'
import { recognizedHouseTitle } from '../lib/recognized-ranks'
import { IdentityDetails } from './identity'
import { PublicNobility } from './nobility'
import { Portrait, type R } from './shared'

export function PublicProfileFacts({ p, preview = false, mention = s=>s }: { p: R; preview?: boolean; mention?:(s:string)=>React.ReactNode }) {
  const status = lifeStatus({ life: p.vie || '', death: p.décès || '' })
  const age = dynastyAge(p.naissance, p.décès, p.vie)
  // L’attestation ducale de 612 reste dans les actes après la transmission du titre.
  const role = p.dyn_ref === 'AE2' && !p.lord && p.dyn_role === 'Duchesse d’Aelys · Sœur de l’Empereur'
    ? 'Sœur de l’Empereur · Mère d’Aurèle' : p.dyn_role
  const job = catalogue.jobs.find(j => j.id === p.profession)
  return <>
    {!preview && <Portrait id={p.portrait} name={p.nom}/>}
    {role && <p>{mention(role)}</p>}
    {p.dyn_bio && p.dyn_bio !== p.présentation && <p>{mention(p.dyn_bio)}</p>}
    {p.dyn_source && <small>{p.dyn_source}</small>}
    <dl className="dynasty-dates" aria-label="Chronologie du personnage">
      <div><dt>{status.kind === 'deceased' ? 'Âge au décès' : 'Âge en 612'}</dt><dd>{age == null ? 'Inconnu' : age + (age === 1 ? ' an' : ' ans')}</dd></div>
      <div><dt>Naissance</dt><dd>{p.naissance || 'Non documentée'}</dd></div>
      {status.kind !== 'alive' && <div><dt>Décès</dt><dd>{p.décès || 'Non documenté'}</dd></div>}
    </dl>
    <p className={'dynasty-life dynasty-life-' + status.kind}>{status.label}</p>
    <p>
      {preview ? p.maison : <a href={'/maisons/' + p.house}>{p.maison}</a>}
      {p.lord && <> · {recognizedHouseTitle(p.title_house,p.title_act,p.title_rank,p.identity.formeAdresse)}</>}
      {job && <> · {job.name}</>}
      {p.origine && <> · {p.origine}</>}
    </p>
    <WornHonours person={p.id}/>
    <IdentityDetails identity={p.identity}/>
  </>
}

export function PublicProfileProvenance({ p }: { p: R }) {
  return <><PublicNobility eligible={p.eligible} kinds={p.public_kinds}/>{p.source && <p>Source · {p.source}</p>}</>
}
