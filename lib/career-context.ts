import { allowed, one, rows, type Actor, type Db } from './db'
import { authority, economyTest, latestCycle } from './economy-ledger'
import { individualModule } from './individual-modules'
import { member, canConvene } from './politics'
import { oathAuthority } from './feudal-dossiers'
import { commandRight, warEnabled } from './war-command'
import { lineageRecipe } from './lineage-workshop'
import { lineageCases } from './lineage-research'
import { souffleEnabled, ownSouffleOffices } from './souffle-offices'
import { hasMandate, knightAt, type Professional } from './professional'
import { personalLetters } from './professional-secrets'
import { distributionOffice } from './individual-distribution'
import { creditLetterDesk } from './individual-credit'
import type { CareerFacts } from './career-actions'

/** Projection de navigation uniquement. Les commandes gardent leurs propres contrôles serveur. */
export async function careerFacts(db:Db,a:Actor):Promise<CareerFacts|null> {
  const m=await member(db,a.id)
  if(!m)return null
  const p=await one<Professional>(db,'SELECT * FROM pro_players WHERE account=$1',[a.id])
  const person=p||await one<{id:string;profession:string|null;skills:string[]}>(db,"SELECT id,profession,skills FROM people WHERE id=$1 AND state='actif'",[m.person])
  if(!person)return null
  const pilot=Boolean(p&&await economyTest(db))
  const [rights,council,oath,house,recruitMandate,hommage,cycle,war,lineage,souffle]=await Promise.all([
    authority(db,a,m.house),canConvene(db,a,{house:m.house,lord:m.lord}),oathAuthority(db,a,m.house,Boolean(m.lord)),
    one(db,'SELECT founder FROM houses WHERE id=$1',[m.house]),allowed(db,a,'recruter',m.house),allowed(db,a,'hommage',m.house),
    pilot?latestCycle(db):null,pilot?warEnabled(db):false,lineageRecipe(db),pilot?souffleEnabled(db):false,
  ])
  const facts:CareerFacts={profession:person.profession,skills:person.skills,pilot,cycleOpen:Boolean(cycle?.trading),
    workshop:false,workshopHistory:false,apothecary:false,exploration:false,explorationHistory:false,voyages:false,voyageHistory:false,
    health:false,healthHistory:false,lineage,lineageHistory:false,souffle,religiousOffice:false,knight:false,chapterHistory:false,
    personalPlis:false,researchLab:false,scienceHistory:false,studyHistory:false,artHistory:false,teaching:false,guildTreasurer:false,
    war,intelligence:false,lord:Boolean(m.lord),council,treasuryRead:rights.read,treasuryManage:rights.manage,
    recruit:Boolean(house?.founder===a.id||recruitMandate||hommage),oath,command:false,argentier:false}
  facts.duty=await one<{id:string;content:string}>(db,'SELECT id,content FROM house_board WHERE house=$1 AND assigned=$2 AND duty IS NOT NULL AND outcome IS NULL',[m.house,m.person])
  if(lineage&&p)facts.lineageHistory=(await lineageCases(db,p.id)).length>0
  if(!pilot||!p)return facts
  const modules=await Promise.all((['ateliers','exploration','voyages','santé','renseignement'] as const).map(x=>individualModule(db,x)))
  ;[facts.workshop,facts.exploration,facts.voyages,facts.health,facts.intelligence]=modules.map(Boolean)
  const [history,mandates,letters,knight,offices,distribution,credit]=await Promise.all([
    one(db,`SELECT
      EXISTS(SELECT 1 FROM craft_orders WHERE person=$1 UNION ALL SELECT 1 FROM craft_knowledge WHERE person=$1) AS workshop,
      EXISTS(SELECT 1 FROM craft_apothecaries WHERE person=$1) AS apothecary,
      EXISTS(SELECT 1 FROM individual_expeditions WHERE person=$1 UNION ALL SELECT 1 FROM individual_expedition_shares WHERE person=$1 AND revoked_at IS NULL) AS exploration,
      EXISTS(SELECT 1 FROM civil_journeys WHERE person=$1) AS voyages,
      EXISTS(SELECT 1 FROM health_cases WHERE person=$1 OR doctor=$1 AND $2) AS health,
      EXISTS(SELECT 1 FROM pro_research WHERE researcher=$1 OR patron=$1) AS science,
      EXISTS(SELECT 1 FROM pro_art WHERE author=$1) AS art,
      EXISTS(SELECT 1 FROM pro_lead_readers WHERE person=$1) AS study,
      EXISTS(SELECT 1 FROM pro_novices WHERE person=$1 OR mentor=$1 UNION ALL SELECT 1 FROM pro_communions WHERE knight=$1 OR patron=$1) AS chapter,
      EXISTS(SELECT 1 FROM pro_facilities f WHERE f.kind='laboratoire' AND f.state='actif' AND (f.master=$1 OR EXISTS(SELECT 1 FROM pro_lab_users u WHERE u.facility=f.id AND u.person=$1))) AS lab`,[p.id,p.profession==='MEDECIN']),
    rows(db,"SELECT role,scope FROM pro_mandates WHERE person=$1 AND active AND until_at>statement_timestamp() AND role IN ('enseigner','trésor-guilde')",[p.id]),
    personalLetters(db,p.id),one(db,'SELECT chapter FROM pro_knights WHERE person=$1',[p.id]),
    souffle?ownSouffleOffices(db,p.id):[],distributionOffice(db,a),creditLetterDesk(db,a),
  ])
  if(history){
    facts.workshopHistory=Boolean(history.workshop);facts.apothecary=Boolean(history.apothecary)
    facts.explorationHistory=Boolean(history.exploration);facts.voyageHistory=Boolean(history.voyages)
    facts.healthHistory=Boolean(history.health);facts.scienceHistory=Boolean(history.science)
    facts.artHistory=Boolean(history.art);facts.studyHistory=Boolean(history.study);facts.chapterHistory=Boolean(history.chapter)
    facts.researchLab=Boolean(history.lab)
  }
  for(const mandate of mandates)if(await hasMandate(db,p.id,mandate.role,mandate.scope)){
    if(mandate.role==='enseigner')facts.teaching=true
    if(mandate.role==='trésor-guilde')facts.guildTreasurer=true
  }
  facts.personalPlis=Boolean(letters.invitations.length||letters.missions.length)
  facts.knight=Boolean(knight&&await knightAt(db,p.id,knight.chapter))
  facts.religiousOffice=offices.some(o=>o.state==='active'&&!o.expired)
  facts.argentier=Boolean(rights.read||person.profession==='BANQUIER_COURTIER'||distribution||credit&&(credit.isArgentier||credit.letters.length>0))
  if(war&&cycle){
    // Même vérification que celle utilisée pour afficher les commandes de formation.
    const candidates=await rows(db,"SELECT g.id FROM war_groups g WHERE g.house=$1 OR EXISTS(SELECT 1 FROM war_commands c WHERE c.army=g.id AND c.cycle=$2 AND $3::uuid IN(c.officer,c.deputy))",[m.house,cycle.number,a.id])
    for(const g of candidates)if(await commandRight(db,a.id,g.id,cycle.number)){facts.command=true;break}
  }
  return facts
}
