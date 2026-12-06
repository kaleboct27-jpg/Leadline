# Turn on accounts (free beta) — about 20 minutes

Goal: anyone can go to your site, click "Create free account", get an emailed code, and use the app and Holo.
No Stripe needed yet. Do these in order. Keep a notes file open; you'll copy 3 values from Supabase.

## 1. Supabase (accounts + database)
1. supabase.com > sign in with GitHub > **New project**. Name `leadline`, pick the region closest to you, set a database password (save it), Create. Wait ~2 minutes.
2. **SQL Editor** (left side) > New query. Open `supabase/schema.sql` from this project, copy ALL of it, paste, click **Run**. It should say Success.
3. **Authentication > Sign In / Providers**: make sure **Email** is on. Turn **Confirm email** OFF is NOT needed; leave defaults.
4. **Authentication > Emails (Templates) > Magic Link**: replace the body with the text below, then Save. This is what makes the email contain a 6-digit code (the app needs the code, not a link):
   ```
   <h2>Your LeadLine code</h2>
   <p>Enter this code to sign in:</p>
   <p style="font-size:28px;font-weight:700;letter-spacing:4px">{{ .Token }}</p>
   <p>It expires in a few minutes. If you didn't ask for it, ignore this email.</p>
   ```
   Do the same for the **Confirm signup** template (new accounts use that one).
5. **Project Settings > API**: copy these three:
   - Project URL  -> `SUPABASE_URL`
   - anon public key -> `SUPABASE_ANON_KEY`
   - service_role key (click Reveal) -> `SUPABASE_SERVICE_ROLE_KEY`  (SECRET: never put it in the app or share it)

## 2. Email that actually reaches people (do this before inviting real drivers)
Supabase's built-in email only sends a few messages per hour. For a real beta set up your own sender:
resend.com (free tier) > add and verify your domain > create an API key > in Supabase **Authentication > Emails > SMTP Settings** turn on Custom SMTP with Resend's SMTP details. Until you do this, only a handful of people per hour can sign up.

## 3. Vercel settings
Vercel > your project > **Settings > Environment Variables**. Add each (all environments):
| Name | Value |
|---|---|
| `SUPABASE_URL` | from step 1.5 |
| `SUPABASE_ANON_KEY` | from step 1.5 |
| `SUPABASE_SERVICE_ROLE_KEY` | from step 1.5 |
| `ANTHROPIC_API_KEY` | console.anthropic.com > API keys (add credit + a monthly limit) |
| `ELEVENLABS_API_KEY` | ElevenLabs > API keys |
| `ELEVEN_VOICE_ID` | optional; default is Sia (add Sia to My Voices first) |
| `BETA_OPEN` | `1`  (free beta: every signed-in driver can use Holo) |
Delete `DEMO_PASSCODE` if it is there. Then **Deployments > the latest > Redeploy**.

## 4. Test it
Open your site > Create free account > enter your email > check your inbox for the 6-digit code > enter it. You should land in the app. Tap Holo and Hear Holo.

## When you're ready to charge
Remove `BETA_OPEN`, add the Stripe values (see README steps), and use the Supabase Site URL setting (Authentication > URL Configuration) = your real domain.
