#!/bin/sh
# Signs the app bundle for Google Play with the upload key, on the owner's own computer (docs/android.md).
#
#   android/sign.sh ~/Downloads/app-release.aab
#
# The first run makes the key at ~/botchelor-upload.jks (UPLOAD_KEY names another place). Java's own tools ask for its
# password; this script never reads, prints or keeps it. Keep the key and its password somewhere safe, outside the repo:
# every later version has to be signed with the same key.
set -eu

bundle="${1:-}"
key="${UPLOAD_KEY:-$HOME/botchelor-upload.jks}"

if [ -z "$bundle" ] || [ ! -f "$bundle" ]; then
  echo "Usage: android/sign.sh path/to/app-release.aab" >&2
  exit 1
fi
if ! keytool -help >/dev/null 2>&1 || ! command -v jarsigner >/dev/null 2>&1; then
  echo "This needs Java's keytool and jarsigner (a JDK, not only a JRE)." >&2
  exit 1
fi
repo=$(git -C "$(dirname "$0")" rev-parse --show-toplevel 2>/dev/null || true)
case "$key" in
  "${repo:-/nowhere}"/*)
    echo "Keep the key outside the repo: $key" >&2
    exit 1
    ;;
esac

if [ ! -f "$key" ]; then
  echo "Making a new upload key at $key. Choose a password you'll keep."
  keytool -genkeypair -keystore "$key" -alias upload -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Botchelor"
  chmod 600 "$key"
fi

out="${bundle%.aab}-signed.aab"
jarsigner -keystore "$key" -sigalg SHA256withRSA -digestalg SHA-256 -signedjar "$out" "$bundle" upload
jarsigner -verify "$out" >/dev/null
echo "Signed: $out"
