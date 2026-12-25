# Outreciel — procédure d'effacement et protection des joueurs

Révision de recette du 23 décembre 2026. Destinée à la Régie habilitée et au responsable du traitement, pas à publier comme une certification de conformité.

## 1. Réception et délai

Le joueur ouvre Mon compte → Demander la suppression de mon compte et de mes données, ou https://outreciel.be/aide?vue=donnees#retour sans session. Les deux formulaires réutilisent l'assistance privée. Une demande crée un dossier dans Régie → Demandes d'effacement. Les demandes antérieures ayant exactement le même objet sont reprises à la migration. Ce lien de production doit encore être vérifié après déploiement.

Le lien privé de suivi est remis après la demande authentifiée, ou par courriel pour la demande publique ; il reste utilisable sans compte après l'effacement. Inviter le joueur à le conserver. Le dossier minimal conserve un état, des dates et un identifiant aléatoire, pas l'identité ni le texte de la demande après effacement. Le lien de réception public n'est pas, à lui seul, une demande authentifiée. La Régie doit vérifier l'identité et l'intention par un canal fiable, sans demander un mot de passe ni une pièce d'identité systématiquement.

Le responsable du traitement traite la demande sans retard injustifié et répond dans le délai prévu par le RGPD, en tenant compte des exceptions et des prolongations justifiées. En cas de demande douteuse, vérifier l'identité de façon proportionnée et ne pas fermer le compte. La simple suspension est insuffisante.

## 2. Parcours Régie

1. **Demandée** : lire la demande privée, confirmer l'identité avec le demandeur, contrôler les doublons. Classer sans effet si la demande est retirée ou non vérifiée. Aucune action automatique ne découle d'une adresse saisie dans le formulaire public.
2. **Vérifiée** : lier le compte exact. Un compte de Régie ou NPC est exclu du circuit joueur et nécessite une procédure spécifique avec retrait des mandats administratifs. Aucun accès n'est encore coupé.
3. **Accès fermé** : confirmation distincte. Révoquer les sessions et jetons, suspendre les accès. Les anciens boutons de restauration ne peuvent plus réactiver ce compte. Ne pas présenter cette étape comme une suppression ; ne modifier ni titres ni actes de Maison.
4. **Inventaire et traitement** : afficher les relations directes non vides (y compris les cascades). Examiner les références indirectes, les textes libres et JSON, les médias et versions, les données des prestataires et les sauvegardes. Vérifier les données réellement nécessaires, avec une justification précise pour toute conservation. La purge contrôlée ne s'exécute qu'après ces confirmations.
5. **Traitée** : la transaction a physiquement supprimé le compte et ses données privées prises en charge ; le lien de suivi confirme l'état. En cas de référence restante ou de contrainte inconnue la transaction entière de purge est annulée. Le dossier reste « accès fermé » ; pas de clôture fictive ni de suppression silencieuse de données collectives.

Le traitement automatique prend en charge les sessions, jetons, préférences et repères, notifications personnelles, dossiers d'assistance, blocages, traces techniques d'authentification sélectionnées, inscriptions autorisées, invitations non utilisées ciblées, versions personnelles de fiche, siège et fiche lorsqu'aucune référence sensible ne subsiste. Les relations inconnues et les cascades indirectes non revues sont bloquantes. Les confirmations humaines ne déduisent pas automatiquement qu'une donnée est anonyme.

## 3. Dossiers complexes : responsabilité et maintien du jeu

Un titulaire, un personnage canonique, un acteur d'un vote ou d'une écriture comptable, un émetteur de missives, un auteur d'édition ou une personne impliquée dans un contrat ou une rencontre peut encore avoir des dépendances après fermeture. Ce n'est pas un échec de protection ; l'automatisation refuse de détruire ou de réécrire en masse ces éléments. Il faut traiter le dossier au cas par cas :

- exporter **uniquement un inventaire de nombres** et les identifiants strictement nécessaires dans un espace d'administration protégé ; ne jamais exporter les joueurs en clair vers GitHub ;
- sauvegarder la version en cours selon la politique de sécurité, utiliser une copie isolée pour préparer les corrections, contrôler les actifs, les titres et les actes avant/après ;
- dénouer ou transmettre les mandats, missions, contrats et obligations en cours via les outils existants, selon les règles de jeu et les droits des autres personnes ;
- examiner séparément les données privées et les contenus publics. Ne garder un fait fictionnel que s'il ne permet plus raisonnablement d'identifier le joueur ; une identité pseudonyme ou une simple suppression de l'adresse n'est pas automatiquement une anonymisation. Retirer les textes et fichiers inutiles ; dissocier les contributions qui doivent subsister pour une raison précise. Les écritures et preuves collectives ne doivent pas être arbitrairement effacées ou attribuées à un autre joueur ;
- établir une correction technique ciblée et testée pour chaque référence résiduelle ; aucune commande de cascade générique, désactivation des contraintes ou modification manuelle directe en production sans sauvegarde, recette et autorisation. La régie peut relancer le traitement après ces corrections ;
- si des données doivent effectivement être conservées pour des raisons légales, de défense des droits ou de sécurité, documenter la base, la durée, la restriction d'accès et le réexamen. Informer le demandeur. Ne pas cocher « traitée » dans l'application tant que le compte existe. Une procédure spécifique est nécessaire si une référence légitime doit survivre à la suppression du compte.

La procédure est opérationnelle pour comptes simples et membres ordinaires sans obligations sensibles. Elle ne prétend pas résoudre automatiquement toute situation complexe : les liens de jeu sont nombreux et l'arbitrage doit être validé par le responsable du traitement. Le bouton refuse de finaliser un tel cas au lieu de déclarer faussement la conformité.

## 4. Prestataires et restauration

Vérifier, selon la configuration réellement active, la messagerie et ses copies, Firebase (liaisons Google de régie, journaux d'hébergement et services effectivement utilisés), Neon/stockage PostgreSQL, médias, envois et services Oracle/IA. Réexaminer la conservation des données après l'effacement et les éventuelles exceptions ; ne pas prétendre supprimer les comptes Google personnels des utilisateurs.

Tenir séparément des sauvegardes un journal d'effacement chiffré et à accès restreint, limité aux identifiants techniques nécessaires pour rejouer l'effacement et à l'échéance des copies résiduelles. Définir les durées réelles avec le responsable de traitement, protéger les sauvegardes jusqu'à leur expiration, supprimer le journal quand il n'est plus nécessaire. Sur toute restauration de production, bloquer l'accès du public, rapprocher les demandes déjà traitées depuis la date de la copie, appliquer à nouveau les effacements sur une copie de recette, vérifier l'absence de réactivation avant bascule. Le programme de restauration exige explicitement la confirmation `OUTRECIEL_RESTORE_ERASURE_REVIEW=confirmed` pour une base de production ; cette barrière ne remplace ni le journal ni le contrôle. Ne jamais utiliser une base de production pour la recette.

## 5. Modération et droits

L'aide privée et les signalements politiques restent les files existantes. L'accès à la protection personnelle ne dépend ni d'un mandat, ni d'une compétence, ni de la captivité ou des points de vie. Un signalement n'est jamais une décision automatique et ne rend pas le contenu public.

- Conseil/HRP/Agora/Sans Maison/débats et missives : signaler, bloquer, modérer par la Régie ; les fiches incomplètes peuvent agir dans les espaces auxquels elles ont accès.
- Profils, portraits et publications de bibliothèque/Gazette : signaler ; contacts publics ou signatures éditoriales masquées. Les signatures pseudonymes ne dévoilent jamais l'identifiant de compte dans les formulaires.
- Livre des rumeurs et auberges : masquage de signatures séparé des contacts ordinaires afin de préserver les couvertures ; signalement contextuel. Les espaces locaux restent soumis aux droits d'accès (présence, mot de passe de salle).
- Registre de Maison : signaler, bloquer une contribution ou proposition personnelle, masquer le texte sans changer la mission, le vote, l'affectation ou la décision.
- Gazette commerciale, Gazette des curiosités, réceptions et Révélations : protection et signalement contextualisés selon leur visibilité. Rencontres : signalements des informations pratiques et messages ; ne pas empêcher l'accès aux consignes de sécurité du jeu.
- La Régie peut examiner le texte signalé dans la file et le retirer pour les contenus pris en charge, après confirmation et contrôle des mandats « support » et « modération ». Pour les profils, images isolées, missions et objectifs officiels de Maison, documents spécialisés, révélations ou rencontres, utiliser les moyens éditoriaux ou de régie correspondants. Les preuves et journaux doivent rester à accès restreint et être réexaminés.

Le blocage est personnel, ne change pas les droits de Maison et ne rend pas les actes officiels irréalisables. Les interactions métier et commerciales conservent leurs contrôles existants. La modération doit être réellement suivie par l'organisation : traiter les demandes, documenter les décisions proportionnées, répondre et retirer rapidement les contenus contraires aux conditions. La présence d'un formulaire seul ne suffit pas.

## 6. Sources de référence (consultées le 23 décembre 2026)

- Google Play : [suppression de comptes et données associées](https://support.google.com/googleplay/android-developer/answer/13327111?hl=fr).
- Google Play : [contenus générés par l'utilisateur](https://support.google.com/googleplay/android-developer/answer/9876937?hl=fr).
- Union européenne, règlement (UE) 2016/679, articles 12 et 17 : [EUR-Lex](https://eur-lex.europa.eu/eli/reg/2016/679/oj).

Avant soumission, le titulaire doit confirmer les traitements réellement mis en œuvre, les durées et exceptions, les prestataires et le circuit externe de journalisation, puis vérifier l'effacement de profils complexes représentatifs et la couverture effective de modération. Ceci n'est pas une déclaration de sécurité des données approuvée.
