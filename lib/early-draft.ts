import {one,requireThat,type Db} from './db'
import {requireNoCanonicalReservation} from './casting-reservations'

export const freePlayer = `a.kind='player' AND a.verified AND NOT a.suspended
  AND NOT EXISTS(SELECT FROM seats WHERE account=a.id)
  AND NOT EXISTS(SELECT FROM people WHERE account=a.id)
  AND NOT EXISTS(SELECT FROM casting_requests WHERE applicant=a.id AND state='attribué')
  AND NOT EXISTS(SELECT FROM invitations WHERE email=a.email AND canonical_role IS NOT NULL AND used_by IS NULL AND NOT revoked AND expires>now())`

export async function earlyDraft(db:Db,account:string,write=false){
  if(write) await requireNoCanonicalReservation(db,account)
  const row=await one(db,`SELECT a.id,coalesce(d.sheet,'{}') sheet,coalesce(d.revision,1) revision,
    d.seeking,public_rp_identity(coalesce(d.sheet,'{}')) public_identity,'brouillon' state,true early,
    null::text house,false published,null::text review
    FROM accounts a LEFT JOIN player_drafts d ON d.account=a.id WHERE a.id=$1 AND ${freePlayer}`,[account])
  if(write)requireThat(row,'fiche','Votre parcours a changé. Revenez à votre accueil.')
  return row
}
