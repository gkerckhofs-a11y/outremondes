import { ReviewPlay } from '../../ui/review-play'
import { reviewRecipient } from '../../lib/review-personas'
import { RegieHome, RegieNav } from '../../ui/regie-nav'
import { Cabinet, Reveal } from '../../ui/destinees'
import { FrontierOffice } from '../../ui/frontier-office'
import {ErasureDesk} from '../../ui/account-erasure'
import { RegisteredAccounts } from '../../ui/registered-accounts'
import { characterContext, characterHref, characterReturn } from '../../lib/character-routes'
import { PersonalToolContext } from '../../ui/character-dossier'
import { OracleBudgetOffice } from '../../ui/oracle-budget'
import { OracleRevelations } from '../../ui/oracle-revelations'
import { OracleRecipe } from '../../ui/oracle-recipe'
import { LineageResearchOffice } from '../../ui/lineage-research'
import { LineageWorkshop } from '../../ui/lineage-workshop'
import { publicPortalPath } from '../../lib/portal-access'
import { Discover, Contact, IntentLetter } from '../../ui/portal'
import { FirstSteps } from '../../ui/first-steps'
import { Casting, CastingOffice, Crown } from '../../ui/casting'
import { CanonicalInvitationPage } from '../../ui/casting-reservations'
import { pendingCanonicalInvitation } from '../../lib/casting-reservations'
import { HousePalace } from '../../ui/house-palace'
import { Today, CourtHub } from '../../ui/player-home'
import { activePlayer,member } from '../../lib/politics'
import { Auctions } from '../../ui/auctions'
import { PremiumOffice } from '../../ui/premium-office'
import { ImperialNews, ChantShelf, EditorialOffice } from '../../ui/imperial-news'
import { Rumors } from '../../ui/rumors'
import { FormationStudio } from '../../ui/formation-studio'
import { PilotGuide } from '../../ui/pilot-guide'
import { Assistance } from '../../ui/assistance'
import { WarChronicle } from '../../ui/war-chronicle'
import { atlasView } from '../../lib/atlas-routes'
import { WarAtlas, CampaignExercisePage, FormationExercisePage } from '../../ui/war-atlas'
import { FeudalCouncil } from '../../ui/feudal-council'
import {PilotDesk} from '../../ui/pilot'
import {OfferPage,PassDesk,PurchaseDesk} from '../../ui/commerce'
import {CommercialOffice} from '../../ui/commerce-office'
import {allowed,one,pool,rows} from '../../lib/db'
import {economyTest} from '../../lib/economy-ledger'
import { ProfessionalDesk, ProfessionalOffice } from '../../ui/professional'
import { Corsairs } from '../../ui/corsairs'
import { Workshop, Health } from '../../ui/workshops'
import { OrbitalDesk } from '../../ui/orbital'
import { WarRoom, WarOffice } from '../../ui/war'
import { EconomicOffice, Freight, Market, Stewardship } from '../../ui/economy'
import { IndividualSettings } from '../../ui/individual-settings'
import { CreditVerification } from '../../ui/credit-verification'
import { PossessionOffice, PossessionsPage } from '../../ui/possessions'
import { CivilTravel } from '../../ui/civil-travel'
import {PlanetLife} from '../../ui/planet-life'
import { ExplorationOffice, ExplorationPage } from '../../ui/exploration'
import { SocietySalon } from '../../ui/societies'
import { Politics, PoliticalOffice, PublicInstitutions } from '../../ui/politics'
import { Registry } from '../../ui/registry'
import { ImperialGovernment } from '../../ui/imperial-government'
import { shareMetadata } from '../../lib/metadata'
import { cookies } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { identitySession, session } from '../../lib/auth'
import { legalDesk, legalRecipe } from '../../lib/legal-access'
import { LegalAccount, LegalDocument } from '../../ui/legal'
import { safePath } from '../../lib/db'
import { Home, Houses, Lineage, Atlas, Profile, Library, Info } from '../../ui/public'
import { Dashboard, Foundation, Character, Invitation } from '../../ui/onboarding'
import { Wiki } from '../../ui/wiki'
import { Terminal, Help, Contributions, Recruiting } from '../../ui/workspace'
import { AuthPage } from '../../ui/auth'
import { Canon } from '../../ui/canon'
import { NobilityDesk } from '../../ui/nobility'
import { Staff } from '../../ui/staff'
import { SixSealsOffice } from '../../ui/six-seals'
import { ImperialRegie } from '../../ui/imperial-regie'
import { DeathOffice } from '../../ui/aura-death'
import {SecretsPage,SecretsOffice} from '../../ui/secrets'
import { NexusOffice } from '../../ui/mon-nexus'
import { Comptoirs,ComptoirOffice } from '../../ui/comptoirs'
import { BusinessPage } from '../../ui/comptoirs-business'
import { EstateOffice } from '../../ui/comptoirs-patrimoine'
import { InventionOffice } from '../../ui/comptoirs-creations'
import { DisputeOffice } from '../../ui/comptoirs-arbitrages'
import {businessEnabled} from '../../lib/comptoirs-business-rules'
import { RpAgendaPage, RpProposalPage, RpRegiePage } from '../../ui/rp-events'
import { Form, Btn, Page, Panel, type Search } from '../../ui/shared'
type Props = {
  params: Promise<{ path?: string[] }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}
import {Encounters} from '../../ui/encounters'
import {EncounterOffice} from '../../ui/encounter-missions'
export async function generateMetadata({ params }: Props) {
  const path=(await params).path || []
  if(!publicPortalPath(path) || (legalRecipe() && ['conditions','confidentialite'].includes(path[0])))return {robots:{index:false,follow:false}}
  return shareMetadata(path)
}
export default async function Screen({ params, searchParams }: Props) {
  const path = (await params).path || [],
    [route = '', id, third] = path,
    raw = await searchParams
  const q: Search = Object.fromEntries(
    Object.entries(raw).filter((v): v is [string, string] => typeof v[1] === 'string'),
  )
  if(route==='bibliotheque' && id==='complaintes' && Array.isArray(raw.categorie)) q.categorie=raw.categorie.slice(0,12).join('|')
  const jar = await cookies(),
    a = await session(jar.get('om_session')?.value)
  const restricted = legalRecipe() && !a ? await identitySession(jar.get('om_session')?.value) : null
  if (route==='compte' && id==='conditions' && !third && legalRecipe()) {
    const account=a || restricted
    if (!account) redirect('/connexion?suite='+encodeURIComponent(legalDesk))
    return <LegalAccount actor={account} next={q.suite || '/accueil'} fingerprint={q.edition}/>
  }
  const privatePage = () => {
    if (!a) {
      const suite = new URLSearchParams()
      for (const [k,v] of Object.entries(q)) {
        if (['vue','salon','type','palais','chambre','dossier','onglet','etape','page','origine','q','rencontre','code','feuille','objet','offre','destinataire','expedition','formation','cycle','destination','systeme','monde','orbite','personne','ouvrage','edition','support','fiche','rayon','verset','collection','experience','role'].includes(k))
          suite.set(k,v.slice(0,220))
      }
      redirect((restricted ? legalDesk : '/connexion')+'?suite=' +
        encodeURIComponent(safePath('/'+path.join('/')+(suite.size?'?'+suite:''))))
    }
    return a
  }
  if(!a && !publicPortalPath(path))privatePage()
  if (a && (['accueil','personnage','fondation'].includes(route) || route==='jeu' && !id) &&
      await pendingCanonicalInvitation(pool(),a.id) && !await one(pool(),'SELECT 1 FROM people WHERE account=$1',[a.id]))
    return <CanonicalInvitationPage a={a}/>
  async function content() {
    switch (route) {
      case '':
        return <Home a={a} />
      case 'actualite': if (id) notFound(); return <ImperialNews/>
      case 'carte':
        if (id==='manoeuvres' && !third) return <FormationExercisePage q={q}/>
        if (id) notFound()
        return <WarAtlas a={a} official archive={q.cycle} systemId={q.systeme} worldId={q.monde} orbit={q.orbite}/>
      case 'casting': if(id)notFound(); return <Casting a={null} q={q}/>
      case 'institutions':
        if (id === 'gouvernement' && !third) {
          const who = privatePage()
          if (!await member(pool(), who.id)) redirect('/accueil')
          return <ImperialGovernment a={who} />
        }
        if(id==='couronne' && !third)return <Crown a={a}/>
        if (id) return <SocietySalon id={id} a={a} />
        return <PublicInstitutions a={a} />
      case 'lettre-intention':
        if(id)notFound()
        return <IntentLetter/>
      case 'premiers-pas':
        if (id) notFound()
        return <FirstSteps signedIn={!!a}/>
      case 'decouvrir':
        if (id === 'campagne-de-ronce' && !third) return <CampaignExercisePage/>
        if(id)notFound()
        return <Discover signedIn={!!a}/>
      case 'maisons':
        if (id && third === 'lignage') return <Lineage id={id} q={q} mine={Boolean(a && (await member(pool(),a.id))?.house===id)}/>
        return <Houses id={id} a={a} q={q} />
      case 'personnages':
        if (!id) notFound()
        return <Profile id={id} a={a} />
      case 'atlas':
        return (
          <Atlas
            id={id}
            actor={a}
            systemId={id === 'systemes' ? third : undefined}
            departure={q.depart}
            arrival={q.arrivee}
            account={a?.id}
            view={atlasView(key => q[key])}
          />
        )
      case 'regles':
      case 'bibliotheque':
        if (route==='bibliotheque' && id==='revelations' && path.length<=3) return <OracleRevelations a={privatePage()} q={q} reference={third}/>
        if (route === 'bibliotheque' && id === 'complaintes' && !third) return <ChantShelf q={q}/>
        if (route === 'bibliotheque' && id === 'wiki') return <Wiki slug={third} a={a} query={q.q} />
        if (route === 'bibliotheque' && id === 'lignages' && third)
          return <Lineage id={third} q={q} mine={Boolean(a && (await member(pool(),a.id))?.house===third)}/>
        if (route === 'bibliotheque' && id === 'contribuer')
          return <Contributions a={privatePage()} q={q} />
        return <Library path={path} q={q} a={a} />
      case 'accueil':
        return <Dashboard a={privatePage()} />
      case 'recrutement':
        return <Recruiting a={privatePage()} />
      case 'fondation':
        return (
          <Foundation
            q={q}
            requested={third === 'hommage' ? '6' : q.etape}
            id={id === 'nouveau' ? undefined : id}
            a={privatePage()}
          />
        )
      case 'personnage':
        if (id) notFound()
        return <Character a={privatePage()} q={q} />
      case 'jeu':
        if(id==='cabinet')return <Cabinet a={privatePage()} q={q}/>
        if(id==='indice'){privatePage();return <Reveal code={q.code}/>}
        if (id==='oracle' && !third) return <OracleRecipe a={privatePage()} q={q}/>
        if (id==='ma-maison') return <HousePalace a={privatePage()} q={third==='lignage'?{...q,onglet:'lignage'}:q}/>
        if (!id) return <Today a={privatePage()} q={q}/>
        if(id==='casting' && !third)return <Casting a={privatePage()} q={q}/>
        if (id === 'correspondances') return <Politics a={privatePage()} q={{...q,vue:'lettre',dossier:''}}/>
        if (id === 'metier') { privatePage(); redirect(characterHref('carriere')) }
        if (id === 'vie-imperiale' || id === 'recherche') {
          const who = privatePage()
          if (!await member(pool(),who.id)) redirect('/accueil')
          return id === 'recherche' ? <Library path={['bibliotheque']} q={q} a={who} global/> : <CourtHub/>
        }
        if (id === 'patrimoine') return <Terminal a={privatePage()} section="patrimoine"/>

        if(id==='pass')return <PassDesk a={privatePage()}/>
        if(id==='rencontres')return <Encounters a={privatePage()} q={q}/>
        if (id === 'professions') return <ProfessionalDesk a={privatePage()} q={q} />
        if (id === 'corsaires') return <Corsairs a={privatePage()}/>
        if (id === 'illustrations-militaires' && !third) return <FormationStudio a={privatePage()} selected={q.formation}/>
        if (id === 'ateliers') return <Workshop a={privatePage()}/>
        if (id === 'sante') return <Health a={privatePage()}/>
        if (id === 'guide-pilote-v3') { privatePage(); return <PilotGuide/> }
        if (id === 'alliances-militaires') return <Assistance a={privatePage()} />
        if (id === 'rumeurs') return <Rumors a={privatePage()}/>
        if (id === 'encheres') return <Auctions a={privatePage()}/>
        if (id === 'flottilles') return <OrbitalDesk a={privatePage()} />
        if (id === 'table-de-guerre') {
          if (!a) {
            const view = new URLSearchParams()
            for (const key of ['systeme','monde','cycle','orbite']) if (q[key]) view.set(key,q[key])
            redirect('/carte'+(view.size?'?'+view:''))
          }
          return <WarAtlas a={a} presentation={q.vue==='projection'} archive={q.cycle} systemId={q.systeme} worldId={q.monde} orbit={q.orbite}/>
        }
        if (id === 'fiscalite') return <FeudalCouncil a={privatePage()} />
        if (id === 'chroniques-militaires') return <WarChronicle a={privatePage()} />
        if (id === 'armees') return <WarRoom a={privatePage()} />
        if (id === 'intendance') return <Stewardship a={privatePage()} q={q} />
        if (id === 'possessions') return <PossessionsPage a={privatePage()} q={q} />
        if (id === 'ma-planete' && !third) return <PlanetLife a={privatePage()} q={q}/>
        if (id === 'voyages') return <CivilTravel a={privatePage()} q={q} />
        if (id === 'exploration') return <ExplorationPage a={privatePage()} q={q} />
        if (id === 'lettre-credit' && third && path.length === 3)
          return <CreditVerification a={privatePage()} token={third} />
        if(id==='secrets'&&!third)return <SecretsPage a={privatePage()} q={q}/>
        if (id === 'comptoirs-imperium' && !third) return <Comptoirs a={privatePage()} q={q}/>
        if (id === 'comptoirs-affaires' && !third) return <BusinessPage a={privatePage()} q={q}/>
        if (id === 'comptoirs') return <Market a={privatePage()} />
        if (id === 'convois') return <Freight a={privatePage()} />
        if (id === 'politique') return <Politics a={privatePage()} q={q.vue==='lettre' && !q.onglet ? {...q,onglet:'historique'} : q} />
        if (id === 'lignages') return <LineageWorkshop a={privatePage()} q={q} />
        if (id === 'registre') return <Registry a={privatePage()} />
        if (id === 'personnage') return <Character a={privatePage()} q={q} />
        if (id && !['ma-maison', 'notifications'].includes(id)) notFound()
        return <Terminal a={privatePage()} section={id} q={q} />
      case 'regie':
        if(!id&&!q.vue)return <RegieHome a={privatePage()}/>
        if(id==='destinees')return <Cabinet a={privatePage()} q={q}/>
        if(id==='six-sceaux'&&path.length===2)return <SixSealsOffice a={privatePage()} q={q}/>
        if(id==='empereur'&&!third)return <ImperialRegie a={privatePage()} q={q}/>
        if(id==='effacement'&&!third)return <ErasureDesk a={privatePage()} q={q}/>
        if (id === 'inscrits') {
          if (third) notFound()
          return <RegisteredAccounts a={privatePage()} q={q}/>
        }
        if (id === 'confins' && !third) return <FrontierOffice a={privatePage()} />
        if (id==='oracle' && !third) return <OracleBudgetOffice a={privatePage()}/>
        if(id==='nexus' && !third)return <DeathOffice a={privatePage()} q={q}/>
        if(id==='nexus-v1' && !third)return <NexusOffice a={privatePage()}/>
        if(id==='secrets'&&!third)return <SecretsOffice a={privatePage()} q={q}/>
        if(id==='comptoirs-imperium' && !third)return <ComptoirOffice a={privatePage()} q={q}/>
        if(id==='comptoirs-affaires' && !third)return <EstateOffice a={privatePage()}/>
        if(id==='comptoirs-creations' && !third)return <InventionOffice a={privatePage()}/>
        if(id==='comptoirs-litiges' && !third)return <DisputeOffice a={privatePage()}/>
        if(id==='casting' && !third)return <CastingOffice a={privatePage()} q={q}/>
        if(id==='actualite') return <EditorialOffice a={privatePage()}/>
        if(id==='abonnements') return <PremiumOffice a={privatePage()} q={q}/>
        if (id === 'rumeurs') return <Rumors a={privatePage()} staff/>
        if(id==='pilote')return <PilotDesk a={privatePage()} q={q}/>
        if(id==='commerce')return <CommercialOffice a={privatePage()}/>
        if(id==='rencontres')return <EncounterOffice a={privatePage()} q={q}/>
        if (id === 'lignages') return <LineageResearchOffice a={privatePage()} />
        if (id === 'professions') return <ProfessionalOffice a={privatePage()} />
        if (id === 'fiscalite') return <FeudalCouncil a={privatePage()} staff />
        if (id === 'corsaires') return <Corsairs a={privatePage()} staff/>
        if (id === 'ateliers') return <Workshop a={privatePage()} staff/>
        if (id === 'table-de-guerre') return <WarAtlas a={privatePage()} staff archive={q.cycle} systemId={q.systeme} worldId={q.monde} orbit={q.orbite}/>
        if (id === 'guerres') return <WarOffice a={privatePage()} />
        if (id === 'economie') return <EconomicOffice a={privatePage()} q={q} />
        if (id === 'economie-individuelle') return <IndividualSettings a={privatePage()} />
        if (id === 'possessions') return <PossessionOffice a={privatePage()} />
        if (id === 'exploration') return <ExplorationOffice a={privatePage()} q={q} />
        if (id === 'revelations' && !third) return <OracleRevelations a={privatePage()} q={q} staff/>
        if (id === 'politique') return <PoliticalOffice a={privatePage()} />
        if (id === 'noblesse') return <NobilityDesk a={privatePage()} />
        if (id === 'editions') return <Canon a={privatePage()} slug={third} />
        if(id)notFound()
        return <Staff a={privatePage()} q={q} />
      case 'aide':
        return <Help a={a} nexus={q.source==='nexus'} suivi={q.suivi} dataRequest={q.vue==='donnees'} reportRequest={q.vue==='signalement'} reportRef={q.ref} />
      case 'contact':
        if(id)notFound()
        return q.vue==='proposer' ? <RpProposalPage a={privatePage()} q={q}/> : <Contact signedIn={Boolean(a)}/>
      case 'compte': {
        const who = privatePage()
        if(id==='revue' && !third)return <ReviewPlay a={who}/>
        if(id==='achats')return <PurchaseDesk a={who}/>
        const blockedContacts=await rows(pool(),'SELECT b.contact,coalesce(nullif(btrim(p.sheet->>\'nom\'),\'\'),\'Contact bloqué\') name FROM social_blocks b LEFT JOIN people p ON p.account=b.contact WHERE b.owner=$1 ORDER BY name',[who.id])
        const maskedPublications=await rows(pool(),'SELECT id,surface FROM content_author_blocks WHERE owner=$1 ORDER BY surface,id',[who.id])
        const commercial=await economyTest(pool())
        const manage=commercial&&(await allowed(pool(),who,'finance')||await allowed(pool(),who,'assistance-achats')||await allowed(pool(),who,'catalogue-marchand'))
        return (
          <Page title="Mon compte" kicker={who.alias}>
            <Panel>
              {await reviewRecipient(pool(),who) && <p><a href="/compte/revue">Démonstration Google Play · personnages et courrier</a></p>}
              {legalRecipe() && <p><a href={legalDesk}>Conditions acceptées et données personnelles</a></p>}
              <p><a href="/aide?vue=donnees#retour">Demander la suppression de mon compte et de mes données</a></p>
              <p><a href="/aide?vue=signalement#retour">Signaler un contenu ou un comportement</a></p>
              <details><summary>Contacts bloqués ({blockedContacts.length})</summary>{blockedContacts.length===0?<p>Aucun contact bloqué.</p>:blockedContacts.map(c=><Form key={c.contact} action="social" back="/compte" values={{operation:'débloquer',id:c.contact}}><span>{c.name}</span> <Btn quiet>Débloquer</Btn></Form>)}</details>
              <details><summary>Publications masquées ({maskedPublications.length})</summary>{maskedPublications.map((b,i)=><Form key={b.id} action="social" back="/compte" values={{operation:'débloquer-publication',id:b.id}}><span>Signature {i+1} · {b.surface}</span> <Btn quiet>Réadmettre</Btn></Form>)}</details>
              {commercial&&<p><a href="/compte/achats">Mes achats privés</a></p>}
              {await allowed(pool(),who,'finance') && <p><a href="/regie/abonnements">Gestion des abonnements</a></p>}
              {manage&&<p><a href="/regie/commerce">Administration des offres</a></p>}
              <a href="/mot-de-passe-oublie">Renouveler mon mot de passe</a>
              <Form action="déconnexion" back="/compte">
                <Btn quiet>Se déconnecter</Btn>
              </Form>
            </Panel>
          </Page>
        )
      }
      case 'invitation':
        if (!id) notFound()
        return <Invitation raw={id} a={a} />
      case 'invitation-creee':
        return <Invitation raw={jar.get('om_invite')?.value || ''} a={privatePage()} created />
      case 'inscription':
      case 'connexion':
      case 'nouveau-mot-de-passe':
      case 'mot-de-passe-oublie':
      case 'confirmer-compte':
        return <AuthPage path={route} q={q} />
      case 'abonnements':
      case 'offres':return <OfferPage/>
      case 'rencontres': {
        if(id)notFound()
        const who=privatePage()
        if(q.vue==='proposer')return <RpProposalPage a={who} q={q}/>
        if(q.vue && q.vue!=='avenir')notFound()
        if(await economyTest(pool()) && await activePlayer(pool(),who.id))return <RpAgendaPage a={who}/>
        return <Info path="rencontres"/>
      }
      case 'gazette':
      case 'confidentialite':
      case 'conditions':
      case 'securite':
        if (legalRecipe() && (route==='conditions' || route==='confidentialite')) return <LegalDocument slug={route}/>
        return <Info path={route} a={a} commercialDesk={Boolean(route==='gazette'&&a&&businessEnabled()&&await economyTest(pool())&&await member(pool(),a.id))} />
      default:
        notFound()
    }
  }
  if (
    path.length > 3 ||
    (third &&
      !['bibliotheque', 'regles'].includes(route) &&
      !(route === 'atlas' && id === 'systemes') &&
      !(route === 'fondation' && id && third === 'hommage') &&
      !(route === 'regie' && id === 'editions') &&
      !(route === 'maisons' && third === 'lignage') &&
      !(route === 'jeu' && id === 'lettre-credit') &&
      !(route === 'jeu' && id === 'ma-maison' && third === 'lignage'))
  )
    notFound()
  const pathName = '/'+path.join('/')
  const personal = characterContext(pathName, q.vue, q.origine)
  const returnTab = characterReturn(pathName, q.origine)
  return (
    <>
      {a && personal && <PersonalToolContext a={a} tab={personal} path={pathName} view={q.vue}/>}
      {a && returnTab && <nav aria-label="Retour au personnage" className="wrap">
        <a href={characterHref(returnTab)}>Retour à mon personnage</a>
      </nav>}
      {(q.erreur || q.info) && (
        <p
          className={'wrap notice ' + (q.erreur ? 'error' : '')}
          role={q.erreur ? 'alert' : 'status'}
        >
          {(q.erreur || q.info).slice(0, 350)}
        </p>
      )}
      {a&&((route==='regie'&&(id||q.vue))||(route==='jeu'&&id==='cabinet'))&&<RegieNav a={a}/>}
      {await content()}
    </>
  )
}
