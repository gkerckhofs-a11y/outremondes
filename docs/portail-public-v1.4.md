# Portail public Outreciel V1.4

Le portail anonyme propose Accueil, Découvrir, Maisons, Atlas et Contact. La connexion et l’inscription sont deux actions distinctes. Les textes d’accueil proviennent de la V1.4. Les deux aperçus de l’application proviennent d’une campagne et d’un compte synthétiques.

Les accès directs aux institutions, à la stratégie, aux rencontres, à la Gazette, aux fiches de personnage, aux lignages et à la Bibliothèque passent par la connexion. Le retour interne est filtré. Les parcours existants d’invitation, d’assistance, d’authentification et de récupération restent disponibles. Les QR de possession gardent leurs propres règles de diffusion. Les portraits privés et les illustrations éditoriales sont servis selon la session et leurs droits d’origine.

Les fiches publiques des Maisons correspondent aux états et consentements enregistrés. Les six portraits de famille existants sont conservés en attendant les six remplacements identifiés par la V1.4. L’Atlas présente les paysages et notices publics. La navigation Carte–Atlas, les données stratégiques et le reste du catalogue de jeu sont réservés aux membres.

Le formulaire Contact envoie vers `orga@outreciel.be` par l’expéditeur SMTP configuré. L’adresse de réponse est validée et placée dans Reply-To. La validation, la limitation des envois et la gestion des refus sont côté serveur. La recette locale inspecte le message remis au transport de test. La réception dans la boîte réelle se vérifie après mise en service.

Exécuter `npm run typecheck`, `npm test`, `npm run build` et `node --import tsx scripts/recette-portail.ts`. Cette dernière vérification utilise une base éphémère, sans envoi externe. La recette de publication vérifie la séparation des accès aux illustrations et à la carte, ainsi que l’Atlas public.
