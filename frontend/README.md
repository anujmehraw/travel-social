# Hermes frontend

## Vercel deployment

Set the Vercel project root directory to `frontend`, use `npm run build` as the
build command, and `dist` as the output directory. The Vercel rewrite in
`vercel.json` serves the React app for direct visits to routes such as
`/profile` and `/profile/:userId`.

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the Vercel project
settings for every deployment environment, then redeploy. The production API
origin is configured in `.env.production`; override `VITE_API_URL` in Vercel
project settings if deploying to a different backend. The API URL must be the
deployed Express backend's origin, without an `/api` path.

## Supabase setup

For local development, create `frontend/.env.local` with the Supabase project
URL, publishable anon key, and local API origin:

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
VITE_API_URL=http://localhost:5000
```

Vite reads `.env.production` during production builds. This is a build-time
variable; redeploy the frontend after changing the API origin. API requests
fail with a clear error if it is missing instead of silently targeting
localhost. The API must allow the frontend's origin via `FRONTEND_ORIGIN`.

In the Supabase dashboard, enable Email authentication. Set the Site URL to
`https://hermesheart.vercel.app` and add these exact allowed redirect URLs:

- `https://hermesheart.vercel.app/auth/callback`
- `http://localhost:5173/auth/callback`
- `http://127.0.0.1:5173/auth/callback`

Add Vercel Preview callback URLs explicitly if preview deployments need email
verification. Keep the local Vite server running while testing local signup.
The confirmation email template must use Supabase's `{{ .ConfirmationURL }}`
so Auth verifies the token and returns to `/auth/callback`. New users remain
blocked from protected app routes and API calls until their email is
confirmed; verification sends them to the signup completion page.

Signup saves the name, username, date of birth, location, interests, and bio as
Supabase Auth user metadata. The database signup trigger copies public profile
fields into the `profiles` table; date of birth remains private auth metadata.

In the Supabase SQL editor, run `../backend/supabase/schema.sql` to create the
tables, row-level security policies, and image storage bucket before using the
feed, profile, saved stories, notifications, travel rooms, or communities.
The Express backend also needs its own `backend/.env` file; copy
`backend/.env.example` and set `SUPABASE_URL` and `SUPABASE_ANON_KEY` there.
The frontend's `VITE_` variables are not automatically loaded by Node.

For an existing Supabase project, apply
`../backend/supabase/migrations/20270101_profile_customization.sql` to add
profile destinations, languages, travel preferences, social links, website,
and visibility fields.

## Run locally

```sh
npm install
npm run dev
```
