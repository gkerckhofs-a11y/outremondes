export function googleStaffConfig() {
  if (process.env.OUTRECIEL_PLAY_REVIEW_MODE === '1') return null
  const raw = process.env.OUTRECIEL_FIREBASE_WEB_CONFIG || process.env.FIREBASE_WEBAPP_CONFIG
  if (!raw) return null
  try {
    const { apiKey, projectId, appId, authDomain } = JSON.parse(raw) as Record<string, unknown>
    return typeof apiKey === 'string' && typeof projectId === 'string' &&
      typeof appId === 'string' && typeof authDomain === 'string' &&
      authDomain === projectId + '.firebaseapp.com'
      ? { apiKey, projectId, appId, authDomain } : null
  } catch {
    return null
  }
}
