# Fonctions et permissions des Maisons

Audit du 22 décembre 2026 · Outreciel · lots 1 à 6

Référence de départ [3f47c00, après la PR 201](https://github.com/gkerckhofs-a11y/outremondes/commit/3f47c003b4c59dfd8cc5271a061e7c2cfaf73204). Les liens relatifs renvoient au code avec les changements des six lots. L’audit porte sur les règles applicables dans le jeu, les formulaires et les contrôles côté serveur. Les essais utilisent deux Maisons fictives. Aucun recensement des joueurs ni des sièges réellement vacants en production.

## Comment confier des responsabilités

Dans **Ma Maison → Administration → Gouvernement**, ouvrir la fonction souhaitée. Dans **Nominations**, choisir un membre actif, cocher une ou plusieurs fonctions et confirmer la nomination ou le retrait. Une case laissée vide ne change aucun droit. Les distinctions restent des titres honorifiques.

**Fonctions de service** permet de confier une mission par membre dans le Registre. Plusieurs membres peuvent remplir la même fonction. Cette responsabilité ne donne aucun droit de signature. Pour le commandement ou la représentation diplomatique, choisir la formation ou ouvrir la lettre de créance du candidat, puis confirmer dans le bureau compétent. **Finances** distingue l’intendance, la fiscalité et les versements plafonnés.

| Groupe | Mandat | Ce que la personne peut faire | Limite importante |
|---|---|---|---|
| Accueil et lignage | Recruteur | Examiner les candidatures, inviter des joueurs | Seul le titulaire peut proposer un mandat avec une invitation |
| Accueil et lignage | Héraut | Intervenir dans les dossiers de noblesse et de filiation de la Maison | Les validations réservées à la Régie le restent |
| Conseil et hommages | Conseiller | Convoquer le Conseil, délivrer des lettres de créance, proposer un serment, consulter les comptes | Ni gestion du trésor ni signature automatique d’un traité |
| Conseil et hommages | Mandataire des hommages | Instruire les hommages de fondation et proposer des serments | Seul le titulaire peut déléguer ce mandat depuis la Maison |
| Finances | Intendant | Gérer le trésor, les stocks et les opérations économiques | Vendre pour la Maison requiert aussi Négoce. Les délégations fiscales et de redistribution restent distinctes |

Le titulaire et l’administrateur peuvent utiliser ce formulaire. La Régie conserve ses propres commandes. Les cinq mandats peuvent être répartis entre plusieurs personnes. Les trois groupes servent au classement. Aucun groupe ne donne de droit par lui-même.

Sources · [décisions](../lib/house-admin-v54.ts), [formulaire](../ui/house-admin-v54.tsx), [recrutement](../lib/recruit.ts), [activation](../lib/characters.ts), [fondation](../lib/founding.ts), [serments](../lib/feudal-dossiers.ts), [noblesse](../lib/nobility.ts), [lignage](../lib/genealogy.ts), [comptes](../lib/economy-ledger.ts).

## Qui dirige et qui peut déléguer ?

- **Titulaire** — Le titre en cours et l’appartenance active à la Maison sont déterminants. Le rang de noblesse et le métier ne remplacent pas le titre. L’actualisation féodale accorde le recrutement et les hommages aux titulaires actifs. Le formulaire local ne permet pas de retirer leurs mandats. L’exclusion d’un membre et la rupture directe d’allégeance restent réservées au titulaire dans le régime correspondant.
- **Administrateur** — Régie → Inscrits → Mandats de Maison. Une seule désignation explicite à la fois par Maison. Le fondateur actif d’une Maison reconnue qui en détient le titre bénéficie aussi de l’administration. Ce droit calculé peut donc coexister avec l’administrateur désigné.
- **Droits hérités** — Les cinq mandats internes, la fiscalité, la signature des lettres de course et, dans les six Maisons fondatrices, le casting. Les autres contrôles restent applicables, notamment le métier d’Argentier pour exercer la délégation fiscale. L’administrateur peut exercer les hommages sans pouvoir les déléguer. Il ne devient pas titulaire.
- **Gestion courante** — Le titulaire et l’administrateur gèrent l’ouverture des candidatures, les rappels, les distinctions et le registre interne. Ils peuvent confier des missions et intervenir dans les geôles selon l’état du dossier. Un membre peut clôturer sa mission accomplie. Le registre contient déjà un organigramme.
- **Casting** — La Régie peut désigner un responsable distinct dans une Maison fondatrice. Le casting local exige la phase adéquate. Les personnages ducaux, impériaux et réservés restent du ressort de la Régie.

Sources · [héritage](../lib/house-mandates.ts), [titre et rang](../lib/feudal-v54.ts), [Régie](../lib/registered-accounts.ts), [casting](../lib/casting-reservations.ts), [registre](../lib/house-board.ts), [organigramme](../ui/house-board.tsx), [geôles](../lib/ransoms.ts).

## Charges et missions qui conservent leur propre procédure

| Fonction | Qui décide et où | Portée et conditions |
|---|---|---|
| Argentier fiscal | Titulaire → Fiscalité → Mandat fiscal | Argentier de la Maison. Le formulaire dépend des candidats disponibles. [Fiscalité](../lib/feudal-tax.ts) |
| Argentier chargé de la redistribution | Titulaire → Cabinet de l’Argentier → Mandats de redistribution | Argentier actif, plafond de crédits par cycle et motif. [Redistribution](../lib/individual-distribution.ts) |
| Général ou Amiral et suppléant | Titulaire → Salle de guerre → État-major | Formation terrestre ou orbitale, cycle ouvert et autorisation militaire active. Chaque officier doit être actif dans la Maison et avoir Commandement. Titulaire de la charge et suppléant distincts. [Commandement](../lib/war-command.ts), [flottilles](../ui/orbital.tsx) |
| Représentant diplomatique | Titulaire ou conseiller → Conseil → Diplomatie → Lettres de créance | Membre actif avec Contrats ou Protocole, objet et Maison désignée, de 1 à 365 jours. [Créances](../lib/diplomatic-credentials.ts) |
| Signataire du Conseil | Mandataire désigné pour le texte soumis au scrutin | Signature dans le délai du mandat, après décision du Conseil. [Politique](../lib/politics.ts) |
| Représentant à la Chambre des Lords | Régie politique → Représentation des chambres, et actualisation des rangs | Les six sièges d’origine sont préservés. Un rang de Comte électeur ou de Duc ouvre un siège. Le titulaire actif peut occuper le siège vacant à l’actualisation, sauf s’il représente déjà un autre siège. [Rangs](../lib/feudal-v54.ts) et [Chambres](../lib/politics.ts) |
| Signature d’une lettre de course | Titulaire ou bénéficiaire du droit de lettre de course | L’administration inclut ce droit. Aucun sixième mandat local à créer. [Corsaires](../lib/corsairs.ts) |

Le titre reste requis pour signer les [pactes d’assistance entre Maisons](../lib/house-assistance.ts), les [revendications territoriales](../lib/collective-claims.ts) et décider du [transit orbital](../lib/war-orbit.ts). Les primes militaires suivent leur propre circuit de [validation](../lib/war-rewards.ts). Une nomination militaire en cours doit être retirée avant l’exclusion du membre.

### Préparer un acte et le signer

Les [compétences](../lib/house-act-rules.ts) ouvrent la préparation. Les [droits du signataire](../lib/house-acts.ts) sont revérifiés lors du traitement.

| Acte | Compétence pour préparer | Autorité pour valider |
|---|---|---|
| Construction | Gestion ou Ingénierie | Titulaire ou Intendant |
| Convoi | Logistique | Titulaire ou Intendant |
| Budget | Gestion ou Comptes | Titulaire ou Intendant |
| Vente | Négoce | Titulaire ou Intendant avec Négoce dans les deux cas |
| Alliance | Contrats ou Protocole | Titulaire ou Conseiller pour engager la procédure du Conseil |

Une profession, une distinction, une fonction de guilde ou une responsabilité d’expédition ne créent pas un mandat permanent de Maison. Le [Cabinet de l’Argentier](../lib/argentier.ts) peut être accessible sans droit d’engager les fonds.

## Contrôles de cohérence entre les écrans

| Chevauchement | Décision |
|---|---|
| Conseil et hommages peuvent proposer un serment | Conserver une seule entrée pour le dossier féodal. Le traitement de l’hommage d’une Maison en fondation reste soumis à son droit spécifique. |
| Conseiller et Intendant peuvent consulter les comptes | L’intendance suffit pour la lecture et la gestion. Accorder aussi le Conseil uniquement pour ses pouvoirs politiques. |
| Administration et mandats directs peuvent se cumuler | Examiner les deux sources avant de conclure à une révocation complète. Le casting dépend aussi de la Maison et de la phase. |
| Recrutement, Régie et Administration peuvent confier un mandat | La proposition d’invitation reste individuelle. L’activation recontrôle son émetteur et le métier proposé. La Régie conserve les procédures réservées. |
| Registre, annuaire et Administration présentent les membres | Garder le registre pour la structure interne, l’annuaire pour contacter un membre et les mandats pour agir. Le registre ne recense pas toutes les délégations spécialisées. |

Lors d’une exclusion, le titulaire doit d’abord retirer les commandements militaires en cours. L’exclusion supprime les mandats directs et distinctions internes, révoque les invitations inutilisées de l’émetteur, libère son éventuel siège politique de Maison, clôt sa fonction de service, retire sa délégation de versement et révoque ses lettres de créance encore valables pour cette Maison. Le personnage et ses biens sont conservés. Le simple retrait de l’intendance laisse les délégations spécialisées en place.

Sources · [décisions de Maison](../lib/house-admin-v54.ts), [redistribution](../lib/individual-distribution.ts), [registre](../ui/house-board.tsx), [annuaire](../ui/house-palace.tsx).

## Doublons et suites à donner

1. **Corrigé** — L’annuaire des membres ne reprenait que quatre mandats et affichait des identifiants internes. Il reprend les cinq mêmes fonctions que l’Administration, Héraut compris. Le registre interne reste le point de départ de l’organigramme.
2. **Corrigé** — Les mandats directs et les distinctions étaient affichés ensemble. Les droits hérités sont expliqués à part. Les nouvelles attributions locales à un administrateur déjà couvert sont bloquées. Un ancien mandat direct peut survivre au retrait de l’administration. Le retirer explicitement si nécessaire.
3. **Corrigé** — Une décision groupée utilise les mêmes mandats, en une transaction, avec un événement par fonction modifiée et une notification récapitulative. Le formulaire individuel antérieur reste accepté. Une sélection interdite est rejetée en entier. Aucune migration des droits existants.
4. **Gouvernement** — L’organigramme renvoie aux nominations. Les mandats directs et les droits hérités sont distingués. Les procédures militaires et diplomatiques restent séparées.
5. **Régie** — Les formulaires de Maison renvoient à Inscrits. Vérifier les mandats directs qui resteront après le retrait de l’administration. Une attribution héritée ne se retire pas individuellement.
6. **[Journal des décisions](../lib/house-decisions.ts)** — Le filtre Nominations et retraits affiche les 60 derniers événements correspondants de la Maison. Seul le titulaire y voit les changements de commandement. Les motifs privés de Régie, les plafonds et les instructions diplomatiques ne sont pas repris. Les anciens événements sans bénéficiaire identifiable restent limités aux informations disponibles. Les noms sont ceux des fiches accessibles au moment de la consultation.

[Recette des révocations et de la confidentialité](../tests/house-decisions.test.ts) · [parcours mobile](../scripts/recette-mobile-maison.ts)

[Tests des sélections et permissions](../tests/house-mandates.test.ts) · [tests du registre](../tests/house-board.test.ts) · [tests de l’héritage](../tests/casting-reservations.test.ts) · [tests des mandats en Régie](../tests/registered-accounts.test.ts).
