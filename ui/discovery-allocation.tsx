import { discoveryAllocation, type DiscoveryShare } from '../lib/discovery-allocation'

export function DiscoveryAlternatives({shares,totals}: {
  shares: (DiscoveryShare & {name:string})[]; totals:number[];
}) {
  if (!shares.length || totals.length < 2) return null
  return <section>
    <p>Les signatures couvrent aussi les partages ci-dessous si la mission n’obtient qu’une prime inférieure. Les points sont répartis au prorata, puis les points restants vont aux plus grands restes. En cas d’égalité, l’identifiant du personnage fixe l’ordre.</p>
    {totals.slice(1).map(total => {
      const allocation = discoveryAllocation(shares,total)
      return <p key={total}>Prime de {total} points · {shares.map(share => share.name+' '+allocation.get(share.person)).join(' · ')}</p>
    })}
  </section>
}
