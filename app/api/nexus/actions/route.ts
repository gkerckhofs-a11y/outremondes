import {NextRequest,NextResponse} from 'next/server'
import {session} from '../../../../lib/auth'
import {checkCampaign,pool} from '../../../../lib/db'
import {pendingActions} from '../../../../lib/nexus-actions'
import {emptyActions,summarizeActions} from '../../../../lib/nexus-action-summary'
export const dynamic='force-dynamic'
const headers={'Cache-Control':'private, no-store, max-age=0','Vary':'Cookie'}
export async function GET(req:NextRequest){
 await checkCampaign()
 const a=await session(req.cookies.get('om_session')?.value)
 if(!a)return NextResponse.json(emptyActions,{status:401,headers})
 // Same data and permissions as the server-rendered view, with counts only.
 return NextResponse.json(summarizeActions(await pendingActions(pool(),a)),{headers})
}
