# KeyNest

A private page for changing the password of your one Supabase Auth account, shared by
DayFlow, SpaceMind and Dolled-Glow.

```
Browser (GitHub Pages)  --sign in-->  Supabase Auth
Browser  --new password + your login token-->  Edge Function
Edge Function: valid session? your user ID? valid password?  -->  Auth admin update
```

KeyNest creates no project, users, tables or policies.

## Files

| Path | What it is |
|---|---|
| `web/` | The app: HTML, CSS, JavaScript, logo |
| `build.mjs` | Writes `dist/` with your settings from environment variables |
| `supabase/functions/keynest-update-password/index.ts` | The Edge Function |
| `supabase/config.toml` | Function setting (login token required) |
| `.github/workflows/deploy.yml` | Publishes to GitHub Pages |
| `.env.example`, `supabase/functions/secrets.env.example` | Setting templates |

## Before you start

- After a change, **all** sessions for your account are revoked. KeyNest signs out at once;
  DayFlow, SpaceMind and Dolled-Glow ask you to sign in when their current token expires
  (usually within an hour).
- Save the new password in a password manager before you press Update.

## Step 1: Collect three values (Supabase dashboard, Personal Apps Cloud)

1. **Project URL**: `https://YOUR-PROJECT-REF.supabase.co` (shown under **Connect**).
   The part before `.supabase.co` is your project ref.
2. **Publishable key**: **Project Settings → API Keys**, starts `sb_publishable_`.
   If there is none, click **Create new API keys**. This adds keys next to the old ones.
   Make sure a **secret** key named `default` exists too. You do not need to copy it:
   Supabase gives it to the function automatically.
3. **Your user ID**: **Authentication → Users**, click your user, copy **User UID**.

> Do **not** disable the legacy `anon` / `service_role` keys as part of this setup. Your other
> apps may still use them. Supabase is retiring those keys, so plan to move those apps to the
> new keys: https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys

## Step 2: Choose your web address

With GitHub Pages and a repository named `keynest`:

- App address: `https://YOUR-GITHUB-NAME.github.io/keynest/`
- **Origin** (used in step 3): `https://your-github-name.github.io` (lowercase, no path, no final `/`)

## Step 3: Deploy the Edge Function to your existing project

Use **one** of these.

### Option A: in the browser (no installs)

1. **Edge Functions → Secrets**, add:

   | Name | Value |
   |---|---|
   | `KEYNEST_ADMIN_USER_ID` | your User UID |
   | `KEYNEST_ALLOWED_ORIGINS` | your origin from step 2 |
   | `KEYNEST_MIN_PASSWORD_LENGTH` | `10` |

2. **Edge Functions → Deploy a new function → Via Editor**.
3. Name it exactly `keynest-update-password`.
4. Replace the sample code with all of `supabase/functions/keynest-update-password/index.ts`,
   then deploy.
5. In the function's settings, leave JWT verification **on**.

### Option B: with the Supabase CLI (needs Node.js 20+)

From the `keynest` folder:

```bash
cp supabase/functions/secrets.env.example supabase/functions/secrets.env
# edit secrets.env with your User UID and origin

npx supabase@latest login
npx supabase@latest secrets set --env-file supabase/functions/secrets.env --project-ref YOUR-PROJECT-REF
npx supabase@latest functions deploy keynest-update-password --project-ref YOUR-PROJECT-REF
```

Do not run `supabase db push` or `supabase config push` from this folder.

## Step 4: Publish the app with GitHub Pages

1. Create a new GitHub repository named `keynest`. Free GitHub accounts need it to be
   **public** for Pages. That is fine: the code holds no secrets.
2. Upload the contents of this folder to the `main` branch. Never upload `.env` or
   `secrets.env`. Web uploads can skip hidden folders: if `.github/workflows/deploy.yml` is
   missing, use **Add file → Create new file**, type that path, and paste the contents.
3. **Settings → Pages → Source: GitHub Actions**.
4. **Settings → Secrets and variables → Actions → Variables** tab, add:

   | Name | Value |
   |---|---|
   | `SUPABASE_URL` | your project URL |
   | `SUPABASE_PUBLISHABLE_KEY` | the `sb_publishable_...` key |
   | `KEYNEST_MIN_PASSWORD_LENGTH` | `10` |

5. **Actions → Deploy KeyNest to GitHub Pages → Run workflow**.
6. Open your app address.

**Other hosts** (Netlify, Cloudflare Pages): build command `node build.mjs`, output folder
`dist`, same three variables. Put that site's origin in `KEYNEST_ALLOWED_ORIGINS`.

## Run it on your computer (optional)

Add `http://localhost:5173` to `KEYNEST_ALLOWED_ORIGINS` (comma separated), then:

```bash
cp .env.example .env     # fill in your values
npm run dev              # open http://localhost:5173
```

This talks to your **real** project, so a password change is real. Remove the localhost
origin when you finish.

## Step 5: Check it against your real project

1. **No login is refused.** Run this; expect status `401`:
   ```bash
   curl -i -X POST https://YOUR-PROJECT-REF.supabase.co/functions/v1/keynest-update-password \
     -H "Content-Type: application/json" -d '{"password":"not-a-real-attempt"}'
   ```
2. **The admin check works.** Change the last character of `KEYNEST_ADMIN_USER_ID`, sign in
   to KeyNest and try an update. Expect "This account is not allowed". Then restore the ID.
3. **A real change works.** Change your password, sign in to KeyNest with the new one, then
   sign in to DayFlow, SpaceMind and Dolled-Glow.

## Troubleshooting

| You see | Fix |
|---|---|
| Workflow fails with "Build stopped" | A repository variable is missing or wrong |
| "Could not reach the password service" | Function name differs, or your origin is not in `KEYNEST_ALLOWED_ORIGINS`. Try signing in with both passwords to see which is current |
| "KeyNest is not configured on the server" | Check `KEYNEST_ADMIN_USER_ID` and that a secret key named `default` exists |
| "This account is not allowed" | The User UID secret does not match your account |
| "Your session is no longer valid" | Log out and sign in again |
| Sign-in fails mentioning captcha | Your project has CAPTCHA enabled; KeyNest does not include a CAPTCHA widget |
| A weak-password message from Supabase | Your project's password rules are stricter; choose a stronger password |

## Forgot the password?

On your own computer, with your **secret** key (never put it in the app or repository):

```bash
curl -X PUT https://YOUR-PROJECT-REF.supabase.co/auth/v1/admin/users/YOUR-USER-ID \
  -H "apikey: YOUR-SECRET-KEY" -H "Authorization: Bearer YOUR-SECRET-KEY" \
  -H "Content-Type: application/json" -d '{"password":"YOUR-NEW-PASSWORD"}'
```

This stays in your terminal history, so clear it, then change the password again in KeyNest.

## Security notes

- The secret key exists only inside the Edge Function. The build refuses anything that is
  not a publishable key.
- The function takes the user ID from your verified session, never from the request.
- Passwords are not stored or logged. The login session is kept in `sessionStorage`, so it
  ends when you close the tab. Your browser's password manager may offer to save the password.
- **Limit of the admin check:** it protects KeyNest's function only. Supabase also lets any
  signed-in user change their own password directly (`auth.updateUser`), subject to your
  project's Auth settings. So protect your sessions and use a strong password.
- KeyNest does not ask for your current password. Anyone using your unlocked, signed-in tab
  could change it, so log out when done.
- All `YOUR-GITHUB-NAME.github.io/...` sites share one browser origin. Only publish code you
  trust there, or give KeyNest its own domain.
- Optional: if nobody else should ever register, turn off new sign-ups under
  **Authentication → Sign In / Providers**. First check that none of your apps rely on it.
