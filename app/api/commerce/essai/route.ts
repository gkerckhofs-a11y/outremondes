import { transaction, Refus } from '../../../../lib/db'
import { authentic, validate, receive } from '../../../../lib/pass-receipts'
export async function POST(req: Request) {
  const secret = process.env.PASS_TEST_WEBHOOK_SECRET || ''
  if (process.env.CAMPAIGN_KIND !== 'test' || secret.length < 32)
    return new Response(null, { status: 404 })
  const reader = req.body?.getReader()
  if (!reader) return new Response(null, { status: 400 })
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > 4096) {
      await reader.cancel()
      return new Response(null, { status: 413 })
    }
    chunks.push(value)
  }
  const raw = Buffer.concat(chunks).toString('utf8')
  if (
    !authentic(
      raw,
      req.headers.get('x-essai-date') || '',
      req.headers.get('x-essai-signature') || '',
      secret
    )
  )
    return new Response(null, { status: 401 })
  try {
    const e = JSON.parse(raw)
    validate(e)
    const result = await transaction((db) => receive(db, e))
    return Response.json({ result }, { headers: { 'cache-control': 'no-store' } })
  } catch (err) {
    if (err instanceof SyntaxError || err instanceof Refus) return new Response(null, { status: 400 })
    throw err
  }
}
