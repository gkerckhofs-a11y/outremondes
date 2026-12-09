import { pool, rows } from '../lib/db'
import { activeCollectiveClaims, claimableDiscoveries, claimRight } from '../lib/collective-claims'
import { isLord } from '../lib/war-command'
import { Act, Decision, Note, type Desk } from './professional-common'
import { Panel, Select } from './shared'

export async function CollectiveClaimsDesk({p,cycle}: {p:Desk['p']; cycle:Desk['cycle']}) {
  if (!cycle?.trading) return null
  const db=pool()
  if (!await isLord(db,p)) return null
  const canClaim=await claimRight(db,p,cycle.number)
  const targets=canClaim ? await claimableDiscoveries(db,p,cycle.number) : []
  const claims=await activeCollectiveClaims(db,p.house)
  if (!targets.length && !claims.length) return null
  return <Panel title="Revendications de ma Maison">
    {targets.map(target=><details className="record" key={target.world}><summary>{target.name}</summary>
      <p>{target.public_notice}</p>
      <Act view="expeditions" op="collectif-revendiquer" values={{cycle:cycle.number,...(target.expedition?{découverte:target.expedition}:{monde:target.world})}} label="Publier la revendication">
        <Note name="texte" label="Déclaration publique de la Maison" max={1000}/>
        <Decision name="accord" label={target.expedition ? 'Je rends publiques la notice de la découverte et cette déclaration.' : 'Je publie cette déclaration au nom de ma Maison.'}/>
      </Act>
    </details>)}
    {claims.map(claim=><details className="record" key={claim.id}><summary>{claim.world} · jusqu’au cycle {claim.until_cycle-1}</summary>
      <p>{claim.declaration}</p>
      {canClaim && claim.until_cycle===cycle.number+1 && <Act view="expeditions" op="collectif-renouveler-revendication"
        values={{cycle:cycle.number,précédente:claim.id}} label="Renouveler la revendication">
        <label>Déclaration renouvelée<textarea name="texte" defaultValue={claim.declaration} rows={2} maxLength={1000} required/></label>
        <Decision name="accord" label="J’autorise cette déclaration pour ce cycle et le suivant."/>
      </Act>}
      <Act view="expeditions" op="collectif-retirer-revendication" row={claim} values={{cycle:cycle.number}} label="Retirer la revendication">
        <Decision name="accord" label="Je confirme le retrait de cette revendication."/>
      </Act>
    </details>)}
  </Panel>
}

export async function ExpansionOfferOffice() {
  const options=await rows(pool(),`SELECT d.expedition id,f.name,d.expansion_open FROM collective_discoveries_v51 d
    JOIN fiefs f ON f.id=d.world WHERE d.recognized_at IS NOT NULL ORDER BY f.name,d.expedition`)
  if (!options.length) return null
  return <Panel title="Mondes découverts et ouverts aux revendications">
    {options.map(offer=><details className="record" key={offer.id}><summary>{offer.name} · {offer.expansion_open?'ouvert':'fermé'}</summary>
      <Act staff op="collectif-ouverture-expansion" row={offer} label="Consigner la décision">
        <Select name="choix" label="Décision" items={['ouvrir','fermer']} required/>
        <label>Référence de l’acte<input name="source" maxLength={300} required/></label>
      </Act>
    </details>)}
  </Panel>
}
