export type DiscoveryShare = { person: string; points: number }

// Divide indivisible points proportionally, then allocate the remaining units
// by descending remainder and stable character identifier.
export function discoveryAllocation(shares: DiscoveryShare[], total: number) {
  const basis = shares.reduce((sum, share) => sum + share.points, 0)
  if (!basis) return new Map<string, number>()
  const parts = shares.map(share => ({
    person: share.person,
    whole: Math.floor(share.points * total / basis),
    remainder: (share.points * total) % basis,
  })).sort((a,b) => b.remainder - a.remainder || (a.person < b.person ? -1 : a.person > b.person ? 1 : 0))
  const remaining = total - parts.reduce((sum, part) => sum + part.whole, 0)
  return new Map(parts.map((part, index) => [part.person, part.whole + Number(index < remaining)]))
}
