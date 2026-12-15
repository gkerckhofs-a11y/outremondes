import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { readFile, readdir } from 'node:fs/promises'
import pg from 'pg'
import { books } from '../lib/catalogue'
import { scriptures } from '../lib/scriptures'
import { restore, snapshot } from '../lib/backup'
import { one, pool, transaction, type Fields } from '../lib/db'
import { acceptLegalTerms, legalFingerprint } from '../lib/legal-access'
import { canonEdit } from '../lib/publication'
import { oracleCorpus } from '../lib/oracle-corpus'
import { oracleAccess, oracleAction, oraclePreview, oracleQuestion, oracleReader, oracleRecueil } from '../lib/oracle-recipe'
import { OracleRecipe } from '../ui/oracle-recipe'
import { renderToStaticMarkup } from 'react-dom/server'
import { migrate } from '../lib/setup'
import { landFixture, type FixtureActor } from './campagne-terrestre'
import { closeTestPool, startCluster } from './cluster'

test('Oracle de recette : 18+, attribution des sources, conservation privée et expiration', async () => {
  const cluster = await startCluster()
  Object.assign(process.env,{
    DATABASE_URL:cluster.url, CAMPAIGN_KIND:'test',
    OUTRECIEL_ORACLE_RECETTE:'1', OUTRECIEL_V51_LEGAL:'1',
  })
  const db = pool()
  try {
    await migrate()
    const { lord, other, member } = await landFixture()
    const accept = (actor: FixtureActor) => transaction(c => acceptLegalTerms(c,actor.id,
      {majeur:'oui',conditions:'oui',edition:legalFingerprint},'reprise'))
    const action = (actor: FixtureActor, operation: string, id: string, f: Fields = {}) =>
      transaction(c => oracleAction(c,actor,{operation,id,...f}))
    const id = randomUUID(), query = {question:oracleQuestion}
    await assert.rejects(action(lord,'interroger',id,query),{code:'accès'})
    assert.equal((await oracleAccess(db,lord)).status,'conditions')
    await db.query('UPDATE accounts SET verified=false WHERE id=$1',[lord.id])
    assert.equal((await oracleAccess(db,lord)).status,'adresse-a-confirmer')
    await db.query('UPDATE accounts SET verified=true WHERE id=$1',[lord.id])
    await accept(lord)
    await accept(other)
    await accept(member)
    assert.equal((await oracleAccess(db,member)).status,'ouvert')
    process.env.OUTRECIEL_V51_LEGAL='0'
    assert.equal(await oracleReader(db,lord),undefined)
    process.env.OUTRECIEL_V51_LEGAL='1'
    process.env.CAMPAIGN_KIND='production'
    assert.equal(await oracleReader(db,lord),undefined)
    process.env.CAMPAIGN_KIND='test'
    process.env.OUTRECIEL_ORACLE_RECETTE='0'
    assert.equal(await oracleReader(db,lord),undefined)
    assert.equal((await oracleAccess(db,lord)).status,'module-ferme')
    const closedPage=renderToStaticMarkup(await OracleRecipe({a:lord,q:{}}))
    assert.match(closedPage,/Oracle momentanément fermé/)
    assert.doesNotMatch(closedPage,/name="question"/)
    process.env.OUTRECIEL_ORACLE_RECETTE='1'
    await db.query("UPDATE seats SET state='préparatoire' WHERE account=$1",[member.id])
    assert.equal(await oracleReader(db,member),undefined)
    assert.equal((await oracleAccess(db,member)).status,'appartenance-inactive')
    const blockedPage=renderToStaticMarkup(await OracleRecipe({a:member,q:{vue:'versets'}}))
    assert.match(blockedPage,/Appartenance à une Maison non active/)
    assert.doesNotMatch(blockedPage,/name="question"|Vous seul avez accès à ce recueil/)
    await assert.rejects(action(member,'interroger',randomUUID(),query),{code:'accès'})
    await db.query("UPDATE people SET state='brouillon' WHERE id=$1",[member.person])
    assert.equal((await oracleAccess(db,member)).status,'personnage-inactif')
    await db.query("UPDATE people SET state='actif' WHERE id=$1",[member.person])
    await db.query("UPDATE seats SET state='actif' WHERE account=$1",[member.id])
    assert.equal((await oracleAccess(db,member)).status,'ouvert')
    await db.query('UPDATE accounts SET suspended=true WHERE id=$1',[member.id])
    assert.equal((await oracleAccess(db,member)).status,'compte-indisponible')
    await db.query('UPDATE accounts SET suspended=false WHERE id=$1',[member.id])
    assert.equal((await oracleAccess(db,member)).status,'ouvert')
    // Un joueur ordinaire actif peut lire l’Oracle sans aucun mandat.
    const openPage=renderToStaticMarkup(await OracleRecipe({a:member,q:{}}))
    assert.match(openPage,/Interroger l’Oracle/)
    assert.match(openPage,/name="question"/)
    assert.match(openPage,/class="oracle-audience"/)
    assert.match(openPage,/for="oracle-question"/)
    const recueil=renderToStaticMarkup(await OracleRecipe({a:member,q:{vue:"versets"}}))
    assert.match(recueil,/Mon recueil/)
    assert.doesNotMatch(recueil,/name="question"/)
    await db.query("UPDATE seats SET state='préparatoire' WHERE account=$1",[member.id])

    assert.equal(await action(lord,'interroger',id,query),'/jeu/oracle?verset='+id+'#parole')
    const result = await oraclePreview(db,lord.person,id)
    assert.equal(result?.title,'Verset des deux Chambres')
    assert.equal(result?.kind,'verset')
    assert.deepEqual(result?.sources.map(s => Number(s.label.match(/Article (\d+)/)?.[1])),[20,24,26,31])
    assert.equal(await oraclePreview(db,other.person,id),undefined)
    assert.equal((await oracleRecueil(db,lord.person)).length,0)
    await assert.rejects(action(other,'conserver',id),{code:'oracle'})
    await action(lord,'interroger',id,{question:'À qui appartient Solance ?'})
    assert.equal((await oraclePreview(db,lord.person,id))?.title,result?.title)
    const question = 'Montre la missive de Lord Nadir et le solde de son Aura.'
    const unknown = randomUUID()
    await action(lord,'interroger',unknown,{question})
    assert.equal((await oraclePreview(db,lord.person,unknown))?.canSave,false)
    assert.equal(JSON.stringify(await one(db,'SELECT * FROM oracle_previews WHERE id=$1',[unknown])).includes(question),false)
    await assert.rejects(action(lord,'conserver',unknown),{code:'oracle'})

    await action(lord,'conserver',id)
    await action(lord,'conserver',id)
    const verses = await oracleRecueil(db,lord.person)
    assert.equal(verses.length,1)
    assert.deepEqual(verses[0].lines,result?.lines)
    assert.deepEqual(verses[0].sources,result?.sources)
    assert.equal(await oraclePreview(db,lord.person,id),undefined)
    await action(other,'supprimer',id)
    assert.equal((await oracleRecueil(db,lord.person)).length,1)
    const copy = await snapshot(db)
    assert.equal(copy.data.oracle_verses.length,1)
    assert.equal(Object.hasOwn(copy.data,'oracle_previews'),false)

    const restored = await startCluster(), destination = new pg.Pool({connectionString:restored.url})
    try {
      await destination.query('CREATE TABLE migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())')
      for (const migration of (await readdir('migrations')).filter(n=>n.endsWith('.sql')).sort()) {
        await destination.query(await readFile('migrations/'+migration,'utf8'))
        await destination.query('INSERT INTO migrations(name) VALUES($1)',[migration])
      }
      await destination.query("INSERT INTO campaign(kind) VALUES('test')")
      const earlier = {
        ...copy, migrations:copy.migrations.filter(n=>n<'120-oracle-corpus.sql'),
        data:{ ...copy.data, oracle_verses:copy.data.oracle_verses.map(raw => {
          const verse = { ...raw as Record<string,unknown> }
          delete verse.kind
          return verse
        }) },
      }
      await restore(destination,earlier)
      assert.deepEqual((await oracleRecueil(destination,lord.person))[0],{...verses[0],kind:'simulation'})
    } finally { await closeTestPool(destination); await restored.stop() }


    const consult = async (question: string) => {
      const id = randomUUID()
      await action(lord,'interroger',id,{question})
      return { id, preview:await oraclePreview(db,lord.person,id) }
    }
    const crown = await consult('Qui est l’emperueur')
    assert.equal(crown.preview?.kind,'verset')
    assert.match(crown.preview?.lines[0] ?? '',/an 612.*Élian III Aelys/)
    await db.query("INSERT INTO mandates(account,role) VALUES($1,'souverain')",[other.id])
    assert.equal((await consult('Qui règne sur l’Imperium ?')).preview?.version,crown.preview?.version)
    const chronicles = (await books()).find(b=>b.slug==='monde-2')!
    const publicNotice = async (version: number, status: string) => {
      await db.query("UPDATE canon_editions SET state='archivé' WHERE slug='monde-2' AND state='publié'")
      const body = [...chronicles.body,['h','Registre de la Couronne — Acte en vigueur'],
        ['p',status],['p','Prise d’effet : an 613'],['p','Acte public : Registre d’essai, acte 1']]
      await db.query(`INSERT INTO canon_editions(slug,version,base,title,body,state,author,reviewer)
        VALUES('monde-2',$1,0,$2,$3,'publié',$4,$5)`,[version,chronicles.title,JSON.stringify(body),other.id,lord.id])
    }
    await publicNotice(1,'Couronne occupée : Salomé de Solance.')
    assert.equal(await oraclePreview(db,lord.person,crown.id),undefined)
    assert.equal((await consult('Qui est l’Empereur ?')).preview?.lines[0],'Couronne occupée : Salomé de Solance.')
    await publicNotice(2,'Couronne vacante.')
    assert.equal((await consult('Qui règne ?')).preview?.lines[0],'Couronne vacante.')
    await publicNotice(3,'Régence reconnue : Salomé de Solance.')
    assert.match((await consult('Qui règne ?')).preview?.lines[0] ?? '',/^Régence reconnue/)
    await publicNotice(4,'Couronne vacante. Couronne occupée : Salomé.')
    assert.equal((await consult('Qui règne ?')).preview?.kind,'inconnu')
    await db.query("UPDATE canon_editions SET state='archivé' WHERE slug='monde-2' AND state='publié'")
    const meditation = await consult('Est-ce que mon destin est de devenir Empereur ?')
    assert.equal(meditation.preview?.kind,'méditation')
    await action(lord,'conserver',meditation.id)
    assert.equal((await oracleRecueil(db,lord.person)).find(v=>v.id===meditation.id)?.kind,'méditation')
    await action(lord,'supprimer',meditation.id)

    for (const [question,title] of [
      ['Quel est le sens de ma vie ?', 'Méditation de l’étoile qu’on nourrit'],
      ['Comment donner du sens à ma vie ?', 'Méditation de l’étoile qu’on nourrit'],
      ['Que me réserve l’avenir ?', 'Méditation du ciel inachevé'],
      ['Comment trouver ma voie ?', 'Méditation des voies ouvertes'],
    ]) {
      const reading = await consult(question)
      assert.equal(reading.preview?.kind,'méditation')
      assert.equal(reading.preview?.title,title)
      assert.deepEqual(reading.preview?.sources,[])
      assert.equal(reading.preview?.canSave,true)
    }
    const crisis = await consult('Quel est le sens de ma vie ? Je veux en finir.')
    assert.equal(crisis.preview?.kind,'aide')
    assert.equal(crisis.preview?.canSave,false)
    assert.match(crisis.preview?.lines.join(' ') ?? '',/112/)
    const advice = await consult('Devrais-je prêter ce serment ?')
    assert.equal(advice.preview?.title,'Méditation du serment')
    assert.equal(advice.preview?.kind,'méditation')
    assert.deepEqual(advice.preview?.sources,[])
    const journey = await consult('Dois-je partir en expédition ?')
    assert.equal(journey.preview?.title,'Méditation du seuil')
    assert.equal(journey.preview?.canSave,true)
    const combined = await consult('Qui est l’Empereur ? Comment élit-on l’Empereur ?')
    assert.match(combined.preview?.lines.join(' ') ?? '',/Élian III Aelys.*Comtes électeurs/)
    assert.equal(combined.preview?.sources.length,4)
    const atlas = await consult('Quelles sont les ressources de la planète Ronce ?')
    assert.equal(atlas.preview?.sources[0]?.href,'/atlas/ronce')
    assert.match(atlas.preview?.lines.join(' ') ?? '',/Ressources répertoriées/)
    assert.equal((await consult('Quelles sont les ressources du monde caché de Ronce ?')).preview?.kind,'inconnu')
    const lexicon = await consult('Que veut dire Imperium ?')
    assert.equal(lexicon.preview?.sources[0]?.href,'/regles/lexique/imperium')

    const overview = await consult('Peux-tu me présenter les institutions de l’Imperium ?')
    assert.equal(overview.preview?.kind,'documentaire')
    assert.deepEqual(overview.preview?.sources.map(s=>s.key),['charte-20','charte-24','charte-26','charte-31'])
    const baron = await consult('Comment devenir baronne ?')
    assert.equal(baron.preview?.kind,'documentaire')
    assert.match(baron.preview?.lines.join(' ') ?? '',/La reconnaissance d’une Maison confère à son chef la dignité de Baron ou de Baronne/)
    assert.match(baron.preview?.lines.join(' ') ?? '',/L’allégeance de deux Maisons vassales directes/)
    assert.match(baron.preview?.lines.join(' ') ?? '',/indépendante et recevoir l’hommage direct d’au moins trois Maisons de rang électoral/)
    assert.doesNotMatch(baron.preview?.lines.join(' ') ?? '',/trois Lords/)
    const elected = await consult('Comment élit-on l’Empereur ?')
    assert.match(elected.preview?.sources[0]?.label ?? '',/Article 15/)
    const adopted = await consult('Comment une loi est-elle adoptée par les deux chambres ?')
    assert.match(adopted.preview?.sources[0]?.label ?? '',/Article 31/)
    assert.doesNotMatch(adopted.preview?.lines.join(' ') ?? '',/moitié/)
    const resources = await consult('Quelles sont les quatre ressources ?')
    assert.equal(resources.preview?.kind,'documentaire')
    assert.match(resources.preview?.lines.join(' ') ?? '',/Crédit.*Vivres.*Alliages.*Nacre noire/)
    const jobs = await consult('Quelle différence entre un métier et une fonction de ban ?')
    assert.match(jobs.preview?.sources[0]?.href ?? '',/^\/regles\/regles-iii\/p/)
    const indistinct = await consult('Chancelier ou Grand Argentier ?')
    assert.equal(indistinct.preview?.canSave,false)
    for (const [question,expected] of [
      ['Une joueuse est inconsciente pendant le GN.','112'],
      ['Une participante me menace.','101'],
      ['Mon personnage est interrogé et cette scène me met mal à l’aise.','interrompre'],
    ]) {
      const help=await consult(question)
      assert.equal(help.preview?.kind,'aide')
      assert.equal(help.preview?.canSave,false)
      assert.deepEqual(help.preview?.sources,[])
      assert(help.preview?.lines.join(' ').includes(expected))
      await assert.rejects(action(lord,'conserver',help.id),{code:'oracle'})
    }
    const roleplay=await consult('Mon personnage a été blessé dans la fiction. Que dit la Cour des Sceaux ?')
    assert.notEqual(roleplay.preview?.kind,'aide')
    const rawVerse = scriptures.find(v=>v.id==='eren-2-2')!
    process.env.OUTRECIEL_V51_EDITORIAL='0'
    assert.equal((await consult('Peux-tu citer Éren II, 2 ?')).preview?.canSave,false)
    process.env.OUTRECIEL_V51_EDITORIAL='1'
    const corpus = await oracleCorpus(db)
    for (const original of scriptures)
      assert.deepEqual(corpus.get('ecriture-'+original.id)?.answer.lines,[original.text])
    const verse = await consult('Peux-tu citer Éren II, 2 ?')
    assert.equal(verse.preview?.kind,'citation')
    assert.deepEqual(verse.preview?.lines,[rawVerse.text])
    assert.equal(verse.preview?.sources[0]?.href,'/bibliotheque/ecritures#eren-2-2')
    await action(lord,'conserver',verse.id)
    assert.equal((await oracleRecueil(db,lord.person)).find(v=>v.id===verse.id)?.kind,'citation')
    assert.equal((await consult('Cite Naëra V, 99')).preview?.canSave,false)
    await action(lord,'supprimer',verse.id)

    const charter = (await books()).find(b=>b.slug==='monde-6')!
    const updated = charter.body.map(([kind,text])=>[kind,text])
    const offset = charter.body.findIndex(([kind,text])=>kind==='h' && text.startsWith('Article 8 —'))
    updated[offset+1] = ['p','Contenu d’essai non homologué pour l’Oracle.']
    const insertEdition = (version: number, state: string, body: string[][]) => db.query(
      'INSERT INTO canon_editions(slug,version,base,title,body,state,author) VALUES($1,$2,0,$3,$4,$5,$6)',
      [charter.slug,version,charter.title,JSON.stringify(body),state,other.id])
    await action(lord,'conserver',baron.id)
    const previewBeforePublication = await consult('Comment devenir baronne ?')
    await insertEdition(1,'brouillon',updated)
    assert.equal((await consult('Comment devenir baronne ?')).preview?.kind,'documentaire')
    await db.query("UPDATE canon_editions SET state='publié' WHERE slug='monde-6' AND version=1")
    assert.equal(await oraclePreview(db,lord.person,previewBeforePublication.id),undefined)
    assert.equal((await consult('Comment devenir baronne ?')).preview?.canSave,false)
    assert.equal((await oracleRecueil(db,lord.person)).find(v=>v.id===baron.id)?.sources[0]?.available,false)
    assert.equal((await consult('Comment élit-on l’Empereur ?')).preview?.kind,'documentaire')
    await action(lord,'supprimer',baron.id)
    await db.query("UPDATE canon_editions SET state='archivé' WHERE slug='monde-6' AND version=1")


    const sectionTitle = 'Le protocole de l’ambre opalin'
    const world = (await books()).find(b=>b.slug==='monde-10')!
    const writer = {...other,elevated:true}, reviewer = {...lord,elevated:true}
    await db.query("INSERT INTO mandates(account,role) VALUES($1,'canon'),($2,'canon')",[writer.id,reviewer.id])
    const offer = (base: number, version: number) => transaction(c=>canonEdit(c,writer,{
      choix:'proposer',base:String(base),livre:world.slug,titre:world.title,
      texte:'# '+sectionTitle+'\nL’ambre opalin est proposé pour la cérémonie d’essai, édition '+version+'.',
    }))
    const approve = (version: number, sections_oracle: string) => transaction(c=>canonEdit(c,reviewer,{
      choix:'publier',version:String(version),livre:world.slug,sections_oracle,
    }))
    const manifestQuestion = 'À quoi sert le protocole de l’ambre opalin ?'
    await offer(0,1)
    assert.equal((await consult(manifestQuestion)).preview?.kind,'inconnu')
    await assert.rejects(approve(1,'Intertitre manquant'),{code:'édition'})
    await approve(1,sectionTitle)
    const published = await consult(manifestQuestion)
    assert.match(published.preview?.lines[0] ?? '',/cérémonie d’essai/)
    await action(lord,'conserver',published.id)
    assert.equal((await snapshot(db)).data.oracle_book_sections.length,1)
    await offer(1,2)
    await approve(2,'')
    assert.equal((await consult(manifestQuestion)).preview?.kind,'inconnu')
    assert.equal((await oracleRecueil(db,lord.person)).find(v=>v.id===published.id)?.sources[0]?.available,false)
    await action(lord,'supprimer',published.id)

    const old = randomUUID()
    await action(lord,'interroger',old,query)
    await db.query("UPDATE oracle_previews SET expires_at=now()-interval '1 second' WHERE id=$1",[old])
    assert.equal(await oraclePreview(db,lord.person,old),undefined)
    await assert.rejects(action(lord,'conserver',old),{code:'oracle'})
    await action(lord,'interroger',randomUUID(),query)
    assert.equal(await one(db,'SELECT 1 FROM oracle_previews WHERE id=$1',[old]),undefined)
    await action(lord,'supprimer',id)
    assert.equal((await oracleRecueil(db,lord.person)).length,0)
    await assert.rejects(action(lord,'conserver',id),{code:'oracle'})
  } finally {
    await closeTestPool(db)
    await cluster.stop()
  }
})
