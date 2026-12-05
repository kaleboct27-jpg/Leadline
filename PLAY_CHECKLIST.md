# LeadLine -> Google Play checklist

## Before you build the Android package
- [ ] App is live on your own domain (e.g. leadline.app), HTTPS, with Supabase + Stripe in LIVE mode
- [ ] DEMO_PASSCODE removed from Vercel env vars
- [ ] Vercel plan upgraded (Hobby is non-commercial)
- [ ] privacy.html and terms.html filled in (no [brackets]) and reviewed by a lawyer
- [ ] Custom SMTP in Supabase so sign-in codes reliably reach drivers
- [ ] Decide the subscription route (Play Billing vs web checkout). Read Google's current Payments policy first

## Accounts
- [ ] Play Developer account ($25 one-time, ID verification)
- [ ] If personal account: closed test with ~12 testers for 14 days before production (check the current rule)

## Build (PWABuilder or Bubblewrap)
1. pwabuilder.com > your site address > Package for stores > Android
2. Package ID, e.g. com.yourname.leadline (cannot change later)
3. Let it generate the signing key. SAVE the keystore + passwords somewhere safe (cloud drive + a second copy). Lose it and you cannot update the app.
4. Use "Play App Signing" in Play Console, then copy the SHA-256 fingerprint of the *app signing key* (Play Console > Setup > App signing).
5. Put package name + fingerprint in public/.well-known/assetlinks.json, redeploy, and open https://YOURDOMAIN/.well-known/assetlinks.json to confirm it loads.
6. Upload the .aab to Internal testing, install it, and confirm there is NO address bar. If the bar shows, the assetlinks file is wrong.

## Store listing assets (in this play/ folder)
- [x] App icon 512x512 -> play/play-icon-512.png
- [x] Feature graphic 1024x500 -> play/feature-graphic-1024x500.png
- [ ] Phone screenshots: at least 2, 16:9 or 9:16, 320-3840 px (take them from the live app on your phone)
- [ ] Short description (80 chars): "Pilot car load board with Holo, your voice co-pilot."
- [ ] Full description (up to 4000 chars)
- [ ] Privacy policy URL (https://YOURDOMAIN/privacy)
- [ ] Data safety form (see DATA_SAFETY.md)
- [ ] Content rating questionnaire
- [ ] Target audience: 18+
- [ ] Contact email, and a website

## Permissions the app asks for
Microphone (Holo voice), camera/photos (permit scan), location (map). Explain each in the listing and the privacy policy.
