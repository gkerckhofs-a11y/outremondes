import { discoveryAllocation, type DiscoveryShare } from '../lib/discovery-allocation'

export function DiscoveryAlternatives({shares,totals}: {
  shares: (DiscoveryShare & {name:string})[]; totals:number[];
}) {
  if (!shares.length || totals.length < 2) return null
  return <section>
    <p>Si la prime est plus faible, votre signature vaut aussi pour les répartitions ci-dessous. Chacun reçoit d’abord la part entière qui lui revient au prorata. Les points restants vont aux membres dont la fraction est la plus élevée. En cas d’égalité, l’identifiant du personnage départage les ex æquo.</p>
    {totals.slice(1).map(total => {
      const allocation = discoveryAllocation(shares,total)
      return <p key={total}>Prime de {total} points · {shares.map(share => share.name+' '+allocation.get(share.person)).join(' · ')}</p>
    })}
  </section>
}
