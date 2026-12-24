#!/usr/bin/env bash
# Recette sur émulateur exclusivement, aucun compte ni écriture de données joueur.
set -euo pipefail
artifact=android/diagnostic-demarrage
mkdir -p "$artifact"
adb shell getprop ro.kernel.qemu | tr -d '\r' | grep -qx 1
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb shell pm list packages | grep -E 'chrome|browser' | tee "$artifact/navigateurs.txt"
# Partir de l'état réel du lanceur Android, pas d'une invocation web simulée.
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
adb shell am force-stop be.outreciel.app
adb shell am force-stop com.android.chrome
adb shell input keyevent KEYCODE_HOME
adb logcat -c
adb shell monkey -p be.outreciel.app -c android.intent.category.LAUNCHER 1 | tee "$artifact/lancement.txt"
# Laisser l'émulateur et le fournisseur TWA démarrer; capturer l'activité au premier plan.
success=0
for i in $(seq 1 24); do
  adb shell dumpsys activity activities > "$artifact/activites.txt"
  if grep -E '(mResumedActivity|topResumedActivity)' "$artifact/activites.txt" | grep -E 'com.android.chrome|com.google.android.apps.chrome' > "$artifact/premier-plan.txt"; then
    success=1; break
  fi
  sleep 2
done
sleep 3
adb logcat -d -v threadtime > "$artifact/logcat.txt"
adb exec-out screencap -p > "$artifact/ecran.png"
if grep -A 4 'FATAL EXCEPTION' "$artifact/logcat.txt" | grep -q 'Process: be.outreciel.app'; then
  grep -A 15 'FATAL EXCEPTION' "$artifact/logcat.txt"; exit 1
fi
if [ "$success" -ne 1 ]; then
  grep -E 'TWALauncherActivity|TwaLauncher|AndroidRuntime|be.outreciel.app' "$artifact/logcat.txt" | tail -100
  echo 'ÉCHEC : le navigateur ne s’est pas ouvert au premier plan.'
  exit 1
fi
echo 'OK : lancement Android réel vers le navigateur compatible (le certificat de debug n’est pas celui de Play).'
