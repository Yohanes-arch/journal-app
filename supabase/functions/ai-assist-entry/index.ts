const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

type AssistRequest = {
  title?: string
  bodyMarkdown?: string
  mood?: string
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    status,
  })
}

async function assertAuthenticated(req: Request) {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const authorization = req.headers.get('Authorization')

  if (!supabaseUrl || !anonKey || !authorization) {
    return false
  }

  const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: {
      Authorization: authorization,
      apikey: anonKey,
    },
  })

  return response.ok
}

function extractOutputText(payload: Record<string, unknown>) {
  if (typeof payload.output_text === 'string') {
    return payload.output_text
  }

  const output = payload.output
  if (!Array.isArray(output)) {
    return ''
  }

  return output
    .flatMap((item) => {
      if (!item || typeof item !== 'object' || !('content' in item)) {
        return []
      }

      const content = (item as { content?: unknown }).content
      return Array.isArray(content) ? content : []
    })
    .map((part) => {
      if (!part || typeof part !== 'object') {
        return ''
      }

      const textPart = part as { text?: unknown; output_text?: unknown }
      if (typeof textPart.text === 'string') {
        return textPart.text
      }
      if (typeof textPart.output_text === 'string') {
        return textPart.output_text
      }
      return ''
    })
    .join('')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405)
  }

  const authenticated = await assertAuthenticated(req)
  if (!authenticated) {
    return jsonResponse({ error: 'Unauthorized' }, 401)
  }

  const apiKey = Deno.env.get('OPENAI_API_KEY')
  if (!apiKey) {
    return jsonResponse({ error: 'OPENAI_API_KEY is not configured' }, 503)
  }

  const body = (await req.json()) as AssistRequest
  const bodyMarkdown = body.bodyMarkdown?.trim()

  if (!bodyMarkdown) {
    return jsonResponse({ error: 'Entry body is required' }, 400)
  }

  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: Deno.env.get('OPENAI_MODEL') ?? 'gpt-4.1-mini',
      input: [
        {
          role: 'system',
          content:
            'You help with private journaling. Preserve user voice. Return concise, gentle suggestions only.',
        },
        {
          role: 'user',
          content: [
            `Current title: ${body.title || 'Untitled'}`,
            `Current mood: ${body.mood || 'serene'}`,
            'Journal entry:',
            bodyMarkdown.slice(0, 5000),
          ].join('\n'),
        },
      ],
      text: {
        format: {
          type: 'json_schema',
          name: 'journal_assist',
          strict: true,
          schema: {
            type: 'object',
            additionalProperties: false,
            properties: {
              title: { type: 'string' },
              mood: {
                type: 'string',
                enum: [
                  'serene',
                  'joyful',
                  'reflective',
                  'heavy',
                  'anxious',
                  'grateful',
                ],
              },
              tags: {
                type: 'array',
                items: { type: 'string' },
                minItems: 1,
                maxItems: 5,
              },
              reflection_question: { type: 'string' },
            },
            required: ['title', 'mood', 'tags', 'reflection_question'],
          },
        },
      },
    }),
  })

  const payload = (await response.json()) as Record<string, unknown>

  if (!response.ok) {
    return jsonResponse({ error: payload }, response.status)
  }

  const outputText = extractOutputText(payload)
  if (!outputText) {
    return jsonResponse({ error: 'OpenAI response was empty' }, 502)
  }

  return jsonResponse(JSON.parse(outputText))
})
