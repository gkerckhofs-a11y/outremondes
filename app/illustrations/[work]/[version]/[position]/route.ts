import { NextRequest } from 'next/server'
import { session } from '../../../../../lib/auth'
import { editorial } from '../../../../../lib/community'
import { checkCampaign, pool } from '../../../../../lib/db'
import { editionImageBytes } from '../../../../../lib/edition-images'
export async function GET(req: NextRequest, { params }: { params: Promise<{ work: string; version: string; position: string }> }) {
  const { work, version, position } = await params
  const miss = () => new Response(null,{status:404,headers:{'Cache-Control':'private, no-store'}})
  if (!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(work) ||
    ![version,position].every(n => /^[1-9]\d{0,8}$/.test(n))) return miss()
  await checkCampaign()
  const actor = await session(req.cookies.get('om_session')?.value)
  if(!actor)return miss()
  const data = await editionImageBytes(pool(),work,Number(version),Number(position),actor.id,editorial,!actor.needsSecondFactor)
  return data ? new Response(new Uint8Array(data.bytes),{headers:{
    'Content-Type':'image/webp','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
  }}) : miss()
}
