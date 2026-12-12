# V5.5 — Ballet des Lames (brouillon de recette)

État actuel : métiers, progression, armes et douze bottes validés le 12 décembre 2026 ; mises d’Aura et mécénat validés. Les six illustrations ont été retrouvées et intégrées avec leurs miniatures. La recette complète des mises d’Aura est réussie (run 48984449927) ; la recette finale de l’intégration graphique doit être vérifiée.

## Historique de la préparation

Socle retrouvé : les six écoles, leurs Maisons, planètes et philosophies ; Duelliste de cour, Lame libre ; Apprenti, Compagnon, Maître, Fondateur ; figures dansées, douze bottes avancées et mises d’Aura envisagées.

Les textes immersifs et les répartitions de compétences sont de nouvelles propositions à relire, non la transcription prétendue d'un document validé. Les armes exactes, le barème des bottes avancées et les mises d’Aura n'ont pas été retrouvés dans les échanges accessibles. Les douze emplacements sont réservés et inactifs. Aucun effet spécial, coût, gain ou débit n'est inventé. Conserver les règles de sécurité, d'équipement, de consentement et de chevalerie existantes.

L'iconographie de référence est provisoire. Trois illustrations originales (Gué d’Alren, Six Mesures, Capitaines) sont préparées séparément en WebP. Les trois premières images restent à retrouver. Ne pas publier ce brouillon avant revue, intégration des illustrations, validation des règles manquantes et recette complète.

## Implémentation de recette

- Migration additive 133 : dossiers de progression et duels, sans réinitialisation. Tables incluses dans les sauvegardes.
- Carrière → Formation : six écoles, prochain rang, demande de fondation après maîtrise, invitations, consentement et retrait.
- Régie → Greffe des professions : décisions motivées et indépendantes, attestation du cadre GN, constat du résultat.
- Aucun débit ni gain d’Aura, aucun changement de titre, d’équipement ou de droit de combat. Les douze emplacements avancés restent inactifs.
- Tests : catalogue, métiers et wiki, progression, refus, permissions, consentement, confidentialité et retrait.

## Illustrations

Les six scènes du Ballet des Lames ont été retrouvées dans les illustrations précédemment créées pour Outreciel. Varka et Deux Clefs proviennent du premier lot de six scènes ; le Cercle d’Argent utilise la dernière variante de l’académie céleste. Gué d’Alren, Six Mesures et Capitaines proviennent du ZIP préparé et vérifié précédemment. Aucun nouveau visuel n'a été généré. Les formats portrait et paysage sont conservés sans recadrage des originaux. Les douze WebP (six images et six miniatures) sont intégrés dans `public/art/escrime/`, référencés dans `data/escrime-art.json` et contrôlés par les empreintes Git et les dimensions de `data/escrime-art-assets.json`. Les fichiers sources récupérés et les copies optimisées sont archivés dans le dossier privé Drive Outreciel/Développement/PR81 - Illustrations. Les écoles historiques ont chacune leur propre scène dans les fiches et le Livre des Lames. Les scènes sont des interprétations artistiques et non des règles d'équipement. Le script d’import reste utilisable et tient à jour le manifeste. La recette vérifie les douze fichiers et les six chapitres publics sur mobile.

## Ordre de publication et recette

La branche intègre la publication du casting et des premiers pas. La migration 131 appartient au casting ; 132 est réservée au Livre des Six Sceaux (PR 83). La PR 83 a été fusionnée avant 81 et son lot est intégré à cette branche ; la migration 133 suit les migrations 131 et 132. Correction du type de l'appel closeTestPool dans le test dédié. La recette complète reste obligatoire. Aucune action sur la production.

## Validation du 12 décembre 2026 — métiers et progression
La répartition des deux métiers est validée. Apprenti : Escrime et admission par un maître. Compagnon : deux réalisations distinctes attestées, un avis de maître. Maître : trois réalisations nouvelles attestées, dont une transmission de savoir, deux avis indépendants de maîtres distincts. Fondateur : maîtrise reconnue et projet examiné par la Régie.
Le registre ne permet pas de réutiliser une réalisation déjà affectée à un grade reconnu. Les attestations comportent une référence, une nature, une preuve et une décision motivée. Les avis exigent une déclaration d'indépendance ; le candidat ne peut s'auto-évaluer. Une réalisation refusée reste au registre ; un dossier de grade refusé peut être représenté avec des preuves attestées non consommées. Ces modalités techniques sont des choix d'implémentation.
Les maîtres/fondateurs admissibles sont actifs, distincts du candidat, possèdent Escrime et sont reconnus dans l'école concernée. La Régie atteste les réalisations si aucun maître n'est admissible. Pour les grades, elle intervient si le nombre de maîtres admissibles est insuffisant, après les avis favorables des maîtres disponibles ; avec aucun maître, elle amorce le parcours sans fabriquer de faux avis de pairs. La fondation est toujours examinée par la Régie. Un refus clôt le dossier sans sanction automatique. Aucun barème avancé ni mise d'Aura n'est activé.

## Validation du 12 décembre 2026 — armes et déblocage des bottes

- Varka : Sabre militaire droit ; Discipline et maîtrise.
- Cercle d’Argent : Rapière ; Élégance et harmonie.
- Deux Clefs : Rapière et main-gauche ; Ruse et dualité.
- Gué d’Alren : Épée droite à garde enveloppante ; Défense et loyauté.
- Six Mesures : Deux lames fines ; Précision et coordination.
- Capitaines : Sabre de bord ; Audace et improvisation.

Une première botte accessible au Compagnon, une seconde au Maître : principe validé. Le rang ouvre l'accès futur à la botte, pas un effet encore inédit. Le choix technique retient les indices de grade 1 et 2 du registre. Les écoles fondées en jeu n'obtiennent pas de nouvelles bottes par création automatique ; leur référentiel devra être reconnu. Les illustrations ne constituent ni une règle d'équipement, ni une homologation GN. Les effets, limites et mises d'Aura restent à décider.

## Validation du 12 décembre 2026 — douze bottes avancées
Les effets, le déblocage par rang et la compétence Bottes d’escrime, le choix d'une seule botte par participant et par duel, l'usage unique, l'absence de cumul, de chaîne de contre-bottes et de coût d'Aura sont validés. Les effets sont des règles de comptage fictionnel : aucun geste technique supplémentaire n'est requis. L'arbitre indépendant applique la règle pendant une rencontre autorisée ; le registre fixe le choix à la proposition/acceptation, puis conserve au constat l'usage annoncé (y compris s'il a été neutralisé). Ce choix est scellé et visible par les deux duellistes une fois l'acceptation donnée. Aucun score n'est calculé en direct par l'application. Les précisions d'arbitrage portent sur la validation d'un échange avant son résultat définitif, la limite d'intégrité et l'annonce sans contact. Les mises d'Aura ne sont pas activées. La migration de recette est corrigée : authorization_note remplace le mot réservé SQL authorization, sans modification de production. Le test du nombre de chapitres est adapté aux deux ajouts.

## Validation — mises et mécénat
Mise égale facultative 0–3 Aura, réservée des deux côtés à l’acceptation, versement de la mise perdante au vainqueur, restitution en cas de nul ou d’annulation. La dotation de mécène validée est implémentée comme une contribution à un duel (y compris une finale de tournoi), sans moteur de compétition à plusieurs tours. Limite de recette choisie : 1–3 Aura par mécène, un seul mécène tiers, accord séparé, possibilité de cumul avec les mises. Le retrait de dotation avant autorisation annule les termes convenus et libère les réserves. Tous les transferts utilisent le journal immuable et les réservations existantes ; jamais de création d’Aura. Le règlement est atomique avec le résultat. Le décès reconnu annule les duels ouverts et libère les mises des autres. Une annulation indépendante en Régie permet de débloquer un dossier même si un compte est indisponible. Les plafonds, l’annulation du dossier doté et la limitation à un mécène sont des choix de première recette.

Recette dédiée : double réservation atomique, insuffisance de solde, exclusion des tiers, accord du mécène, résultat unique, nul, retrait, refus, dotation seule, décès et conservation du journal économique.
