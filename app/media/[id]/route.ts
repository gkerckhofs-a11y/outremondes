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
    EXISTS(SELECT 1 FROM people p JOIN houses h ON h.id=p.house WHERE h.listed AND p.published AND p.state='actif' AND p.sheet->>'portrait'=m.id::text) OR
    EXISTS(SELECT 1 FROM houses h WHERE h.listed AND h.state IN ('historique','reconnu','projet','correction','soumis') AND h.image=m.id))`,
    [id, a?.id || null],
  )
  return m
    ? new Response(new Uint8Array(m.bytes), {
        headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'private, no-store' },
      })
    : new Response(null, { status: 404 })
}
