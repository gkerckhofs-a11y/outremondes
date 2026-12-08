# V5.1 — état de la branche de recette

Source : `OUTRECIEL_Cahier_des_charges_unique_V5.1_Nexus_Aura.md`, version fournie le 8 décembre 2026. La V5.1 prévoit une livraison coordonnée et une décision distincte de mise en service (§24–27). Cette branche est un **chantier de recette**, non une V5.1 terminée ni une autorisation de publication.

## Inventaire vérifié du pilote

- Registre économique : `eco_operations` et `eco_moves` dans `migrations/011-intendance.sql`, append only ; quatre unités C/V/A/N initiales. Sérialisation des écritures de campagne : `lib/db.ts`.
- PA : `lib/individual-pa.ts`, `pro_slots` et tables `individual_pa_*`. Les journaux historiques et droits existants sont conservés.
- Missives : `political_messages`, `lib/politics.ts`, `ui/politics.tsx` ; destinataires déjà vérifiés par droits et blocages.
- Atlas, livres, fresques : les neuf Livres du Monde publics sont chargés par `lib/catalogue.ts`. Le Livre du Souffle contient déjà les 48 versets. Les chemins `lib/world-library.ts` et `data/versions-monde.json` cités dans le cahier ne sont pas présents dans cette version du dépôt ; vérifier leurs équivalents avant l’intégration éditoriale.

## Ce qui est codé dans cette branche

| Lot | État vérifiable |
|---|---|
| 1 — registre | `migrations/052-aura-v51.sql` ajoute I au journal C/V/A/N, sans conversion, comptes personnels uniquement, réservations, portefeuille clos et snapshots. Un garde de base refuse l’Aura tant que des PA restent ouverts et refuse leur réactivation avec Aura ouverte. La configuration n’a aucune ligne active par défaut. |
| 1 — services | `lib/aura.ts` contrôle le titulaire, l’état du personnage, les montants, les références uniques et le solde disponible. Dotation de création et de cycle seulement si activé en recette. Dépense réservée vers un puits irréversible. |
| 1 — garde de clôture | `migrations/057-aura-cloture-garde-v51.sql` refuse la clôture du Nexus si le solde n’est pas épuisé ou si des engagements non déposés sont encore ouverts. `058-aura-bulletins-survivants-v51.sql` laisse une mise déjà consommée au scrutin ; elle reste comptée après clôture, sans nouvelle mise possible. Réouverture implicite et nouvelles écritures bloquées. |
| 1 — décès reconnu | `059-aura-deces-reconnu-v51.sql` consigne demande explicite, retrait et décision motivée de la Régie. `lib/aura-death.ts` résout les offres de dons et réserves, retourne le solde au Souffle, clôt le Nexus et archive la fiche dans une transaction. Une mention « décédé » sur la fiche ne déclenche rien. L’historique privé reste lisible par son titulaire, sans solde ni nouvelle opération ; les mises déjà déposées restent dans le scrutin et aucune attribution posthume n’est admise. Interface dans Mon Nexus et `/regie/nexus`, derrière l’activation V5.1. La succession des titres et des biens est hors de ce mécanisme. |
| 1 — suivi privé Régie | `lib/aura-office.ts` calcule, depuis le journal immuable, création, engagement, transferts, portefeuilles et réservations, puis montre les dix plus grandes réserves dans `/regie/nexus`. Accès réservé au mandat Régie ; aucun solde agrégé ou nominatif n’est envoyé aux autres joueurs. Les écrans joueurs écrivent « points d’Aura », le code I restant interne. |
| 3 — garde PA | `060` introduit le contrôle de bascule ; `061` autorise les ateliers ordinaires, `062` ferme le créneau gratuit aux actes professionnels non classifiés, `063` conserve les petits sites personnels, `064` distingue le renseignement exact. La bascule refuse les PA ouverts, les créneaux PA réservés et les actes professionnels non résolus ; l’historique est conservé. |
| 3 — atelier ordinaire | `061-aura-ateliers-ordinaires-v51.sql` autorise l’atelier sans PA sous Aura, mais bloque encore la bascule si une fabrication ancienne avec PA reste préparée. `lib/workshops.ts` garde le métier, la connaissance, le lieu, les composants et un créneau personnel par cycle ; aucune dépense d’Aura pour cette production ordinaire. Le régime PA existant reste inchangé pour les cycles antérieurs. |
| 3 — exploration personnelle | `063-aura-explorations-personnelles-v51.sql` distingue les nouveaux carnets gratuits des anciens carnets PA. Les mêmes sites, accès, capacités, version de scénario et contrôle de présence s’appliquent, sans écriture I ni PA. Les carnets antérieurs gardent leur coût historique et leur partage. |
| 3 — renseignement exact | `064-aura-renseignement-essai-v51.sql` propose 3 I par mission en recette, politique désactivée par défaut. L’agent autorisé voit le montant et confirme sa version ; la mission garde son coût C, son plafond d’une mission/cycle, son rapport privé et son blocage. Débit I atomique et définitif avec l’acte ; anciens rapports PA conservés. Prix public à valider dans la matrice complète. |
| 3 — actes professionnels | Le fallback gratuit de `reserveSlot` est fermé sous Aura pour les actions professionnelles à effet mécanique non classifiées. Seul l’atelier ordinaire y passe explicitement. Les Comptoirs masquent maintenant les offres de signature ou lancement de recherche, étude, œuvre à effet, analyse approfondie et commande significative sous Aura, avec une explication visible. Les dossiers, annulations, lecture et services ordinaires restent accessibles. Les politiques de coûts, réservations, clôtures et recettes des actes significatifs restent à coder avant activation publique. |
| 4 — Atlas filtré en recette | `npm run audit:atlas-v51` vérifie sans écriture les 25 historiques, les 48 nouveaux proposés et les droits ou publications acquis hors liste. `065-atlas-filtre-v51.sql` ajoute un filtre désactivé par défaut ; `prepareAtlasVisibility` refuse de l'ouvrir hors campagne de test ou en présence d'un conflit. En recette isolée, Atlas et carte de guerre affichent 73 mondes après activation, sans point indiquant le nombre des 72 cachés ; le choix du premier fief suit le même filtre. Les titres, réservations, publications et sites militaires existants restent visibles. Audit de la campagne réelle, remplacement des mondes conflictuels, confidentialité des autres surfaces et parcours de découverte restent à faire avant mise en service. |
| 4 — équipage collectif | `066-expeditions-collectives-v51.sql` crée les dossiers de mission et les invitations avec consentement explicite et états bornés. Aucun appareillage, débit, récompense ni scénario n'est encore exposé : le service et la salle de jeu restent à coder. |
| 2 — correspondances | Don optionnel joint à une missive : réservation à l’envoi, acceptation, refus ou retrait avant réception ; transaction conservatrice et interface limitée aux deux parties. |
| 2 — rencontres | `migrations/053-aura-rencontres-v51.sql` et `lib/aura-meetings.ts` ajoutent un QR distinct des supports. Jeton opaque révocable et lié à la version du carton, invitation et fenêtre contrôlées, attribution idempotente et liste de présences privée pour l’organisateur. Un changement de version invalide les anciens scans provisoires sans effacer leur historique. `migrations/056-aura-bareme-valide-v51.sql` consigne le barème validé, désactivé par défaut. |
| 2 — scrutins politiques | `migrations/054-aura-scrutins-v51.sql` et `lib/aura-votes.ts` ajoutent une politique par scrutin, sans conversion des bulletins existants. Électorat actuel conservé, mises privées successives et irréversibles, abstention gratuite, quorum en personnes, seuil pondéré et résultat à la clôture. Les deux Chambres restent séparées. Le barème validé pour Conseils de Maison et Chambres dispose d’une configuration explicite, sans bascule automatique des scrutins. |
| 2 — rayonnement en recette | `migrations/055-aura-rayonnement-v51.sql` et `lib/aura-radiance.ts` préparent des politiques de seuils versionnées et des instantanés immuables par cycle clos. Publication globale différée si un scrutin à l’Aura n’est pas clos. Le titulaire voit son dernier palier et son prochain seuil dans « Mon Nexus ». Un autre joueur actif voit seulement le dernier palier publié sur une fiche de personnage publique et dans la liste des membres de sa Maison ; les visiteurs anonymes et comptes suspendus n’y accèdent pas. Aucune politique ou publication n’est installée automatiquement. |
| É — édition | `data/books/monde-10.json` reprend le texte intégral proposé au §19. `OUTRECIEL_V51_EDITORIAL=1` charge le livre en recette ; il reste caché en l’absence de fresques et de vérification des versions. |
| É — Écritures | `/bibliotheque/ecritures` extrait les 48 versets du Livre du Souffle sans les dupliquer, avec références et URL stables, recherche tolérant les accents et filtres par tradition/chapitre. Une vue intégrale imprimable est disponible en recette. La route et le lien du catalogue sont masqués sans `OUTRECIEL_V51_EDITORIAL=1`. Les commentaires et la validation artistique restent à réaliser. |
| Sauvegarde | `lib/backup.ts` inclut les nouvelles tables, et sait restaurer des sauvegardes antérieures sur une cible migrée. |

## Portes restantes avant mise en service

| Lot | Écart |
|---|---|
| 0 | Confronter la branche au déploiement réel, inventorier les éditions actives et les droits en cours ; préparer le plan de migration et le retour arrière. |
| 1 | La demande explicite, la décision motivée, le solde retourné au Souffle, les engagements ouverts résolus et l’archive privée so…4899 tokens truncated…006-identite-rp.sql', migration, atlasMigration, armorialMigration, politicsMigration, economyMigration, warMigration, professionalMigration, encounterMigration, reviewMigration, passMigration, pilotMigration, imageMigration, wikiMigration, ...Object.keys(individualMigrations)].includes(name),
        ) &&
        (legacy || kind?.reference_rules === copy.campaign?.reference_rules),
      'schéma',
      'Les migrations doivent correspondre.',
    )
    const atlas = schema.includes(atlasMigration)
    if (atlas) {
      const ids = welcomeRecords.map((p) => p.id)
      requireThat(
        !(await one(
          c,
          "SELECT 1 FROM welcome_worlds WHERE NOT(fief=ANY($1)) OR opening<>record->>'opening' OR published",
          [ids],
        )) &&
          !(await one(
            c,
            'SELECT 1 FROM reception_policies WHERE NOT(fief=ANY($1)) OR NOT viable OR NOT official',
            [ids],
          )) &&
          !(await one(
            c,
            'SELECT 1 FROM welcome_settings WHERE initial_days<>7 OR renewal_days<>7 OR review_days<>7',
          )),
        'cible_non_vide',
        'La restauration requiert une base neuve.',
      )
    }
    for (const t of tables) {
      if (!individualTableAvailable(t, schema)) continue
      if (isLibraryImage(t) && !schema.includes(imageMigration)) continue
      if (isWikiTable(t) && !schema.includes(wikiMigration)) continue
      if (isPilot(t) && !schema.includes(pilotMigration)) continue
      if (isPass(t) && !schema.includes(passMigration)) continue
      if (isReview(t) && !schema.includes(reviewMigration)) continue
      if (isEncounter(t) && !schema.includes(encounterMigration)) continue
      if (isProfessional(t) && !schema.includes(professionalMigration)) continue
      if (isWar(t) && !schema.includes(warMigration)) continue
      if (isEconomy(t) && !schema.includes(economyMigration)) continue
      if (isPolitics(t) && !schema.includes(politicsMigration)) continue
      if (t === 'political_seats') {
        requireThat(!(await one(c,'SELECT 1 FROM political_seats WHERE holder IS NOT NULL')),'cible_non_vide','La cible comporte des sièges attribués.')
        continue
      }
      if (!atlas && atlasTables.some((x) => x === t)) continue
      if (atlas && ['welcome_settings', 'welcome_worlds', 'reception_policies'].includes(t))
        continue
      if (t === 'aura_settings') {
        requireThat(!(await one(c, 'SELECT 1 FROM aura_settings WHERE enabled')),
          'cible_non_vide', 'La cible comporte déjà une configuration Aura activée.')
        continue
      }
      if (t === 'aura_meeting_rules') {
        requireThat(!(await one(c, 'SELECT 1 FROM aura_meeting_rules WHERE enabled')),
          'cible_non_vide', 'La cible comporte déjà des rencontres Aura actives.')
        continue
      }
      if (t === 'aura_action_policies') {
        requireThat(!(await one(c, 'SELECT 1 FROM aura_action_policies WHERE enabled')),
          'cible_non_vide', 'La cible comporte déjà des actions Aura actives.')
        continue
      }
      if (t === 'atlas_visibility_settings_v51') {
        requireThat(!(await one(c, 'SELECT 1 FROM atlas_visibility_settings_v51 WHERE enabled')),
          'cible_non_vide', 'La cible comporte déjà un filtre Atlas actif.')
        continue
      }
      if (t === 'houses' || t === 'fiefs') continue
      requireThat(
        !(await one(c, `SELECT 1 FROM "${t}" LIMIT 1`)),
        'cible_non_vide',
        'La restauration requiert une base neuve, migrée et sans partie.',
      )
    }
    requireThat(
      !(await one(c, "SELECT 1 FROM houses WHERE state<>'historique' OR open")) &&
        !(await one(
          c,
          `SELECT 1 FROM fiefs f LEFT JOIN jsonb_to_recordset($2::jsonb) d(id text, house text) ON f.id=d.id
           WHERE holder IS DISTINCT FROM d.house OR ancestral IS DISTINCT FROM d.house
             OR controller IS DISTINCT FROM d.house OR reserved_for IS NOT NULL OR reserved_until IS NOT NULL
             OR (kind<>'fermé' AND NOT(f.id=ANY($1) AND kind='accueil'))`,
          [atlas ? welcomeRecords.map(p => p.id) : [], JSON.stringify(schema.includes(ducalMigration)
            ? ducalFiefs : [])],
        )),
      'cible_non_vide',
      'La base cible contient une configuration de jeu.',
    )
    if (atlas) {
      await c.query('DELETE FROM welcome_worlds')
      await c.query('DELETE FROM reception_policies')
      await c.query('DELETE FROM welcome_settings')
    }
    if (copy.migrations.includes(politicsMigration)) await c.query('DELETE FROM political_seats')
    if (copy.migrations.includes('052-aura-v51.sql')) await c.query('DELETE FROM aura_settings')
    if (schema.includes('056-aura-bareme-valide-v51.sql'))
      await c.query('DELETE FROM aura_meeting_rules')
    if (schema.includes('064-aura-renseignement-essai-v51.sql'))
      await c.query('DELETE FROM aura_action_policies')
    if (schema.includes('065-atlas-filtre-v51.sql')) {
      await c.query('DELETE FROM atlas_visibility_v51')
      await c.query('DELETE FROM atlas_visibility_settings_v51')
    }
    await c.query('DELETE FROM fiefs')
    await c.query('DELETE FROM houses')
    for (const t of tables) {
      if (!individualTableAvailable(t, copy.migrations)) continue
      if (isLibraryImage(t) && !copy.migrations.includes(imageMigration)) continue
      if (isWikiTable(t) && !copy.migrations.includes(wikiMigration)) continue
      if (isPilot(t) && !copy.migrations.includes(pilotMigration)) continue
      if (isPass(t) && !copy.migrations.includes(passMigration)) continue
      if (isReview(t) && !copy.migrations.includes(reviewMigration)) continue
      if (isEncounter(t) && !copy.migrations.includes(encounterMigration)) continue
      if (isProfessional(t) && !copy.migrations.includes(professionalMigration)) continue
      if (isWar(t) && !copy.migrations.includes(warMigration)) continue
      if (isEconomy(t) && !copy.migrations.includes(economyMigration)) continue
      if (isPolitics(t) && !copy.migrations.includes(politicsMigration)) continue
      if ((!atlas || pending.includes(atlasMigration)) && atlasTables.some((x) => x === t)) continue
      if (pending.includes(migration) && extension.some((x) => x === t)) continue
      if (legacy && ['lineage_declarations', 'nobility_acts', 'nobility_recognitions'].includes(t))
        continue
      requireThat(Array.isArray(copy.data[t]), 'format', 'Table absente de la sauvegarde.')
      const compatible = t === 'editions' && pending.includes(wikiMigration)
        ? copy.data[t].map(record => ({ ...(record as object), wiki_revision: 0 }))
        : t === 'war_groups' && pending.includes('034-operations-orbitales.sql')
          ? copy.data[t].map(record => ({ ...(record as object), orbital: false }))
          : t === 'war_caps' && pending.includes('034-operations-orbitales.sql')
            ? copy.data[t].map(record => ({ ...(record as object), squadrons: 0 }))
            : copy.data[t]
      const records = t === 'war_groups' && pending.includes('050-commandement-maison.sql')
        ? compatible.map(record => ({...(record as object),description:''})) : compatible
      await c.query(
        `INSERT INTO "${t}" OVERRIDING SYSTEM VALUE SELECT * FROM jsonb_populate_recordset(NULL::"${t}",$1::jsonb)`,
        [JSON.stringify(records)],
      )
    }
    if (pending.includes(atlasMigration)) {
      await c.query('INSERT INTO welcome_settings DEFAULT VALUES')
      await installReferenceWorlds(c)
      await installWelcome(c)
      await c.query('SELECT import_legacy_reception()')
    }
    if (atlas && !pending.includes(atlasMigration)) await installWelcome(c)
    if (legacy) await c.query(await readFile('migrations/' + fix, 'utf8'))
    if (pending.includes(armorialMigration))
      await c.query(await readFile('migrations/' + armorialMigration, 'utf8'))
    if (pending.includes(ducalMigration)) await c.query(await readFile('migrations/'+ducalMigration,'utf8'))
    if (pending.includes('044-livree-rouge-ordan.sql'))
      await c.query(await readFile('migrations/044-livree-rouge-ordan.sql','utf8'))
    await c.query(
      `SELECT setval(pg_get_serial_sequence('events','seq'),COALESCE(max(seq),1),max(seq) IS NOT NULL) FROM events`,
    )
    if(schema.includes('046-complaintes-et-rumeurs.sql'))
      await c.query("SELECT setval(pg_get_serial_sequence('premium_policies','seq'),coalesce(max(seq),1),max(seq) IS NOT NULL) FROM premium_policies")
    await c.query('COMMIT')
  } catch (e) {
    await c.query('ROLLBACK')
    throw e
  } finally {
    c.release()
  }
}
