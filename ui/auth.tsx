import { opening } from '../lib/prelaunch'
import { launchEnabled } from '../lib/feudal-v54'
import { pool } from '../lib/db'
import { safePath } from '../lib/db'
import { invitationOnly } from '../lib/auth'
import { googleStaffConfig } from '../lib/google-staff-config'
import { GoogleStaffSignIn } from './google-staff-sign-in'
import { legalRecipe } from '../lib/legal-access'
import { LegalCheckboxes } from './legal'
import { Btn, Form, Input, Page, Panel, type Search } from './shared'
// L'Android v1.0.1 ouvre /jeu. Depuis cet écran seulement, un vérificateur peut
// rejoindre la campagne fictive indépendante, avant toute saisie de ses identifiants.
const playReviewOrigin = 'https://outreciel-revue--outreciel-revue-play.europe-west4.hosted.app'
export async function AuthPage({ path, q }: { path: string; q: Search }) {
  const suite = safePath(q.suite)
  const google = path === 'connexion' && /^\/regie(?:[/?#]|$)/u.test(suite) ? googleStaffConfig() : null
  const gates=path==='inscription'?await opening(pool()):null
  if(gates&&!gates.signup)return <Page title="Inscriptions en pause"><Panel>Les comptes existants restent accessibles. <a href="/connexion">Se connecter</a></Panel></Page>
  if (path === 'inscription')
    return (
      <Page
        title="Rejoindre l’Imperium"
        kicker="Inscription gratuite"
        intro={invitationOnly() && !await launchEnabled(pool()) ? 'L’inscription se fait sur invitation. Utilisez l’adresse électronique autorisée par la Régie, puis confirmez-la.' : suite === '/fondation' ? "Confirmez votre adresse électronique et connectez-vous pour fonder votre Maison." : suite === '/maisons' ? "Confirmez votre adresse électronique et connectez-vous pour proposer votre candidature à une Maison." : "Pour confirmer votre inscription, suivez le lien que vous recevrez par e-mail."}
      >
        <div className="narrow">
          <Panel>
            <Form action="inscrire" back="/inscription" values={{ suite }}>
              <Input name="pseudonyme" label="Votre pseudonyme" auto="nickname" max={60} required />
              <Input name="email" type="email" label="Adresse électronique" auto="email" required />
              <Input
                name="password"
                type="password"
                label="Mot de passe (12 caractères minimum)"
                auto="new-password"
                required
              />
              {legalRecipe() ? <LegalCheckboxes/> : <label className="check">
                <input type="checkbox" required name="conditions" value="oui" />
                <span>
                  J’accepte les{' '}
                  <a href="/conditions" target="_blank">
                    conditions de participation
                  </a>{' '}
                  et j’ai lu les informations sur la{' '}
                  <a href="/confidentialite" target="_blank">
                    confidentialité
                  </a>
                  .
                </span>
              </label>}
              {gates?.active&&<label className="check"><input type="checkbox" name="discretion" value="oui" required/><span>Je participe au prélancement. Je privilégie les invitations personnelles et garde les annonces publiques pour le lancement officiel. Je comprends que les ressources, les territoires, les forces et l’Aura pourront être rééquilibrés.</span></label>}
              <Btn>Créer mon compte gratuit</Btn>
            </Form>
            <p>
              Déjà inscrit ?{' '}
              <a href={'/connexion?suite=' + encodeURIComponent(suite)}>Se connecter</a>
            </p>
          </Panel>
        </div>
      </Page>
    )
  if (path === 'connexion')
    return (
      <Page title="Se connecter" kicker="Les Complaintes d’Outreciel">
        <div className="narrow">
          <Panel>
            <Form action="connexion" back="/connexion" values={{ suite }}>
              <Input
                name="email"
                label="Adresse électronique"
                type="email"
                auto="username"
                required
              />
              <Input
                name="password"
                type="password"
                label="Mot de passe"
                auto="current-password"
                required
              />
              <Btn>Se connecter</Btn>
            </Form>
            <p>
              <a href="/mot-de-passe-oublie">Mot de passe oublié</a> ·{' '}
              <a href={'/confirmer-compte?suite='+encodeURIComponent(suite)}>Renvoyer le lien de confirmation</a>
            </p>
            <a href={'/inscription?suite=' + encodeURIComponent(suite)}>Créer un compte gratuit</a>
            {suite === '/jeu' && process.env.APP_URL !== playReviewOrigin && <p><small>
              <a href={playReviewOrigin + '/connexion?suite=%2Fjeu'} rel="noreferrer" referrerPolicy="no-referrer">Accès de revue Google Play</a> — campagne fictive réservée à la vérification de l’application.
            </small></p>}
          </Panel>
          {google && <details className="record">
            <summary>Connexion avec Google</summary>
            <GoogleStaffSignIn config={google} suite={suite} />
          </details>}
        </div>
      </Page>
    )
  const verify = path === 'confirmer-compte',
    reset = path === 'nouveau-mot-de-passe' && q.jeton
  return (
    <Page
      title={
        verify
          ? 'Confirmer mon adresse'
          : reset
            ? 'Choisir un nouveau mot de passe'
            : 'Récupérer mon compte'
      }
    >
      <div className="narrow">
        <Panel>
          {verify && <p>{q.jeton
            ? 'Confirmez votre adresse pour pouvoir vous connecter.'
            : 'Le lien est valable 24 heures. Dans le dernier e-mail d’Outreciel, suivez le lien et choisissez « Confirmer mon adresse ». Si le message est introuvable, vérifiez vos courriers indésirables ou demandez un nouveau lien.'}</p>}
          {q.jeton && (verify || reset) ? (
            <Form
              action={verify ? 'confirmer' : 'réinitialiser'}
              back={verify ? '/confirmer-compte' : '/mot-de-passe-oublie'}
              values={{ jeton: q.jeton }}
            >
              {reset && (
                <Input
                  name="password"
                  type="password"
                  auto="new-password"
                  label="Nouveau mot de passe (12 caractères minimum)"
                  required
                />
              )}
              <Btn>{verify ? 'Confirmer mon adresse' : 'Changer mon mot de passe'}</Btn>
            </Form>
          ) : (
            <Form action={verify ? 'renvoyer' : 'récupérer'} back={'/' + path}>
              <Input
                name="email"
                type="email"
                label="Votre adresse électronique"
                auto="email"
                required
              />
              <Btn>{verify ? 'Renvoyer le lien de confirmation' : 'Recevoir un lien'}</Btn>
            </Form>
          )}
        </Panel>
      </div>
    </Page>
  )
}
