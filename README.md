**Want accounts working for the free beta? Follow ACCOUNTS_SETUP.md first.**

# Website + app layout

- `/` is the public website (public/index.html). It needs no keys, so it works the moment Vercel deploys it.
- `/app` is the LeadLine web app (public/app.html). It needs the keys below (Anthropic, ElevenLabs, and a passcode for beta testing).
- To get only the website live today: do GitHub + Vercel (steps below) and skip every key. Add keys later and redeploy.
- Before launch, fill in the [brackets] in public/privacy.html and public/terms.html and add a contact email to the website footer.

# LeadLine: setup guide

LeadLine is a pilot car load board with **Holo**, a voice co-pilot (Claude for thinking, Sia from ElevenLabs for her voice). Drivers sign in with an email code, subscribe through Stripe, and each driver gets their own Holo memory and personality.

You don't need to write code. You need five free accounts and about an hour. Do the steps in order and keep a note of each key you copy (never paste keys into chat, email or the app's files).

## Quick test first (about 20 minutes, 3 accounts)

Want to hear Holo talk before setting up sign-in and payments? Use **test mode**. It needs only GitHub, Vercel, Anthropic and ElevenLabs, and Holo unlocks with a passcode instead of an email sign-in.

1. **GitHub:** make a free account, create a new **private** repository, and upload everything in this folder to it (**Add file, Upload files**, drag the contents in, **Commit**).
2. **Anthropic:** at console.anthropic.com add a payment method, then **API keys, Create key**. Copy it. Set a small monthly spending limit under **Limits**.
3. **ElevenLabs:** **Developers, API keys, Create key**. Copy it. Then in the voice library find the voice you want (Sia, Karri, Kelsey or Julia) and **add it to My Voices**. The app can't use a library voice until you do.
4. **Vercel:** sign in with GitHub, **Add New, Project**, pick your repository, and **Deploy**. Then open **Settings, Environment Variables** and add exactly these:

   | Name | Value |
   |---|---|
   | `ANTHROPIC_API_KEY` | the key from step 2 |
   | `ELEVENLABS_API_KEY` | the key from step 3 |
   | `DEMO_PASSCODE` | a long passcode you invent, for example three random words and a number |
   | `ELEVEN_VOICE_ID` | optional. Sia is the default. Karri `3mip1Cv2rZYeio9MCzfr`, Kelsey `YY7fzZmDizFQQv8XPAIY`, Julia `XdnWynrJMN4Iu03ENx3E` |

   Then **Deployments, the three dots on the latest one, Redeploy**.
5. **On your phone:** open your Vercel address, tap **Holo**, type the passcode. Tap the gear, then **Hear Holo**.

In test mode there is no sign-in, no subscription, and no saved memory in the cloud (Holo's memory stays on that phone). Anyone who knows the passcode spends your Anthropic and ElevenLabs credits, so keep it private. **Remove `DEMO_PASSCODE` in Vercel before a public launch**, and then follow the full setup below.

---

## What's in this folder

| Path | What it is |
|---|---|
| `public/` | The app itself (what drivers see), the home-screen icons, and the Privacy and Terms pages |
| `api/` | The small private server: Holo's thinking, her voice, sign-in checks, subscriptions |
| `supabase/schema.sql` | The database setup, run once |
| `.env.example` | The list of settings (keys) you'll enter in Vercel |
| `test/` | Automatic tests (`npm test`). They use pretend services, so no keys are needed |

## What you'll create

1. **GitHub** (github.com): holds the code. Free.
2. **Supabase** (supabase.com): accounts and each driver's saved Holo memory. Free to start.
3. **Anthropic** (console.anthropic.com): Holo's thinking. Pay as you go.
4. **ElevenLabs** (elevenlabs.io): Sia's voice. You already have a paid plan.
5. **Stripe** (stripe.com): takes subscription payments.
6. **Vercel** (vercel.com): hosts it. Free to start.

---

## Step 1. Put the code on GitHub
1. Create a free GitHub account and a **new private repository** named `leadline`.
2. Upload everything in this folder to it (on the repository page: **Add file, Upload files**, drag the folder's contents in, then **Commit**).

## Step 2. Supabase (accounts and memory)
1. Create a project (choose a region close to your drivers, and save the database password somewhere safe).
2. Open **SQL Editor, New query**, paste all of `supabase/schema.sql`, and press **Run**. It should say "Success".
3. Open **Project Settings, API** and copy three things for later: the **Project URL**, the **anon public** key, and the **service_role** key. The service_role key is a master key: only ever paste it into Vercel.
4. **Make emails send a code** (the app asks drivers to type a code). Open **Authentication, Email Templates**. In both **Magic Link** and **Confirm signup**, replace the message body with something like:
   ```
   <h2>Your LeadLine code</h2>
   <p>Enter this code in the app: <b>{{ .Token }}</b></p>
   ```
5. Open **Authentication, URL Configuration**. Set **Site URL** to your final app address (you'll have it after Step 6; come back and set it then). Add the same address under **Redirect URLs**.
6. **Before you launch publicly:** Supabase's built-in email sender only allows a few emails an hour. Set up your own sender under **Authentication, SMTP Settings** (Resend or Postmark both have free tiers). Without this, new drivers won't get their codes once a few people sign up.

## Step 3. Anthropic (Holo's thinking)
1. Create an account at console.anthropic.com and add a payment method.
2. **API keys, Create key.** Copy it. Set a monthly spending limit under **Limits** so a surprise can't cost you.

## Step 4. ElevenLabs (Sia's voice)
1. **Developers, API keys, Create key.** Copy it.
2. Sia is a library voice. Open the voice library, find **Sia - Counselor & Friend**, and **add it to My Voices**, otherwise the API can't use it.
3. Check the voice's license allows commercial use in an app on your plan. If you'd rather use a different voice later, change `ELEVEN_VOICE_ID`.

## Step 5. Stripe (subscriptions)
1. In Stripe, **Product catalog, Add product**: name it "LeadLine Pro", add a **recurring monthly price** (the default in the app text is $9.99, change `PRICE_LABEL` to match yours). Copy the **Price ID** (starts with `price_`).
2. **Developers, API keys:** copy the **Secret key**. Use **test mode** first (the toggle at the top), switch to live when you're ready to launch.
3. **Settings, Billing, Customer portal:** turn it on, and allow customers to cancel subscriptions and update payment methods.
4. The webhook comes after Vercel (Step 7), because it needs your address.

## Step 6. Vercel (hosting)
1. Create a Vercel account (sign in with GitHub). **Add New, Project**, choose your `leadline` repository, and press **Deploy** once. It's fine if it isn't working yet.
2. Open **Settings, Environment Variables** and enter every item from `.env.example`:
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (Step 2)
   - `ANTHROPIC_API_KEY` (Step 3)
   - `ELEVENLABS_API_KEY` (Step 4)
   - `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID` (Step 5)
   - `APP_URL`: your Vercel address, like `https://leadline.vercel.app` (no slash at the end)
   - `PRICE_LABEL`, `TRIAL_DAYS`, `AI_DAILY_LIMIT`, `TTS_DAILY_CHARS`
   - `FREE_EMAILS`: your own email address(es), so you and your testers get Holo without paying
   - leave `STRIPE_WEBHOOK_SECRET` for Step 7
3. Go back to Supabase (Step 2, part 5) and enter your address as the Site URL.

## Step 7. Stripe webhook
1. In Stripe: **Developers, Webhooks, Add endpoint**.
2. Endpoint URL: `https://YOUR-ADDRESS/api/stripe-webhook`
3. Select these events: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`.
4. Copy the **Signing secret** (starts with `whsec_`) into Vercel as `STRIPE_WEBHOOK_SECRET`.
5. In Vercel, **Deployments, the three dots on the latest, Redeploy**, so the new settings take effect.

## Step 8. Try it on your phone
1. Open your address on your phone. Tap **Holo**, enter your email, type the code.
2. Because your email is in `FREE_EMAILS`, Holo unlocks right away. Tap the gear, then **Hear Holo**. You should hear Sia.
3. Test paying with a different email using Stripe test mode and the card `4242 4242 4242 4242`, any future date, any code. Holo should unlock after checkout.
4. To put it on the home screen: iPhone, Safari, **Share, Add to Home Screen**. Android, Chrome menu, **Install app**.

---

## What drivers get, and what it costs you

- **Free:** the load board, map and Community, no account.
- **LeadLine Pro (paid):** Holo's voice and chat, permit scanning, memory and personality.
- **Cost protection:** each driver is limited per day (`AI_DAILY_LIMIT` replies and `TTS_DAILY_CHARS` spoken characters). Hit the limit and Holo says she needs to rest until tomorrow.
- **Your costs:** Anthropic charges per reply, and the permit scanner (photos) costs more per use. ElevenLabs spends credits per spoken character. Watch both dashboards in the first weeks, then tune the limits and the price.

## Before you launch to the public

- [ ] Replace the `[bracketed]` parts in `public/privacy.html` and `public/terms.html` and **have a lawyer review them**. They're templates, not legal advice. The permit and safety disclaimers matter for a pilot car app.
- [ ] Set up your own email sender in Supabase (Step 2, part 6).
- [ ] Switch Stripe from test mode to live, and update `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID` and the webhook secret.
- [ ] Add your own domain in Vercel (Settings, Domains), then update `APP_URL` and Supabase's Site URL.
- [ ] Make a real purchase and a real cancellation yourself.
- [ ] Replace the app icon with a high-resolution logo (`public/icons/`). The current one was made from a small photo and will look soft on some screens.
- [ ] The load board, Community posts and photos in the app are sample data. Real loads and real community posts need their own database, which this version doesn't include.

## Known limits

- I couldn't run this against the real Supabase, Stripe, Anthropic or ElevenLabs from where I built it. Everything was tested against simulated versions of them (29 server tests plus a full browser run of sign-in, subscribing, Holo, voice and memory). Expect to fix a small thing or two on first contact, and tell me exactly what you see.
- Holo reads permits and answers questions with AI and can be wrong. The Terms say the real permit always wins, and the app repeats it.
- Speech input (the mic) depends on the phone's own speech recognition. It works in Safari and Chrome; inside some other in-app browsers it may not.
- iPhone home-screen apps keep their own sign-in separate from Safari, so a driver may need to sign in once more after installing. The email code makes this painless.
- This is a web app you install from the browser. Putting it in the Apple App Store or Google Play is a further step (a wrapper app plus store review, and Apple requires subscriptions bought inside an iOS app to go through Apple's billing).
