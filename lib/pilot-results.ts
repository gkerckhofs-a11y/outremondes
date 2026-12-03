import type { QueryResultRow } from 'pg'

// Count consecutive observed closing states only. The duration before the pilot is unknown.
export function resultsWithHistory(rows: QueryResultRow[]) {
  const last = new Map<string, { cycle: number; streak: number }>()
  return [...rows]
    .sort(
      (a, b) =>
        a.cycle - b.cycle ||
        Number(a.phase === 'clôture') - Number(b.phase === 'clôture') ||
        a.house.localeCompare(b.house)
    )
    .map((r) => {
      const prior = last.get(r.house),
        final = r.phase === 'clôture',
        streak = r.held_titles === 0 ? (prior && prior.cycle === r.cycle - 1 ? prior.streak + 1 : 1) : 0
      if (final) last.set(r.house, { cycle: r.cycle, streak })
      return {
        ...r,
        without_title: r.titled === 0,
        without_control: r.held_titles === 0,
        streak: final ? streak : null,
      } as QueryResultRow
    })
}
const columns = [
  ['schema_version', 'version'],
  ['pilot', 'suivi'],
  ['cycle', 'cycle'],
  ['phase', 'relevé'],
  ['published_at', 'horodatage_utc'],
  ['report_hash', 'empreinte_publication'],
  ['house', 'identifiant_maison'],
  ['house_name', 'maison'],
  ['mode', 'mode_ouverture'],
  ['titled', 'fiefs_titrés'],
  ['held_titles', 'fiefs_titrés_sous_contrôle'],
  ['without_title', 'maison_sans_titre_foncier'],
  ['without_control', 'maison_sans_contrôle_de_ses_fiefs_titrés'],
  ['streak', 'clôtures_de_suite_sans_contrôle_observées'],
  ['ancestral_control', 'fief_ancestral_contrôlé'],
  ['members', 'personnages_actifs'],
  ['contracts', 'commandes_professionnelles_réglées'],
  ['slots', 'créneaux_effectués'],
  ['research_done', 'recherches_achevées'],
  ['artwork', 'œuvres_retenues'],
  ['sales', 'ventes_du_compte_de_maison'],
  ['deliveries', 'convois_livrés'],
  ['units', 'unités_terrestres'],
  ['unpaid_units', 'unités_avec_arriérés'],
  ['treasury', 'crédits_fictifs_en_caisse'],
]
function cell(v: unknown) {
  let s =
    v instanceof Date
      ? v.toISOString()
      : v === null || v === undefined
      ? ''
      : typeof v === 'boolean'
      ? v
        ? 'oui'
        : 'non'
      : String(v)
  if (typeof v === 'string' && /^[\s]*[=+@-]/.test(s)) s = "'" + s
  return '"' + s.replaceAll('"', '""') + '"'
}
export function csvResults(rows: QueryResultRow[]) {
  return (
    '\ufeff' +
    [
      columns.map((x) => cell(x[1])).join(';'),
      ...resultsWithHistory(rows).map((r) => columns.map(([key]) => cell(r[key])).join(';')),
    ].join('\r\n') +
    '\r\n'
  )
}
