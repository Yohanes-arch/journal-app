# Reflect Journal App

Reflect is a calm, private journal app inspired by the Stitch `Daily Reflections Journal` template. The product direction is a minimalist editorial writing space with timeline browsing, mood insights, and gentle AI assistance that helps users reflect without taking over their voice.

Current V5 work adds a rich writing surface, private image attachments, local draft recovery, calendar browsing, archive export, tag management, manual AI-powered reflections, and saved chat-to-journal drafting.

## Planned Stack

- Vite + React + TypeScript for the web/PWA frontend.
- Tiptap for rich entry editing.
- Supabase for authentication, database, row-level security, private Storage attachments, and backend project hosting.
- NVIDIA, OpenAI, or Gemini through Supabase Edge Functions for manual AI reflections and chat-to-journal drafting.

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

The database schema lives in `supabase/migrations`, and AI backends live in `supabase/functions`.

```bash
supabase login
supabase link --project-ref jyjdrdzwhkhdlvzcyyuk
supabase db push
supabase functions deploy reflect-entry
supabase functions deploy chat-journal
supabase functions deploy conversation-to-entry
```

The rich editor migration also creates a private `entry-attachments` Storage bucket. Uploaded images are stored under the signed-in user id and protected by Storage RLS policies.

Set one provider secret before using AI reflections or chat-to-journal. NVIDIA is preferred when `NVIDIA_API_KEY` exists:

```bash
supabase secrets set NVIDIA_API_KEY=...
```

Optional NVIDIA model override:

```bash
supabase secrets set NVIDIA_MODEL=minimaxai/minimax-m3
```

OpenAI is also supported:

```bash
supabase secrets set OPENAI_API_KEY=...
```

Optional OpenAI model override:

```bash
supabase secrets set OPENAI_MODEL=gpt-4o-mini
```

Gemini fallback also remains supported:

```bash
supabase secrets set GEMINI_API_KEY=...
```

Optional model override:

```bash
supabase secrets set GEMINI_MODEL=gemini-3.5-flash
```

Optional explicit provider override:

```bash
supabase secrets set AI_REFLECTION_PROVIDER=nvidia
```

Do not add AI provider keys to Vite env vars. The browser calls Supabase, and the Edge Function reads server-side secrets.

## Checks

```bash
npm run lint
npm run build
```

## Secret Safety

Do not commit real secrets or local environment files. Keep Supabase anon keys, NVIDIA keys, OpenAI keys, Gemini keys, and any service role keys out of Git. Browser-safe values belong in `.env.local`; server-only secrets belong in Supabase project secrets.
