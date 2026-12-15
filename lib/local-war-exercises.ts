// Les deux scénarios de démonstration restent disponibles pour la recette locale uniquement.
// Le pilote hébergé utilise lui aussi CAMPAIGN_KIND=test.
export function localWarExercises(env:NodeJS.ProcessEnv=process.env) {
  return env.CAMPAIGN_KIND==='test' && env.OUTRECIEL_LOCAL_EXERCISES==='1' &&
    /^http:\/\/127\.0\.0\.1:\d+$/.test(env.APP_URL??'')
}
