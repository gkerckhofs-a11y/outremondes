import { open } from 'node:fs/promises'
import { NextRequest } from 'next/server'
import { pool, allowed } from '../../../../lib/db'
import { session } from '../../../../lib/auth'
import { publicWorlds, approvedSystems } from '../../../../lib/atlas'
import index from '../../../../data/atlas/index.json'
export const dynamic = 'force-dynamic'
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ type: string; id: string }> },
) {
  const { type, id } = await params,
    key = type + '/' + id
  const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
  const entry = (index as unknown as Record<string, [string, number, number]>)[key]
  if (!Array.isArray(entry)) return new Response(null, { status: 404, headers })
  const db = pool()
  let visible =
    type === 's' ? (await approvedSystems(db)).includes(id) : (await publicWorlds(db, id))[0]?.art
  if (!visible) {
    const actor = await session(req.cookies.get('om_session')?.value)
    visible = !!actor && (await allowed(db, actor, 'régie'))
  }
  if (!visible) return new Response(null, { status: 404, headers })
  const file = await open('data/atlas/' + entry[0] + '.pack', 'r')
  try {
    const bytes = Buffer.alloc(entry[2])
    await file.read(bytes, 0, bytes.length, entry[1])
    return new Response(new Uint8Array(bytes), {
      headers: { ...headers, 'Content-Type': 'image/webp' },
    })
  } finally {
    await file.close()
  }
}
