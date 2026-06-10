# Reflect Journal App

Reflect is a calm, private journal app inspired by the Stitch `Daily Reflections Journal` template. The product direction is a minimalist editorial writing space with timeline browsing, mood insights, and gentle AI assistance that helps users reflect without taking over their voice.

## Planned Stack

- Vite + React + TypeScript for the web/PWA frontend.
- Supabase for authentication, database, row-level security, and backend project hosting.
- OpenAI through a Supabase Edge Function for quiet assist features like title, mood, tag, and reflection-question suggestions.

## Local Setup

Install dependencies and start the Vite dev server:

```bash
npm install
npm run dev
```

Local development uses environment variables from `.env.local`.

Create `.env.local` from the committed example file:

```bash
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```

Use the Supabase project ref when linking local Supabase tooling:

```bash
jyjdrdzwhkhdlvzcyyuk
```

## Supabase Setup

The database schema lives in `supabase/migrations`, and the quiet AI assist backend lives in `supabase/functions/ai-assist-entry`.

```bash
supabase login
supabase link --project-ref jyjdrdzwhkhdlvzcyyuk
supabase db push
supabase functions deploy ai-assist-entry
```

Set these Supabase function secrets before using AI assist:

```bash
supabase secrets set OPENAI_API_KEY=...
supabase secrets set OPENAI_MODEL=gpt-4.1-mini
```

## Checks

```bash
npm run lint
npm run build
```

## Secret Safety

Do not commit real secrets or local environment files. Keep Supabase anon keys, OpenAI keys, and any service role keys out of Git. Browser-safe values belong in `.env.local`; server-only secrets belong in Supabase project secrets.
