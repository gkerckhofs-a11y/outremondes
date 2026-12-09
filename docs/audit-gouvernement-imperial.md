# Gouvernement impérial · Audit initial des grandes charges

Référence au 9 décembre 2026 : patch V5.1.04 du Ludificateur, articles 20, 36, 37, 38 et 56 de la Charte cités dans le patch. Le code a été relu sur le commit `27a7bad7e176fa94d7f4b62f4481416624214051`. App Hosting affichait le build importé `build-2026-12-08-000` dans les déploiements du backend `outreciel-lot1`. Les données actives et les sauvegardes n'ont pas été auditées.

| Domaine | Code réutilisable | Écart à traiter |
|---|---|---|
| Couronne et fonctions | `ui/casting.tsx` affiche les figures de cour approuvées. `lib/politics.ts` lit les mandats de souverain et de chancelier et offre une gestion technique en Régie. | Raccorder le titulaire RP au mandat effectif. Introduire l'acte de nomination de l'Empereur, l'acceptation et l'historique sans déduire une autorité d'une fiche de casting. |
| Chambres et décisions | `political_seats`, `political_polls` et `lib/aura-votes.ts` fournissent les collèges et les scrutins. | La confirmation du Chancelier et du Grand Argentier doit porter sur une même nomination versionnée approuvée par les deux Chambres. Préserver les sièges et droits existants. |
| Finances impériales | `lib/economy-cycle.ts` applique déjà un module fiscal et une contribution impériale via `lib/feudal-tax.ts`. `lib/economy-ledger.ts` journalise les mouvements. | Avant les Commissariats, identifier le compte existant, les créances, l'exigibilité et la preuve de règlement. Réutiliser les mouvements et leurs identifiants. |
| Justice | Le patch conserve la Cour des Sceaux et la nomination conjointe de ses juges. Le circuit applicatif de bout en bout reste à vérifier. | Identifier le registre et les états de recours avant de relier une décision à son exécution. |
| Garde impériale | `lib/war-command.ts` vérifie les droits de commandement du Wargame existant. | Définir le propriétaire impérial des unités, leur budget et leurs affectations distinctes avant de donner un pouvoir de commandement à un ministère. |
| Autorisations et publication | `lib/db.ts` fournit les contrôles de mandat et l'audit. `lib/backup.ts` porte la sauvegarde et la restauration. | Tester une sauvegarde/restauration isolée avant toute écriture du nouveau registre. Garder les accès techniques distincts des charges RP. |

## Registre en recette

La page `/institutions/gouvernement` est accessible aux membres actifs via Vie impériale. Elle répertorie les cinq fonctions impériales déjà prévues par la Charte et indique les deux confirmations requises. Le Chancelier est rapproché du mandat existant si son titulaire est actif. Les figures de cour et autres fonctions restent à rapprocher de leurs actes avant de mettre un titulaire en exercice dans ce registre.

## Circuit de nomination en recette

Le moteur s’ouvre uniquement dans une campagne de test avec `OUTRECIEL_GOUVERNEMENT_RECETTE=1`. Le mandat de souverain permet une proposition versionnée. Le titulaire désigné accepte ou refuse depuis son espace. L’acceptation consigne son serment à la Grande Charte. Un retrait motivé est possible avant l’ouverture des scrutins.

L’Empereur ouvre les deux confirmations après acceptation du Chancelier ou du Grand Argentier. Chaque Chambre emploie son collège et son bulletin d’Aura, avec le quorum et la majorité du barème de recette déjà utilisé par les deux Chambres. Une Chambre seule ne permet aucune prise de charge. Le dossier rejeté libère l’office. Pour les trois autres fonctions, le titulaire peut prendre sa charge après le serment. Une démission motivée met fin à l’acte. Le registre conserve les versions et l’historique.

La prise de charge du Chancelier raccorde le mandat de chancellerie existant. Les autres charges figurent dans le registre. Aucun siège, budget ou droit d’administration n’est créé. Les conditions de suppléance et de révocation des offices confirmés suivent la procédure prévue par la Charte.


## Désignation des Commissaires en recette

Un ministre en exercice propose un candidat actif, une Maison reconnue, une mission, un portefeuille référent et des dates facultatives. L’affectation à la propre Maison du candidat ou à une Maison dont il porte le titre est refusée. Le candidat consent ou refuse depuis son espace.

La règle de recette demande l’accord de deux ministres distincts, dont le référent, et la levée de toute opposition d’un ministre encore en exercice. Le candidat ne signe pas sa propre désignation. Les signatures sont rattachées à leurs mandats ministériels et revérifiées à la publication. Le seuil ou le scrutin interne du Conseil reste soumis à homologation en cas de désaccord persistant.

Le Chancelier consigne et publie l’acte. Le registre conserve le mandat ministériel du référent qui a signé. Le titulaire, le Lord et les conseillers de la Maison reçoivent une missive. La Maison voit le mandat dans la Salle du Conseil et peut déposer une demande de réexamen, que la Chancellerie peut instruire et clore. Cette demande ne suspend pas l’acte. La date d’effet et le dernier jour éventuel suivent le calendrier de Bruxelles. Un seul acte publié et non clos réserve l’affectation d’une Maison, y compris pour une prise d’effet future. La démission, l’échéance ou le constat d’un décès reconnu libèrent le poste.

Ce lot donne un mandat de représentation administrative. Les délégations fiscales et l’affectation de la Garde relèvent des circuits du Grand Argentier et du Maréchal. Le mandat n’ouvre aucun accès à la trésorerie ni au commandement.

## Fiscalité impériale et Garde en recette

Le Grand Argentier délègue à un Commissaire en exercice le contrôle d’une loi fiscale impériale publiée pour sa Maison d’affectation. Le Commissaire voit l’assiette, le montant dû, les versements réels au Trésor et le solde de chaque écriture du périmètre. Il consigne ses constats sur ces écritures. Le Grand Argentier peut retirer la délégation et retrouver les constats. Le calcul et le paiement restent ceux du cycle économique, avec les identifiants du grand livre et le compte existant `imperium:trésor`.

La Garde possède une réserve impériale en dépôt. En Régie, l’inscription d’une autorisation d’escorte exige une loi approuvée par les deux Chambres, avec une clause nommant la légion, son commandant et son plafond de crédits. Le Maréchal affecte une légion de un à trois cohortes à un Commissaire en exercice pour le cycle ouvert. Le Trésor règle un crédit et une unité de vivres par cohorte au dépôt. L’affectation prend fin au rappel, à la fin du cycle ou à la perte de disponibilité du mandat, du commandement ou de la légion financée. La trace d’entretien et le mandat d’escorte restent consultables après un rappel.

Ce circuit couvre le palier G1, pour les escortes RP. La réserve démarre vide. Les affectations stratégiques G2 et G3 demandent encore une dotation impériale autorisée et un raccordement aux actes exécutoires et au moteur d’ordres.
