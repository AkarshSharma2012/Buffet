#!/bin/sh
# Builds buffet-remote.apk without Android Studio. On Ubuntu or Debian (WSL works too):
# Needs Node.js for the screens in ui/, and
#   sudo apt install aapt apksigner zipalign dalvik-exchange libandroid-23-java openjdk-21-jdk-headless
# Usage: KEYSTORE=/path/to/buffet-remote.jks KEYSTORE_PASS=... ./build.sh [output.apk]
# Android only updates an installed app when the new one is signed with the same key, so keep that file safe
# and out of the repository.
set -eu
cd "$(dirname "$0")"
out=${1:-buffet-remote.apk}
sdk=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}
: "${KEYSTORE:?Set KEYSTORE to your signing key. Make one with: keytool -genkeypair -keystore buffet-remote.jks -alias buffet -keyalg RSA -keysize 3072 -validity 10000}"
: "${KEYSTORE_PASS:?Set KEYSTORE_PASS to the password of that key}"
export KEYSTORE_PASS
(cd ui && npm ci --silent && npm run --silent build)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/gen" "$tmp/classes"
aapt package -f -m -J "$tmp/gen" -M AndroidManifest.xml -S res -A assets -I "$sdk" -0 arsc -F "$tmp/app.apk"
javac -nowarn -Xlint:-options -source 8 -target 8 -encoding UTF-8 -bootclasspath "$sdk" -classpath "$sdk" -d "$tmp/classes" $(find src "$tmp/gen" -name '*.java')
dalvik-exchange --dex --output="$tmp/classes.dex" "$tmp/classes"
(cd "$tmp" && aapt add app.apk classes.dex >/dev/null)
zipalign -f 4 "$tmp/app.apk" "$tmp/aligned.apk"
apksigner sign --ks "$KEYSTORE" --ks-pass env:KEYSTORE_PASS --min-sdk-version 26 --out "$out" "$tmp/aligned.apk"
rm -f "$out.idsig"
echo "Built $out"
