import { one, pool, rows, type Actor } from '../lib/db'
import { activeCollectiveClaims, claimableDiscoveries, claimRight, claimsEnabled } from '../lib/collective-claims'
import { latestCycle } from '../lib/economy-ledger'
import { member } from '../lib/politics'
import type { Professional } from '../lib/professional'
import { isLord } from '../lib/war-command'
import { claimsPath } from '../lib/palace-routes'
import { Act, Decision, Note } from './professional-common'
import { Empty, Panel, Select } from './shared'

// Resolve the active House server-side. Only the title holder may see private
// eligible discoveries or submit the existing claim actions.
export async function CollectiveClaimsDesk({a}:{a:Actor}) {
  const db=pool(),m=await member(db,a.id)
  if(!m)return <Panel title="Revendications territoriales"><Empty>Rejoignez une Maison reconnue pour consulter son registre territorial.</Empty></Panel>
  const enabled=await claimsEnabled(db)
  const [p,cycle,claims]=enabled?await Promise.all([
    one<Professional>(db,'SELECT * FROM pro_players WHERE account=$1 AND house=$2 AND id=$3',[a.id,m.house,m.person]),
    latestCycle(db),activeCollectiveClaims(db,m.house)
  ]):[undefined,undefined,[]] as const
  const signer=!!p&&await isLord(db,p)
  const canAct=Boolean(signer&&cycle?.trading)
  const canClaim=!!p&&!!cycle?.trading&&signer&&await claimRight(db,p,cycle.number)
  const targets=canClaim&&p&&cycle?await claimableDiscoveries(db,p,cycle.number):[]
  return <>
    <Panel title="Les prétentions de la Maison">
      <div className="palace-dossier-next"><p>Au-delà des fiefs reconnus s’étendent des mondes dont aucune bannière ne peut encore se dire maîtresse. Par une déclaration solennelle, une Maison peut faire connaître à l’Imperium son ambition d’y établir son avenir.</p>
      <p>Cette déclaration engage la parole de la Maison et ouvre la voie aux négociations. Elle ne confère toutefois ni titre de propriété, ni réservation, ni contrôle militaire. D’autres Maisons peuvent revendiquer le même monde.</p></div>
      <p>Le titulaire du titre signe au nom de la Maison. Une nouvelle revendication exige le mode Expansion, un cycle ouvert et un monde admissible. La déclaration reste valable pour le cycle en cours et le suivant ; elle peut être renouvelée au dernier cycle ou retirée.</p>
      <p>La revendication d’une découverte encore confidentielle rend sa notice publique. Elle ne dispense jamais des conditions d’expansion, de colonisation et d’investiture.</p>
      <a href="/atlas?vue=decouvertes">Consulter les déclarations publiées dans l’Atlas →</a>
    </Panel>
    <Panel title="Revendications en vigueur">
      {!claims.length&&<Empty>Aucune prétention territoriale de votre Maison ne figure actuellement au registre.</Empty>}
      {claims.map(claim=><details className="record" key={claim.id}><summary>{claim.world} · jusqu’au cycle {claim.until_cycle-1}</summary>
        <p>{claim.declaration}</p><p><a href={'/atlas/'+encodeURIComponent(claim.world_id)}>Consulter le monde dans l’Atlas</a></p>
        {canAct&&cycle&&<>{canClaim && claim.until_cycle===cycle.number+1 && <Act back={claimsPath} op="collectif-renouveler-revendication"
          values={{cycle:cycle.number,précédente:claim.id}} label="Renouveler la revendication">
          <label>Déclaration renouvelée<textarea name="texte" defaultValue={claim.declaration} rows={3} maxLength={1000} required/></label>
          <Decision name="accord" label="J’autorise cette déclaration pour ce cycle et le suivant."/>
        </Act>}
        <details className="palace-danger"><summary>Retirer cette déclaration</summary>
          <Act back={claimsPath} op="collectif-retirer-revendication" row={claim} values={{cycle:cycle.number}} label="Retirer la revendication">
            <Decision name="accord" label="Je confirme le retrait de cette revendication."/>
          </Act></details></>}
      </details>)}
    </Panel>
    <Panel title="Déclarer une nouvelle revendication">
      {!enabled?<Empty>Le registre des revendications n’est pas encore ouvert dans cette campagne.</Empty>:!signer?<p>Seul le titulaire du titre peut engager publiquement la parole de la Maison. Vous pouvez consulter les déclarations déjà publiées.</p>:!cycle?.trading?<p>Les déclarations reprendront à l’ouverture d’un cycle.</p>:!canClaim?<p>La Maison doit avoir adopté le mode Expansion pour pouvoir déclarer ou renouveler une revendication.</p>:!targets.length?<Empty>Aucun nouveau monde admissible à une revendication n’est actuellement accessible à votre personnage.</Empty>:null}
      {canClaim&&cycle&&targets.map(target=><details className="record" key={target.world}><summary>{target.name}</summary>
        <p>{target.public_notice}</p>
        <Act back={claimsPath} op="collectif-revendiquer" values={{cycle:cycle.number,...(target.expedition?{découverte:target.expedition}:{monde:target.world})}} label="Publier la revendication">
          <Note name="texte" label="Déclaration publique de la Maison" max={1000}/>
          <Decision name="accord" label={target.expedition ? 'Je rends publiques la notice de la découverte et cette déclaration.' : 'Je publie cette déclaration au nom de ma Maison.'}/>
        </Act>
      </details>)}
    </Panel>
  </>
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
