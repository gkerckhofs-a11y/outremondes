import { createHash } from 'node:crypto'
import { forecast, staffEconomy } from './economy-cycle'
import { configureIndividualModule, defaultActivityCosts, personalModules } from './individual-modules'
import { catalogue } from './catalogue'
import { one, transaction, type Db, type Actor, requireThat } from './db'
import { isReviewTarget, reviewSimulation } from './review-target'
import { passwordHash, TERMS } from './auth'

// Identités distinctes : le mot de passe est celui, déjà privé, de la revue.
// Aucune Régie, aucun OTP désactivé sur un compte privilégié, aucun droit global.
const house='essai-ambre'
const localRoles: Record<string,readonly string[]> = {
  INTENDANT:['intendance'],
  DIPLOMATE:['conseiller','hommage'],
  HERAUT:['héraut'],
  COURTISAN:['recruter'],
}
const guilds:Record<string,string> = {
  NEGOCIANT:'commerce', CHERCHEUR_ARCHIVISTE:'sciences',
  MENESTREL_ARTISTE:'arts', NAVIGATEUR_PASSEUR:'passeurs', EXPLORATEUR:'explorateurs',
}
function fixtureId(label:string) {
  const h=createHash('sha256').update('outreciel-revue-personas-v1:'+label).digest('hex')
  return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20,32)
}
type Persona={key:string;name:string;profession:string;skills:string[];house:string|null;roles:readonly string[];guild:string;account:string;person:string;email:string}
export const reviewPersonas:Persona[] = [
  ...catalogue.jobs.map(job=>({key:job.id, name:job.name, profession:job.id, skills:job.initial,
    house, roles:localRoles[job.id] ?? [], guild:guilds[job.id] ?? ''})),
  {key:'MEMBRE', name:'Membre sans mandat', profession:'',skills:[],house,roles:[],guild:''},
  {key:'SANS_MAISON', name:'Sans Maison',profession:'CHRONIQUEUR',skills:['CHRONIQUE','ARCHIVES','RENSEIGNEMENTS'],house:null,roles:[],guild:''},
].map(p=>({...p, account:fixtureId('account:'+p.key),person:fixtureId('person:'+p.key),
  email:'revue-'+p.key.toLowerCase().replaceAll('_','-')+'@example.test'}))

export async function reviewRecipient(db:Db,a:Actor) {
  if(!reviewSimulation() || a.elevated || !await one(db,"SELECT 1 FROM campaign WHERE kind='test'"))return
  const account=await one<{id:string;email:string;kind:string}>(db,
    'SELECT id,email,kind FROM accounts WHERE id=$1 AND verified AND NOT suspended',[a.id])
  if(!account || account.kind!=='test')return
  if(reviewPersonas.some(p=>p.account===account.id && p.email===account.email))return account.email
  // Ne jamais renvoyer le contenu du secret, ni les identifiants du compte principal.
  try {
    const config=JSON.parse(process.env.OUTRECIEL_REVUE_CREDENTIALS || '{}') as {email?:unknown}
    if(typeof config.email==='string' && account.email===config.email.toLowerCase())return account.email
  } catch { /* configuration invalide : refus */ }
}

export async function seedReviewPersonas(c:{email:string;password:string}, registrar:string) {
  requireThat(reviewSimulation() && (isReviewTarget() || isReviewTarget(process.env,true)),
    'revue','Initialisation hors de la revue interdite.')
  await transaction(async db=>{
    requireThat(await one(db,"SELECT 1 FROM campaign WHERE kind='test'") &&
      await one(db,"SELECT 1 FROM accounts WHERE id=$1 AND email=$2 AND kind='test' AND verified AND NOT suspended",[registrar,c.email]),
      'revue','Compte de revue non reconnu.')
    const firstSeed=!await one(db,'SELECT 1 FROM accounts WHERE id=$1',[reviewPersonas[0].account])
    if(firstSeed && await one(db,`SELECT 1 FROM titles t JOIN people p ON p.id=t.person
      WHERE p.account=$1 AND t.house=$2 AND t.ended_at IS NULL`,[registrar,house]))
      await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'administration-maison',$2) ON CONFLICT DO NOTHING",[registrar,house])
    for(const p of reviewPersonas){
      const existing=await one(db,'SELECT id,email,kind FROM accounts WHERE id=$1 OR email=$2',[p.account,p.email])
      if(existing){
        // Ne pas écraser un compte, modifier sa fiche ou rétablir un compte suspendu.
        requireThat(existing.id===p.account && existing.email===p.email && existing.kind==='test',
          'revue','Collision avec une identité de démonstration.')
        continue
      }
      await db.query("INSERT INTO accounts(id,email,alias,hash,terms,verified,kind,resume) VALUES($1,$2,$3,$4,$5,true,'test','/jeu')",
        [p.account,p.email,'Revue · '+p.name,await passwordHash(c.password),TERMS])
      if(p.house) await db.query("INSERT INTO seats(account,house,state) VALUES($1,$2,'actif')",[p.account,p.house])
      await db.query("INSERT INTO people(id,account,house,state,skills,sheet,profession,active_at,published) VALUES($1,$2,$3,'actif',$4,$5,$6,now(),true)",
        [p.person,p.account,p.house,p.skills,{nom:'Revue · '+p.name,...(p.profession?{'métier':p.profession}:{})},p.profession||null])
      await db.query("INSERT INTO grants(kind,beneficiary,goods,source) VALUES('personnage',$1,$2,'Dotation de campagne isolée') ON CONFLICT DO NOTHING",[p.person,{crédits:3,prestige:3}])
      for(const role of p.roles)
        await db.query('INSERT INTO mandates(account,role,scope) VALUES($1,$2,$3)',[p.account,role,p.house])
      if(p.guild) {
        await db.query("INSERT INTO pro_affiliations(person,guild,state,principal) VALUES($1,$2,'active',true)",[p.person,p.guild])
        await db.query(`INSERT INTO institution_admins(institution,person,revision) VALUES($1,$2,1)
          ON CONFLICT(institution) DO NOTHING`,[p.guild,p.person])
      }
    }
    // Cycle fictif initial : réutiliser la recette économique, avec le greffe
    // de landFixture dont le compte reste suspendu et sans connexion possible.
    if(!await one(db,'SELECT 1 FROM eco_cycles LIMIT 1')){
      const staff=await one<{id:string}>(db,`SELECT a.id FROM accounts a JOIN mandates m ON m.account=a.id
        WHERE a.kind='test' AND a.suspended AND m.role='régie' AND m.scope='' AND a.alias='Greffe de l’essai'`)
      requireThat(staff,'revue','Greffe de simulation manquant.')
      const greffe={id:staff.id,elevated:true}
      // Les modules sont ouverts par leur mécanisme de campagne ordinaire,
      // avant le cycle de démonstration ; aucune permission ajoutée aux joueurs.
      for(const module of Object.keys(personalModules)) {
        const parameters:Record<string,string>=module==='pa' ? {dotation:'10',...Object.fromEntries(Object.entries(defaultActivityCosts).map(([k,v])=>['cout_'+k,String(v)]))} : {}
        await configureIndividualModule(db,greffe,{module,actif:'oui',...parameters})
      }
      const report=await forecast(db,1,'ouvrir')
      await staffEconomy(db,greffe,{operation:'ouvrir',cycle:'1',empreinte:report.hash})
      // Date d'essai longue pour qu'une revue différée ne ferme pas la campagne.
      await db.query("UPDATE eco_cycles SET ends=starts+interval '365 days' WHERE number=1")
    }
    // La politique nominale permet de tester exactement le parcours de consentement
    // et de génération. Le transport est exclusivement local, l'usage réel vaut zéro.
    if(!await one(db,'SELECT 1 FROM oracle_budget_policies LIMIT 1'))
      await db.query("INSERT INTO oracle_budget_policies(version,mode,budget_cents,margin,daily_limit,monthly_limit,concurrency,reason) VALUES(1,'active',1000,20,5,20,3,'Simulation de revue sans appel fournisseur')")
  })
}
