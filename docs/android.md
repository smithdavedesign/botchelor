# The Android app (Google Play)

_2026-12-21._ Botchelor on Google Play is this same site, opened full screen by a small Android app
([`android/`](../android/)). It's what Android calls a Trusted Web Activity: the phone's own browser shows botchelor.com
with no address bar, so the app has the site's sign-in, notifications and pages, and a deploy of the site updates it. The
app itself changes only when its icon, name, permissions or the Android version it targets do.

## What's different in the app

Google Play's rules differ from the web's in two ways, so the site knows when it's in the app
([`lib/store-app.ts`](../lib/store-app.ts)) and changes with it:

- **Nothing is sold.** Google lets an app sell nothing and still open what someone already has; it doesn't let one lead
  people to a payment that isn't Google's own
  ([Payments policy](https://support.google.com/googleplay/android-developer/answer/9858738)). So the shop, the plans,
  the character market and tips are closed or not drawn, every checkout answers 403, and an offer that would show
  elsewhere becomes a plain sentence ("Your free dates come back on Monday"). A plan bought on the site works in the app.
- **After Dark isn't there**, or mentioned: it reads as not offered here (`lib/adult/place.ts`), and the gallery shows its
  safest rating only ([Inappropriate Content](https://support.google.com/googleplay/android-developer/answer/9878810)).
  /about, /costs and /making-of are closed too, since they list what After Dark runs on.

Three things were added for Google's rules on content people and AI make, and they're on the site too: blocking someone
in a watch party's chat, reporting a character or blocking its creator from its page, and
[/delete-account](https://botchelor.com/delete-account), the public address the store asks for.

**A new page or link that sells something** has to follow: add the page to `STORE_APP_SALES`, and wrap the link in
`<NotInStoreApp>` (or read `useStoreApp()`). `tests/store-app.test.ts` fails when a file links to a closed page without
either.

## How the site knows

1. The app opens every address with `?bz_app=play` (`LauncherActivity.java`), and Android names the app as the referrer.
2. `proxy.ts` sees either, sets the session cookie `bz_app`, and hands the page the `x-bz-app` header. It drops that
   header from anything that comes from outside. Pages in the app never come from Cloudflare's cache
   ([edge-cache.md](edge-cache.md)).
3. The app and Chrome share one cookie jar. So a small script on pages that carry the cookie takes it back in an ordinary
   Chrome tab and loads the page again as the site, and the app puts it back when it's in front again
   (`keepStoreAppCookie`). Botchelor installed from the browser on the same phone looks like the
   app to that script, so it keeps the app's rules until Chrome is closed.

The cookie isn't a lock. Someone who removes it sees the public site, which is what the site is for.

To see it on a computer: open `http://localhost:3000/?bz_app=play`.

## Proving the app is ours

Android hides the address bar only when the site names the app's signing certificate, at
`/.well-known/assetlinks.json`. `ANDROID_CERT_SHA256` holds the certificate's SHA-256 fingerprint (several with commas),
from Play Console's App integrity page. It's public, not a secret. The address answers 404 until it's set, and the app
still works then, with the browser's bar on top.

## Building it

`.github/workflows/android.yml` builds it on every change to `android/`: lint, a debug APK to try on a phone, and the
unsigned bundle for the store, both in the run's `botchelor-android` artifact. On a computer with Android Studio, open
`android/` or run `./gradlew bundleRelease` in it.

1. Raise `versionCode` (Google refuses a repeat) and `versionName` in `android/app/build.gradle`.
2. Merge, then download the artifact from the workflow run.
3. Sign it: `android/sign.sh ~/Downloads/app-release.aab`. The upload key lives on the owner's computer, never in the
   repo, in GitHub's secrets or in a chat. Losing it isn't fatal: Google holds the key phones check, and Play Console can
   reset the upload key.
4. Upload the signed file in Play Console.

Google raises the Android version a new upload must target every August
([target API level](https://support.google.com/googleplay/android-developer/answer/11926878)). It's `targetSdk` and
`compileSdk`, 36 (Android 16) since August 31, 2026.
