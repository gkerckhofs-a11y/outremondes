import {assertReviewTarget,readReviewCredentials,seedReview} from './revue-play'
import {migrate} from '../lib/setup'
import {pool,transaction} from '../lib/db'
import {historicalReferences} from '../lib/history'
import {installComplaintes} from '../lib/complaintes'

// La vérification a lieu AVANT toute connexion, migration ou lecture.
assertReviewTarget()
const credentials=readReviewCredentials(process.env.OUTRECIEL_REVUE_CREDENTIALS)
try {
  await migrate()
  await seedReview(credentials)
  await transaction(async db=>{await historicalReferences(db);await installComplaintes(db)})
  console.log('Campagne de revue isolée initialisée.')
} finally { await pool().end() }
