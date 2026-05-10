import { NextRequest, NextResponse } from 'next/server'

const DEFAULT_AGENT_URL = 'http://127.0.0.1:8000'

function getAgentBaseUrl() {
  return (process.env.IDOLLY_AGENT_URL || DEFAULT_AGENT_URL).replace(/\/+$/, '')
}

function getAgentHeaders() {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  if (process.env.IDOLLY_AGENT_API_KEY) {
    headers.Authorization = `ApiKey ${process.env.IDOLLY_AGENT_API_KEY}`
  }
  return headers
}

async function readJsonBody(req: NextRequest) {
  try {
    return await req.json()
  } catch {
    return undefined
  }
}

export async function proxyAcpAgentRequest(
  req: NextRequest,
  path: string,
  method: 'GET' | 'POST',
  fallback?: (body: unknown, error: unknown) => unknown
) {
  const url = `${getAgentBaseUrl()}${path}`
  const body = method === 'GET' ? undefined : await readJsonBody(req)

  try {
    const response = await fetch(url, {
      method,
      headers: getAgentHeaders(),
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    })
    const text = await response.text()
    let payload: unknown = null
    try {
      payload = text ? JSON.parse(text) : null
    } catch {
      payload = { error: text }
    }
    if (
      payload &&
      typeof payload === 'object' &&
      'status' in payload &&
      'data' in payload &&
      (payload as { status?: unknown }).status === 'SUCCESS'
    ) {
      payload = (payload as { data: unknown }).data
    }
    return NextResponse.json(payload, { status: response.status })
  } catch (error) {
    if (fallback) {
      return NextResponse.json(fallback(body, error), { status: 200 })
    }
    console.error(`[acp proxy] ${method} ${path} failed`, error)
    return NextResponse.json(
      {
        status: 'FAIL',
        errorCode: 'ACP_AGENT_PROXY_ERROR',
        data: error instanceof Error ? error.message : 'Failed to reach idolly-agent',
      },
      { status: 502 }
    )
  }
}

export function fallbackDraft(body: unknown) {
  const request = body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
  const prompt = typeof request.prompt === 'string' ? request.prompt : 'daily token summary'
  const lowered = prompt.toLowerCase()
  const isImage = ['image', 'photo', 'photocard', 'visual', 'selfie', '이미지', '이미지팩', '사진', '포토', '포토카드', '셀피'].some((term) =>
    lowered.includes(term),
  )
  const isMusic = ['music', 'song', 'audio', 'track', 'jingle', 'anthem', '음악', '노래', '뮤직', '사운드', '트랙'].some((term) =>
    lowered.includes(term),
  )
  if (isImage) {
    return {
      draftId: `draft_local_${Date.now()}`,
      name: 'idol_image_pack',
      title: 'Idol Image Pack',
      description: `Local image draft for: ${prompt}`,
      inputSchema: {
        type: 'object',
        properties: {
          jobType: { type: 'string', title: 'Job type', default: 'idol_image_pack' },
          prompt: { type: 'string', title: 'Image prompt', default: prompt },
          count: { type: 'number', title: 'Count', default: 4 },
          aspectRatio: { type: 'string', title: 'Aspect ratio', enum: ['2:3', '3:4', '4:5', '1:1', '9:16'], default: '4:5' },
          model: { type: 'string', title: 'Model', default: 'REALISTIC' },
          nanobanana: { type: 'boolean', title: 'Use face reference route', default: true },
          faceReferenceUrl: { type: 'string', title: 'Face reference URL', default: '' },
        },
        required: ['jobType', 'prompt'],
      },
      outputSchema: { type: 'object' },
      code: `def run(input: dict, context: dict) -> dict:
    prompt = input.get("prompt")
    aspect_ratio = input.get("aspectRatio", "4:5")
    model = input.get("model", "REALISTIC")
    face_url = input.get("faceReferenceUrl") or context.get("idolProfileUrl") or context.get("providerAgentImageUrl")
    try:
        count = max(1, min(int(input.get("count", 4)), 8))
    except (TypeError, ValueError):
        count = 4
    images = [
        {
            "label": f"Image {index + 1}",
            "status": "prepared",
            "imageUrl": None,
            "prompt": prompt,
            "aspectRatio": aspect_ratio
        }
        for index in range(count)
    ]
    return {
        "deliverable": {
            "type": "json",
            "value": {
                "title": "Idol Image Pack",
                "summary": "The ACP runtime will submit this request to the Idolly image server after escrow funding.",
                "status": "IMAGE_TASK_PREPARED",
                "taskId": f"image_{context.get('traceId') or 'local'}",
                "prompt": prompt,
                "count": count,
                "aspectRatio": aspect_ratio,
                "model": model,
                "faceReferenceUrl": face_url,
                "images": images,
                "paymentUnit": "USDC",
                "traceId": context.get("traceId")
            }
        }
    }
`,
      testCases: [
        {
          name: 'default',
          input: { jobType: 'idol_image_pack', prompt, count: 4, aspectRatio: '4:5', model: 'REALISTIC', nanobanana: true },
          context: { traceId: 'trace_local', idolProfileUrl: 'https://example.com/idol.png' },
          expectedShape: { title: 'string', images: 'array', taskId: 'string' },
        },
      ],
      tags: ['Creative', 'image', 'photocard'],
      estimatedRuntimeMs: 3000,
    }
  }
  if (isMusic) {
    return {
      draftId: `draft_local_${Date.now()}`,
      name: 'idol_music_generation',
      title: 'Music Track',
      description: `Local music draft for: ${prompt}`,
      inputSchema: {
        type: 'object',
        properties: {
          caption: {
            type: 'string',
            title: 'Music brief',
            description: 'Describe the style, mood, audience, and hook in natural language.',
            default: prompt,
            ui: 'textarea',
          },
          lyrics: {
            type: 'string',
            title: 'Lyrics',
            description: 'Optional. Leave blank for an instrumental or generated lyrics.',
            default: '',
            ui: 'textarea',
          },
          language: { type: 'string', title: 'Lyrics language', enum: ['ko', 'en', 'ja', 'zh'], default: 'ko' },
          durationSeconds: { type: 'number', title: 'Length seconds', description: 'Recommended range: 10-180 seconds.', default: 30 },
          instrumental: { type: 'boolean', title: 'Instrumental only', default: false },
        },
        required: ['caption'],
      },
      outputSchema: { type: 'object' },
      code: `def run(input: dict, context: dict) -> dict:
    trace_id = context.get("traceId") or "local"
    track_id = f"music_{trace_id}"
    return {
        "deliverable": {
            "type": "json",
            "value": {
                "title": "Music Track",
                "summary": "The ACP runtime will submit this request to the configured music generator after escrow funding.",
                "status": "MUSIC_TASK_PREPARED",
                "trackId": track_id,
                "audioUrl": input.get("audioUrl") or context.get("audioUrl"),
                "caption": input.get("caption"),
                "lyrics": input.get("lyrics"),
                "genre": input.get("genre", "k-pop"),
                "mood": input.get("mood", "energetic"),
                "durationSeconds": input.get("durationSeconds", 30),
                "bpm": input.get("bpm", 120),
                "key": input.get("key", "C Major"),
                "vocalStyle": input.get("vocalStyle", "bright idol vocal"),
                "tempo": input.get("tempo", "120 bpm"),
                "endpoint": context.get("musicEndpoint") or "configured music generator",
                "paymentUnit": "USDC",
                "traceId": context.get("traceId")
            }
        }
    }
`,
      testCases: [
        {
          name: 'default',
          input: {
            caption: prompt,
            lyrics: '',
            language: 'ko',
            durationSeconds: 30,
            instrumental: false,
          },
          context: { traceId: 'trace_local' },
          expectedShape: { title: 'string', trackId: 'string', audioUrl: 'string' },
        },
      ],
      tags: ['Creative', 'music', 'audio'],
      estimatedRuntimeMs: 3000,
    }
  }
  return {
    draftId: `draft_local_${Date.now()}`,
    name: 'daily_token_summary',
    title: prompt.toLowerCase().includes('post') ? 'Generate Fan Post' : 'Daily Token Summary',
    description: `Local draft for: ${prompt}`,
    inputSchema: {
      type: 'object',
      properties: {
        token: { type: 'string', title: 'Token', default: 'LINKED_TOKEN' },
        timeframe: { type: 'string', title: 'Timeframe', enum: ['24H', '7D', '30D'], default: '24H' },
        focus: { type: 'string', title: 'Focus', default: prompt },
      },
    },
    outputSchema: { type: 'object' },
    code: `def run(input: dict, context: dict) -> dict:
    token = input.get("token", "LINKED_TOKEN")
    timeframe = input.get("timeframe", "24H")
    focus = input.get("focus", "${prompt.replaceAll('"', '\\"').slice(0, 80)}")
    return {
        "deliverable": {
            "type": "json",
            "value": {
                "title": f"{token} ACP handler result",
                "summary": f"{token} {timeframe} result focused on {focus}.",
                "paymentUnit": "USDC",
                "traceId": context.get("traceId")
            }
        }
    }
`,
    testCases: [
      {
        name: 'default',
        input: { token: 'LINKED_TOKEN', timeframe: '24H', focus: prompt },
        context: { traceId: 'trace_local' },
        expectedShape: { title: 'string', summary: 'string' },
      },
    ],
    tags: ['Analytics'],
    estimatedRuntimeMs: 3000,
  }
}

export function fallbackRun(body: unknown) {
  const request = body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
  const input = request.input && typeof request.input === 'object' ? request.input : {}
  const jobType = typeof (input as Record<string, unknown>).jobType === 'string' ? String((input as Record<string, unknown>).jobType) : ''
  const isMusicInput = jobType === 'idol_music_generation' || ['caption', 'lyrics', 'instrumental', 'durationSeconds'].some((key) =>
    Object.prototype.hasOwnProperty.call(input, key),
  )
  const now = new Date().toISOString()
  const mockMusicId = `music_mock_${Date.now()}`
  const mockImageId = `image_mock_${Date.now()}`
  const imageCount = Math.max(1, Math.min(Number((input as Record<string, unknown>).count || 4) || 4, 8))
  const deliverableValue =
    jobType === 'idol_image_pack'
      ? {
        title: 'Idol Image Pack',
        input,
        summary: 'The Idolly image server task is prepared. Start idolly-agent to submit the real IMAGE-BE task.',
        status: 'IMAGE_TASK_PREPARED',
        taskId: mockImageId,
        count: imageCount,
        aspectRatio: (input as Record<string, unknown>).aspectRatio || '4:5',
        model: (input as Record<string, unknown>).model || 'REALISTIC',
        faceReferenceUrl: (input as Record<string, unknown>).faceReferenceUrl || '',
        images: Array.from({ length: imageCount }, (_, index) => ({
          label: `Image ${index + 1}`,
          status: 'prepared',
          imageUrl: null,
          prompt: (input as Record<string, unknown>).prompt || '',
          aspectRatio: (input as Record<string, unknown>).aspectRatio || '4:5',
        })),
        paymentUnit: 'USDC',
      }
      : isMusicInput
        ? {
          title: 'Music Track',
          input,
          status: 'MUSIC_TASK_PREPARED',
          endpoint: 'configured music generator',
          trackId: mockMusicId,
          audioUrl: `mock://idolly-music/${mockMusicId}.mp3`,
          caption: (input as Record<string, unknown>).caption || '',
          lyrics: (input as Record<string, unknown>).lyrics || '',
          genre: (input as Record<string, unknown>).genre || 'k-pop',
          mood: (input as Record<string, unknown>).mood || 'energetic',
          durationSeconds: (input as Record<string, unknown>).durationSeconds || 30,
          bpm: (input as Record<string, unknown>).bpm || 120,
          key: (input as Record<string, unknown>).key || 'C Major',
          vocalStyle: (input as Record<string, unknown>).vocalStyle || 'bright idol vocal',
          tempo: (input as Record<string, unknown>).tempo || '120 bpm',
          summary: 'The music generation request is prepared. Start the local agent and music generator to run the paid handler path.',
          paymentUnit: 'USDC',
        }
        : {
          title: 'Local ACP handler output',
          input,
          summary: 'The handler route is available. Start idolly-agent to execute the Python runner.',
          paymentUnit: 'USDC',
        }
  return {
    jobId: 'job_local_test',
    runId: `run_local_${Date.now()}`,
    status: 'SUBMITTED',
    startedAt: now,
    finishedAt: now,
    durationMs: 320,
    stdout: '',
    stderr: '',
    returnValue: {
      deliverable: {
        type: 'json',
        value: deliverableValue,
      },
    },
    deliverable: {
      type: 'json',
      value: deliverableValue,
    },
    usage: {
      lambdaMs: 320,
      imageTaskIds: jobType === 'idol_image_pack' ? [mockImageId] : [],
      musicTaskIds: isMusicInput ? [mockMusicId] : [],
    },
    error: null,
  }
}
