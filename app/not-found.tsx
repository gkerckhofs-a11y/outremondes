import { Page, LinkBtn } from '../ui/shared'
export default function NotFound() {
  return (
    <Page title="Page indisponible">
      <p>Cette ressource n’est pas accessible depuis votre parcours.</p>
      <LinkBtn href="/">Revenir au portail</LinkBtn>
    </Page>
  )
}
