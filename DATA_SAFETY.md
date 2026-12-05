# Google Play "Data safety" answers for LeadLine (draft)

Review every line against how you really run the app, then copy into Play Console > App content > Data safety.
Not legal advice. Your Privacy Policy must say the same things.

## Overall questions
- Does the app collect or share required user data types? **Yes**
- Is all user data encrypted in transit? **Yes** (HTTPS everywhere)
- Do you provide a way for users to request data deletion? **Yes** (Account > Delete account inside the app; also give a web URL for deletion, e.g. https://YOURDOMAIN/privacy)

## Data types collected
| Play category | Data | Collected | Shared | Why | Optional? |
|---|---|---|---|---|---|
| Personal info | Email address | Yes | No | Account management, authentication | Required |
| Financial info | Purchase history / subscription status | Yes | No (Stripe is a service provider) | App functionality, account management | Required for paid features |
| Financial info | Card/payment details | **No** (handled entirely by Stripe Checkout; never touches your servers) | - | - | - |
| Location | Approximate/precise location | Only if used by the map/load features and sent to your server. If it stays on the device, answer No | No | App functionality | Optional |
| Photos and videos | Photos (permit scans) | Yes, sent to the AI service for reading, not kept unless you store them | Yes, with the AI provider acting as your service provider | App functionality | Optional |
| Audio | Voice or sound recordings | The device's speech recognition turns speech to text. Raw audio is not sent to you. Answer **No** unless you add audio upload | - | - | - |
| Messages / App activity | Holo chat text and saved "memory" (preferences, personality) | Yes | Sent to the AI and voice providers to produce replies | App functionality, personalization | Optional |
| App info and performance | Usage counters (daily AI/voice limits) | Yes | No | App functionality, fraud/abuse prevention | Required |

"Shared" in Play's definition excludes transfers to service providers that process data on your behalf under your instructions (Supabase, Stripe, Anthropic, ElevenLabs, Vercel). Confirm each vendor's terms allow that classification, and that none uses the data for its own advertising.

## Declarations
- Data used for advertising or marketing: **No**
- Data sold: **No**
- Family/Children policy: target audience 18+ (drivers). Do not select children.

## Vendors to list in your Privacy Policy
Supabase (accounts, database), Stripe (billing), Anthropic (Holo replies), ElevenLabs (Holo voice), Vercel (hosting).
