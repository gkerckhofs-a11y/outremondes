import { one, pool, type Actor } from '../lib/db'
import { systemById } from '../lib/gate-network'
import { warAuraDesk, warAuraPrices } from '../lib/war-aura'
import { Btn, Form } from './shared'

export async function MobilisationPrices() {
  const prices=await warAuraPrices(pool())
  if (!prices) return null
  const offensive=prices.find(p=>p.code==='mobilisation-offensive')
  const support=prices.find(p=>p.code==='soutien-offensif')
  return <p>Mobilisation en recette · {offensive ? 'Attaque, siège ou blocus : '+offensive.points+' points d’Aura.' : 'Attaque, siège et blocus fermés.'}{' '}
    {support ? 'Soutien offensif : '+support.points+' point(s) d’Aura.' : 'Soutien offensif fermé.'}{' '}
    Le suzerain et le général titulaire peuvent signer leur part après enregistrement de l’ordre.</p>
}

export async function WarAuraFunding({a,cycle,army,back}:{a:Actor;cycle:number;army:string;back:string}) {
  const view=await warAuraDesk(pool(),a,cycle,army)
  if (!view) return null
  const remaining=view.cost-view.funded
  const values={cycle,groupe:army,version:view.order.revision}
  const target=view.order.instructions.target
  const destination=target && ((await one(pool(),'SELECT name FROM fiefs WHERE id=$1',[target]))?.name ??
    systemById.get(target)?.name)
  return <details className="record" open>
    <summary>Mobilisation en Aura · {view.funded} / {view.cost}</summary>
    <p>Ordre {view.order.instructions.action}{destination && ' · '+destination} · version {view.order.revision}. Le montant complet doit être réservé au gel.</p>
    {view.own>0
      ? <Form action="aura-ordre" back={back} values={{...values,operation:'retirer'}}>
        <p>Votre part réservée · {view.own} point(s) d’Aura.</p>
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
