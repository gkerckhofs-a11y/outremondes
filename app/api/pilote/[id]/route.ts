import { type NextRequest } from 'next/server'
import { session } from '../../../../lib/auth'
import { allowed, one, pool } from '../../../../lib/db'
import { economyTest } from '../../../../lib/economy-ledger'
import { uuid } from '../../../../lib/politics'
import { readings } from '../../../../lib/pilot-observation'
import { csvResults } from '../../../../lib/pilot-results'
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params,
    db = pool(),
    a = await session(req.cookies.get('om_session')?.value)
  if (
    !a ||
    !uuid(id) ||
    !(await economyTest(db)) ||
    !(await allowed(db, a, 'régie')) ||
    !(await one(db, 'SELECT 1 FROM pilot_sessions WHERE id=$1', [id]))
  )
    return new Response(null, { status: 404, headers: { 'cache-control': 'private, no-store' } })
  return new Response(csvResults(await readings(db, id)), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': 'attachment; filename="outreciel-pilote-' + id + '.csv"',
      'cache-control': 'private, no-store',
    },
  })
}
