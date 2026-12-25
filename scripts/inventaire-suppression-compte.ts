/**
 * Inventaire de recette uniquement. Ne lit ni n'affiche de contenu privé :
 * uniquement des nombres d'enregistrements liés à un compte fictif.
 * Ne supprime rien. Les relations indirectes et le texte libre restent à auditer.
 */
import {startCluster,closeTestPool} from '../tests/cluster'
import {landFixture} from '../tests/campagne-terrestre'
import {pool,one,rows} from '../lib/db'
import {migrate} from '../lib/setup'

const pg=await startCluster()
Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:pg.url})
const db=pool(),quote=(s:string)=>'"'+s.replaceAll('"','""')+'"'
try{
  await migrate()
  const f=await landFixture()
  const c=await db.connect()
  try{
    await c.query('BEGIN READ ONLY')
    if(!await one(c,"SELECT 1 FROM campaign WHERE kind='test'"))throw Error('Recette uniquement.')
    const person=await one(c,'SELECT id FROM people WHERE account=$1',[f.lord.id])
    const links=await rows(c,`SELECT DISTINCT n.nspname schema,t.relname table_name,k.attname column_name,
      r.relname target,pk.attname target_key
      FROM pg_constraint fk JOIN pg_class t ON t.oid=fk.conrelid JOIN pg_namespace n ON n.oid=t.relnamespace
      JOIN pg_class r ON r.oid=fk.confrelid
      JOIN pg_attribute k ON k.attrelid=t.oid AND k.attnum=fk.conkey[1]
      JOIN pg_attribute pk ON pk.attrelid=r.oid AND pk.attnum=fk.confkey[1]
      WHERE fk.contype='f' AND fk.confrelid IN ('accounts'::regclass,'people'::regclass)
      AND cardinality(fk.conkey)=1 AND cardinality(fk.confkey)=1
      ORDER BY schema,table_name,column_name`)
    const inventory=[]
    for(const l of links){
      if(l.target_key!=='id')throw Error('Clé non prise en charge : '+l.target_key)
      const id=l.target==='accounts'?f.lord.id:person?.id
      const result=await one(c,'SELECT count(*)::int total FROM '+quote(l.schema)+'.'+quote(l.table_name)+' WHERE '+quote(l.column_name)+'=$1',[id??null])
      inventory.push({table:l.table_name,column:l.column_name,target:l.target,linked:result?.total??0})
    }
    const withoutFk=await one(c,'SELECT count(*)::int total FROM public_support WHERE lower(email)=(SELECT lower(email) FROM accounts WHERE id=$1)',[f.lord.id])
    console.log(JSON.stringify({coverage:'FK directes simples ; non exhaustif',foreignKeys:inventory,publicSupportByEmail:withoutFk?.total??0},null,2))
    if(!inventory.some(x=>x.table==='people'&&x.linked===1)||!inventory.some(x=>x.table==='seats'&&x.linked===1))throw Error('Inventaire de contrôle incomplet.')
    await c.query('ROLLBACK')
  }finally{c.release()}
}finally{await closeTestPool(db);await pg.stop()}
