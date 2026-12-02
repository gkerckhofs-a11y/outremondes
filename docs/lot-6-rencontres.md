# Lot 6 · Saison mondaine et rencontres grandeur nature

Campagne d’essai privée des Complaintes d’Outreciel. Version du 2 décembre 2026.

## Essayer le bal

Dans le terminal, ouvrir **Ma Saison mondaine**, puis **Préparer une rencontre**. Choisir le format, écrire le carton, indiquer les heures de Bruxelles et qui peut répondre. La localité et les frais peuvent figurer sur le carton. L’adresse exacte et le contact deviennent accessibles au participant après acceptation. Un changement important du carton redemande une confirmation. La jauge compte les places invitées. Une personne en attente doit accepter la place qui se libère.

L’hôte relit le brouillon, publie et envoie ses cartons. **Programme et carnet** permet d’adapter les séquences du modèle, d’attribuer des places et d’imprimer. **Mes préférences de rendez-vous** permet à un invité confirmé de figurer dans le carnet. L’entretien devient confirmé quand son interlocuteur l’accepte. L’hôte peut consulter les places de table correspondant à sa fonction. Seuls les interlocuteurs lisent le sujet d’un entretien.

Le bal, le conseil, le mariage, les funérailles, le banquet, le salon littéraire, l’audience, la visite de courtoisie, l’investiture et la réception des débutants possèdent chacun leur programme de départ. Le Jardin des Arts, le marché, le colloque, l’école de maître, l’enquête et le format libre complètent ces modèles. La feuille de cérémonie transcrit le programme de la réception. Le registre de la noblesse, les votes, les actes familiaux et les contrats conservent leurs procédures.

## Préparer une enquête

Dans **Indices**, l’hôte écrit la situation, la question, le dénouement et une manière de participer par écrit. Chaque indice peut porter jusqu’à trois notes réservées aux compétences du Livre des Métiers. Une carte de rôle secondaire ou d’identité masquée propose un nom de scène et une indication privée. L’interprète choisit personnellement de la prendre ou de la rendre. L’hôte choisit l’ouverture anticipée et la faculté de transmettre une lecture par missive. Une révision conserve le code court, crée une nouvelle édition et conserve les preuves des éditions antérieures.

| Support | Préparation et lecture |
| --- | --- |
| A · Indice local | L’atelier rédige le texte commun et les lectures réservées. Le partage individuel exige une compétence détenue, un destinataire inscrit et le droit de consulter le support. |
| B · Modèle reconnu | Le greffe des professions confie un modèle à un hôte. L’instance reprend le texte signé. Une analyse approfondie engage le créneau personnel du lot 5. |
| C · Objet du registre | La régie rattache un cartel à un objet de chapitre existant. La garde continue à se transmettre dans le registre du chapitre. |

**Imprimer les indices communs** produit des cartes avec le titre, le texte commun, le QR, le code court, la rencontre et l’édition. Chaque joueur peut imprimer sa fiche de lecture personnelle. La papeterie propose aussi le carton, le programme, le carnet personnel, les cartes de visite, les marque-places annoncés et la feuille de cérémonie.

Le téléphone peut ouvrir le QR avec son appareil photo ou lire une photo dans le carnet. La lecture de l’image s’effectue sur l’appareil. Les dix caractères imprimés ouvrent le même support. L’invitation, la compétence détenue, la version et la période de lecture sont vérifiées côté serveur. Un tiers reçoit un message générique.

## Conduire une mission de table

1. Dans **Régie des rencontres**, le greffe prépare un modèle avec son brief, sa preuve attendue et sa diffusion. Il peut annoncer un constat simple, la transmission d’une piste privée déjà préparée ou un effet borné sur le plateau stratégique.
2. L’hôte propose la mission. Le participant choisit de l’accepter ou de se retirer. Le greffe désigne un référent indépendant parmi les invités confirmés et fixe le cycle de validité. Une révision du contenu rouvre la demande et le consentement.
3. Le référent ouvre la mission pendant la rencontre. Pour un exercice de table, la régie prépare une phase, un objectif symbolique et un critère observable. Les arbitres consignent séparément leurs observations. Une décision motivée du greffe fixe le résultat de l’objectif et garde la trace des corrections.
4. Si le jeu s’interrompt, le signal oral vaut immédiatement. Le bouton **Suspendre le jeu** suspend les phases ouvertes. Après une reprise autorisée par la régie, le référent rouvre sa phase. Le signalement confidentiel dispose d’un dossier distinct.
5. Le référent dépose le rapport. La régie vérifie la preuve. Une double soumission de la même décision enregistre un seul résultat. Un point stratégique vise le groupe principal sur le lieu et au cycle annoncés. Une neutralisation de fortification est limitée au même assaut. Une rectification garde le motif et la preuve antérieure. Le greffe peut retirer l’effet du plateau avant le gel ou signaler une connaissance pour réexamen. Le plateau gelé n’accepte plus d’effet pour ce cycle.
6. La carte volontaire de scène écrite prévoit une alternative, une échéance et un retrait libre. Une intervention fictive sur carte emploie la compétence reconnue du joueur. Le référent confirme la remise en jeu entre les phases.

### Papier et reprise réseau

Préparer les planches communes et les fiches personnelles avant la rencontre. Un joueur sans téléphone peut participer avec ces feuilles. Pour un constat officiel, noter la référence de la mission, la date et l’heure de Bruxelles, la référence papier et les faits observés. Au retour du réseau, le référent ouvre **Transcrire un constat papier** et le dépose au greffe. Un rapport reste en attente jusqu’à vérification. La transcription est admise après la rencontre pour un fait observé pendant la validité de la mission, jusqu’à la fin du cycle ouvert. Les résultats contestés et les phases restées ouvertes demandent un rapprochement.

## Reproduire la recette

Depuis la branche du lot 6, avec les dépendances du projet installées et Chromium Playwright disponible.

```sh
npm run typecheck
npm test
npm run build
npm run test:rencontres
```

Pour une visite privée, lancer `npm run essai:rencontres` après la construction. Le terminal indique l’adresse locale et les accès temporaires de l’hôte, du lecteur, du référent et de la régie. La campagne et ses comptes sont supprimés à la fermeture de cette visite.

| Vérification | Preuves reproductibles |
| --- | --- |
| Navigation mobile et ordinateur | Le scénario navigateur passe par le terminal et la Saison mondaine, crée un bal, invite, consulte et clôture. Il exerce aussi la mission jusqu’à la reconnaissance. |
| Lecture et confidentialité | Le navigateur génère un PDF A4, relit la photo du QR, saisit le code court, compare les réponses d’un invité et d’un tiers et conserve la destination après connexion. |
| Transaction et reprise | Les essais PostgreSQL couvrent la dernière place simultanée, les refus, la reprise d’une même requête, les mandats, le retrait d’une lecture, le gel, les décisions contradictoires et la restauration dans une autre base. |
| Continuité des lots précédents | Les suites générales, terrestres et professionnelles s’exécutent sur des campagnes isolées. La simulation des professions couvre cent Maisons et vingt-six cycles. |

[Suivi des 94 cas du cahier](recette-lot-6/suivi-des-cas.md) · [Scénario navigateur](../scripts/recette-rencontres.ts) · [Tests PostgreSQL](../tests/rencontres.test.ts) · [Captures de la recette](recette-lot-6)

## Réception en conditions réelles

Le pilote ouvre les rencontres sociales, les intrigues et les exercices arbitrés sur cartes. Une session avec des joueurs sur place reste à réaliser, notamment avec un téléphone personnel, un tirage sur imprimante, une personne sans smartphone et le papier réellement repris au greffe. Les activités physiques et leurs éventuelles habilitations de site restent fermées. La revue des 94 cas du cahier avec l’organisation reste distincte des contrôles automatisés de cette branche.

Source de réalisation · Le Ludificateur, *Lot 6 — Rencontres grandeur nature et régie mobile*, cahier des charges V0.1 du 30 novembre 2026, terminologie du 1er décembre. [Cahier des charges](https://docs.google.com/document/d/1wOvcC-hQXYp8ics1YJkfE8fubV-wQyrhBcT3JlosiX8/edit?usp=drivesdk)
