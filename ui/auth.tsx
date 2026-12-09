import { isRegieDestination, safePath } from '../lib/db'
import { googleStaffConfig } from '../lib/google-staff-config'
import { GoogleStaffSignIn } from './google-staff-sign-in'
import { legalRecipe } from '../lib/legal-access'
import { LegalCheckboxes } from './legal'
import { Btn, Form, Input, Page, Panel, type Search } from './shared'
export function AuthPage({ path, q }: { path: string; q: Search }) {
  const suite = safePath(q.suite)
  const regie = path === 'connexion' && isRegieDestination(suite)
  const google = regie ? googleStaffConfig() : null
  if (path === 'inscription')
    return (
      <Page
        title="Rejoindre l’Imperium"
        kicker="Inscription gratuite"
        intro={suite === '/fondation' ? "Après confirmation de votre adresse et connexion, vous pourrez commencer la fondation de votre Maison." : suite === '/maisons' ? "Après confirmation de votre adresse et connexion, choisissez une Maison dans l’annuaire pour déposer votre candidature." : "Créez votre compte, puis confirmez votre adresse grâce au lien reçu par e-mail."}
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
                    conditions du pilote
                  </a>{' '}
                  et j’ai lu les informations sur la{' '}
                  <a href="/confidentialite" target="_blank">
                    confidentialité
                  </a>
                  .
                </span>
              </label>}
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
      <Page title={regie ? 'Se connecter à la Régie' : 'Se connecter'} kicker="Accès au portail">
        <div className="narrow">
          {google && <Panel title="Connexion Régie"><GoogleStaffSignIn config={google} suite={suite} /></Panel>}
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
              {regie && <Input name="code" label="Code de votre application d’authentification" auto="one-time-code" max={6} />}
              <Btn>Se connecter</Btn>
            </Form>
            <p>
              <a href="/mot-de-passe-oublie">Mot de passe oublié</a> ·{' '}
              <a href={'/confirmer-compte?suite='+encodeURIComponent(suite)}>Renvoyer le lien de confirmation</a>
            </p>
            {regie
              ? <a href="/connexion">Connexion à l’espace joueur</a>
              : <a href={'/inscription?suite=' + encodeURIComponent(suite)}>Créer un compte gratuit</a>}
          </Panel>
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
            ? 'Cliquez ci-dessous pour valider votre adresse. Vous pourrez ensuite vous connecter.'
            : 'Ouvrez le dernier e-mail de confirmation d’Outreciel, suivez son lien puis cliquez sur « Confirmer mon adresse ». Si vous ne le trouvez pas, vérifiez les courriers indésirables ou demandez un nouveau lien ci-dessous.'}</p>}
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
