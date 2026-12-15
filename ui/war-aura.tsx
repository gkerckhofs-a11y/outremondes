import { one, pool, type Actor } from '../lib/db'
import { transportNetwork } from '../lib/marches'
import { warAuraDesk, warAuraPrices } from '../lib/war-aura'
import { militaryRewardCategories, militaryRewardDesk, warRewardPlanDesk } from '../lib/war-rewards'
import { Btn, Form, Panel, Select } from './shared'

export async function MobilisationPrices() {
  const prices=await warAuraPrices(pool())
  if (!prices) return null
  const offensive=prices.find(p=>p.code==='mobilisation-offensive')
  const support=prices.find(p=>p.code==='soutien-offensif')
  return <p>Coût de la mobilisation · {offensive ? 'Attaque, siège ou blocus · '+offensive.points+(offensive.points===1?' point':' points')+' d’Aura.' : 'Attaque, siège et blocus indisponibles.'}{' '}
    {support ? 'Soutien offensif · '+support.points+(support.points===1?' point':' points')+' d’Aura.' : 'Soutien offensif indisponible.'}{' '}
    Une fois l’ordre enregistré, le suzerain et le général titulaire peuvent signer leur part.</p>
}

export async function WarAuraFunding({a,cycle,army,back}:{a:Actor;cycle:number;army:string;back:string}) {
  const view=await warAuraDesk(pool(),a,cycle,army)
  if (!view) return null
  const remaining=view.cost-view.funded
  const values={cycle,groupe:army,version:view.order.revision}
  const target=view.order.instructions.target
  const destination=target && ((await one(pool(),'SELECT name FROM fiefs WHERE id=$1',[target]))?.name ??
    (await transportNetwork(pool())).systemById.get(target)?.name)
  return <details className="record" open>
    <summary>Mobilisation en Aura · {view.funded} / {view.cost}</summary>
    <p>Ordre {view.order.instructions.action}{destination && ' · '+destination} · version {view.order.revision}. Réservez la totalité des points avant le gel des ordres.</p>
    {view.own>0
      ? <Form action="aura-ordre" back={back} values={{...values,operation:'retirer'}}>
        <p>Votre part réservée · {view.own} {view.own===1?'point':'points'} d’Aura.</p>
        <label><input name="accord" type="checkbox" value="oui" required/> Je retire ma part.</label>
        <Btn>Libérer ma réservation</Btn>
      </Form>
      : remaining>0 && <Form action="aura-ordre" back={back} values={{...values,operation:'signer'}}>
        <label>Ma part en points d’Aura<input name="points" type="number" min={1} max={remaining} defaultValue={remaining} required/></label>
        <label><input name="accord" type="checkbox" value="oui" required/> J’autorise l’engagement de ma part pour cette version de l’ordre.</label>
        <Btn>Réserver ma part</Btn>
      </Form>}
  </details>
}

const allocationLabels = {
  suzerain: 'Tout au suzerain',
  commandement: 'Tout au commandement titulaire',
  partage: 'Partage égal, point impair au commandement',
} as const
const rewardLabels = {
  mineure: 'Victoire mineure',
  majeure: 'Victoire majeure',
  défense: 'Défense réussie',
  conquête: 'Conquête contestée',
} as const

export async function WarRewardPlan({a,cycle,army,back}:{a:Actor;cycle:number;army:string;back:string}) {
  const view = await warRewardPlanDesk(pool(),a,cycle,army)
  if (!view) return null
  const {plan} = view
  const values = {cycle,groupe:army,ordre:view.version,version:view.revision}
  return <details className="record">
    <summary>Répartition d’une éventuelle prime militaire</summary>
    {plan && <>
      <p>{allocationLabels[plan.allocation]}. Signature du suzerain {plan.lord_signed ? 'reçue' : 'attendue'}.
        {view.officer && ` Signature du ${view.orbital ? 'commandement orbital' : 'commandement terrestre'} ${plan.officer_signed ? 'reçue' : 'attendue'}.`}</p>
      {plan.objective && <p>Objectif déclaré · {plan.objective}</p>}
      <p>{Object.entries(rewardLabels).map(([category,label]) => label + ' ' + plan.rates[category as keyof typeof rewardLabels].points).join(' · ')}</p>
      {!(view.player===view.lord ? plan.lord_signed : plan.officer_signed) &&
        <Form action="prime-militaire" back={back} values={{...values,operation:'signer'}}>
          <label><input name="accord" type="checkbox" value="oui" required/> Je signe cette répartition pour l’ordre en cours.</label>
          <Btn>Signer la répartition</Btn>
        </Form>}
    </>}
    <Form action="prime-militaire" back={back} values={{...values,operation:'proposer'}}>
      <Select name="repartition" label="Répartition" empty={null} value={plan?.allocation ?? 'suzerain'}
        items={Object.entries(allocationLabels).filter(([role]) => role === 'suzerain' || view.officer)} />
      <label>Objectif stratégique, le cas échéant<textarea name="objectif" maxLength={400} rows={2} defaultValue={plan?.objective}/></label>
      <label><input name="accord" type="checkbox" value="oui" required/> Je signe et soumets cette répartition avant le gel de l’ordre.</label>
      <Btn>{plan ? 'Remplacer la proposition et signer' : 'Proposer et signer'}</Btn>
    </Form>
  </details>
}

export async function MilitaryRewardOffice({a,back}:{a:Actor;back:string}) {
  const facts = await militaryRewardDesk(pool(),a)
  if (!facts.length) return null
  return <Panel title="Primes militaires">
    {facts.map(f => {
      const categories = militaryRewardCategories(f)
      return <details className="record" key={f.id}>
        <summary>Cycle {f.cycle} · {f.house_name} · {f.site_name ?? f.site ?? 'Rencontre'} · {f.theatre}</summary>
        <p>Formation {f.army} · {allocationLabels[f.allocation]} · {f.lord_name ?? 'Suzerain'}{f.officer_name && ' / ' + f.officer_name}</p>
        <p>Rapport de campagne · {f.report.type} · force défensive {f.report.defenders?.strength ?? 0}
          {' · forces d’attaque ' + f.report.attackers.map(side => side.strength).join(', ')}.</p>
        {f.objective && <p>Objectif déclaré · {f.objective}</p>}
        {f.qualified ? <>
          <p>Prime qualifiée · {rewardLabels[f.qualified]} · {f.distribution?.reduce((total,part)=>total+part.paid,0)} points versés sur {f.rates[f.qualified].points}.</p>
          <p>{f.award_reason}</p>
        </> : !categories.length ?
          <p>{f.colony_state === 'retirée' ? 'Chantier retiré. Le titre n’a pas été inscrit.' : 'En attente de l’inscription du titre.'}</p> :
          <Form action="régie-prime-militaire" back={back} values={{fait:f.id}}>
            <Select name="categorie" label="Résultat confirmé" empty={null}
              items={categories.map(c => [c,rewardLabels[c] + ' · ' + f.rates[c].points + ' Aura'])} />
            <label>Motif et preuve du résultat<textarea name="motif" rows={3} maxLength={1000} required/></label>
            <Btn>Qualifier et verser la prime</Btn>
          </Form>}
      </details>
    })}
  </Panel>
}
