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
| 1 | La demande explicite, la décision motivée, le solde retourné au Souffle, les engagements ouverts résolus et l’archive privée sont codés en recette. Vérifier la concurrence et les procédures successorales dans les simulations intégrées avant activation coordonnée. |
| 2 | Homologuer la matrice des scrutins (institutions, électorats, quorum, majorité, départage, publication), étendre le moteur aux institutions non politiques et traiter l’annulation administrative. Étendre le rayonnement aux autres vues de membres habilités et homologuer ses seuils ; la publication différée globale et la fiche des personnages publics sont codées. Pour les QR, définir la procédure de rattrapage hors réseau et les contrôles d’abus avant activation. Les procédures constitutionnelles demandent homologation (§26). |
| 3 | Retirer les PA actifs après migration de tous les métiers et conserver leurs journaux, sans débiter des actions gratuites. Compléter le corpus et les offices religieux. |
| 4–5 | Institutions religieuses, Atlas filtré, expéditions multijoueurs, découverte et guerre avec coûts et récompenses uniques. |
| É | Raccorder les neuf Livres du Monde, règles, Charte, accueil, recherche globale, liens, images et éditions publiées ; finaliser la validation artistique des Écritures. Garder l’Oracle désactivé (§23). |
| 6 | Simulations R, EXP, REL, N et X de la V5.1, sécurité, accessibilité, sauvegarde/restauration, cohérence intégrée. |

## Recette exécutée

`tests/aura-v51.test.ts` couvre feature flag fermé, confidentialité, transferts concurrents et idempotents, réservations, refus, dépense, don par missive, dotation par cycle, conservation de C, bilan et sauvegarde/restauration. `tests/aura-meetings-v51.test.ts` couvre QR, seuil, plafond, invitation, fenêtre, révocation, confidentialité et absence de double gain. `tests/aura-votes-v51.test.ts` couvre ancien vote statutaire, mises privées, option verrouillée, abstention, concurrence, quorum et seuils. `tests/aura-closure-v51.test.ts` et `tests/aura-death-v51.test.ts` couvrent demande, décision, clôture, donneurs et réserves, vote survivant et refus de prime posthume. `tests/aura-radiance-v51.test.ts` protège les 48 versets et la publication sans fuite de scrutin. Les autres tests du pilote et le typage doivent passer avant demande de revue.

Ne pas activer `aura_settings.enabled` sur une campagne réelle avant la résolution des portes ci-dessus. Ne pas définir `OUTRECIEL_V51_EDITORIAL=1` pour le site public avant validation de ses images et éditions.
Le 8 décembre 2026, Guillaume a validé 5 I, trois présences distinctes au minimum et un gain par personnage/cycle. `aura_meeting_rules` porte ce barème avec `enabled=false`. La mise en service demeure liée à la bascule coordonnée de V5.1.
Le 8 décembre 2026, Guillaume a validé pour les Conseils de Maison et les deux Chambres un quorum d’au moins la moitié des électeurs inscrits puis une majorité stricte de l’Aura engagée. Chaque Chambre ratifie séparément. `configureApprovedCouncilAuraPoll` applique cette règle aux seuls scrutins politiques concernés. Les politiques sont attachées individuellement à `aura_poll_policies`, après vérification de l’absence de bulletins préexistants. Aucun scrutin ancien ne bascule par défaut. Les autres instances et les procédures constitutionnelles à remplacer exigent encore la matrice et la recette intégrées.
Guillaume a également validé qu’une mise déjà déposée survit au décès reconnu de l’électeur jusqu’à la clôture du scrutin. Une récompense acquise mais non versée est perdue en Aura ; l’accomplissement peut rester inscrit sans crédit posthume. Le pilote ne possède pas encore de procédure de reconnaissance du décès ; la clôture complète reste une porte de recette.
