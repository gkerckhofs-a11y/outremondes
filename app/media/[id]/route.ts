import { NextRequest } from 'next/server'
import { session } from '../../../lib/auth'
import { checkCampaign, one, pool } from '../../../lib/db'
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^[a-f0-9-]{36}$/.test(id)) return new Response(null, { status: 404 })
  await checkCampaign()
  const a = await session(req.cookies.get('om_session')?.value)
  const m = await one(
    pool(),
    `SELECT bytes FROM media m WHERE id::text=$1 AND (owner=$2 OR
    EXISTS(SELECT FROM war_illustrations i JOIN war_groups g ON g.id=i.formation AND g.house=i.house
      JOIN houses h ON h.id=i.house LEFT JOIN welcome_worlds w ON w.fief=g.place
      WHERE i.image=m.id AND (g.place IS NOT NULL OR g.orbit IS NOT NULL) AND
      ((i.state IN ('publiée','proposée') AND EXISTS(SELECT FROM pro_players p WHERE p.account=$2 AND p.house=i.house))
        OR ($2 IS NOT NULL AND i.state='publiée' AND h.listed AND h.state IN ('historique','reconnu') AND w.opening IS DISTINCT FROM 'réserve'))) OR
    EXISTS(SELECT FROM houses h JOIN seats s ON s.house=h.id WHERE s.account=$2 AND h.image=m.id) OR
    EXISTS(SELECT 1 FROM world_editions e LEFT JOIN welcome_worlds w ON w.fief=e.fief WHERE e.image=m.id AND e.status='publié' AND (w.fief IS NULL OR (w.published AND EXISTS(SELECT FROM atlas_reviews v WHERE v.asset='p/'||w.fief AND v.approved)))) OR
    ($3 AND EXISTS(SELECT FROM mandates WHERE account=$2 AND role='régie' AND scope='') AND
      (EXISTS(SELECT FROM founding_designs WHERE pending_image=m.id) OR EXISTS(SELECT FROM houses WHERE image=m.id AND state='soumis') OR EXISTS(SELECT FROM world_editions WHERE image=m.id AND status='soumis'))) OR
    ($2 IS NOT NULL AND EXISTS(SELECT 1 FROM people p JOIN houses h ON h.id=p.house WHERE h.listed AND p.published AND p.state='actif' AND p.sheet->>'portrait'=m.id::text)) OR
    EXISTS(SELECT 1 FROM houses h WHERE h.listed AND h.state IN ('historique','reconnu','projet','correction','soumis') AND h.image=m.id))`,
    [id, a?.id || null, a?.elevated || false],
  )
  return m
    ? new Response(new Uint8Array(m.bytes), {
        headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'private, no-store' },
      })
    : new Response(null, { status: 404 })
}
