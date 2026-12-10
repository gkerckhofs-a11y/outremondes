import { Page, LinkBtn } from '../ui/shared'
export default function NotFound() {
  return (
    <Page title="Page indisponible">
      <p>Cette page est introuvable ou son accès est réservé.</p>
      <LinkBtn href="/">Revenir au portail</LinkBtn>
    </Page>
  )
}
