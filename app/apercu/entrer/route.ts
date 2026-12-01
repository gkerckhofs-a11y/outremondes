import { NextRequest, NextResponse } from 'next/server'
import { apercu, profils, visiter } from '../../../lib/apercu'
import { origin } from '../../../lib/auth'
import { Refus } from '../../../lib/db'
export async function POST(req: NextRequest) {
  if (!apercu()) return new Response(null, { status: 404 })
  if (req.headers.get('origin') !== origin())
    return new Response(null, { status: 403 })
  const profil = (await req.formData()).get('profil')
  if (profil !== 'terminal' && profil !== 'fondation')
    return new Response(null, { status: 400 })
  const cookie = 'om_apercu_' + profil
  try {
    const raw = await visiter(profil, req.cookies.get(cookie)?.value)
    const res = NextResponse.redirect(new URL(profils[profil], origin()), 303)
    const flags = {
      httpOnly: true,
      secure: origin().startsWith('https:'),
      sameSite: 'lax' as const,
      path: '/',
      maxAge: 8 * 3600,
    }
    res.cookies.set('om_session', raw, flags)
    res.cookies.set(cookie, raw, flags)
    res.headers.set('Cache-Control', 'private, no-store')
    return res
  } catch (e) {
    if (e instanceof Refus && e.code === 'fréquence')
      return new Response(e.message, { status: 429 })
    throw e
  }
}
