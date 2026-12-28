import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { runWorkflow } from '@/lib/agents/orchestrator';
import { checkRateLimit } from '@/lib/rate-limit';
import { getClientIp } from '@/lib/utils';
import type { SSEEvent } from '@/lib/types';

export const maxDuration = 240;
export const dynamic = 'force-dynamic';

const chatRequestSchema = z.object({
  prompt: z.string().min(1).max(6000),
  mode: z.enum(['team', 'fast']).default('team'),
  requireApproval: z.boolean().default(false),
  model: z.string().optional(),
  selectedElement: z
    .object({
      tagName: z.string(),
      componentName: z.string().optional(),
      textContent: z.string(),
      className: z.string(),
      selector: z.string(),
      outerHtmlSnippet: z.string(),
    })
    .optional(),
  errorContext: z
    .object({
      phase: z.enum(['compile', 'runtime']),
      file: z.string().optional(),
      line: z.number().optional(),
      message: z.string(),
      stack: z.string().optional(),
    })
    .optional(),
  approvedPlan: z
    .object({
      planMessageId: z.string(),
      plan: z.object({
        appName: z.string(),
        summary: z.string(),
        designStyle: z.string(),
        storageMode: z.enum(['localStorage', 'cloudDB', 'none']).optional(),
        features: z.array(
          z.object({
            id: z.string(),
            title: z.string(),
            description: z.string(),
            enabled: z.boolean(),
          })
        ),
        collections: z.array(
          z.object({
            name: z.string(),
            fields: z.array(z.string()),
            purpose: z.string(),
          })
        ),
        plannedFiles: z.array(z.string()),
        userNotes: z.string().optional(),
      }),
    })
    .optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id: projectId } = await context.params;
  const customApiKey = req.headers.get('x-gemini-api-key')?.trim() || undefined;
  const clientIp = getClientIp(req.headers);

  const rl = checkRateLimit(clientIp, Boolean(customApiKey));
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `演示环境请求频率受限，请 ${rl.resetInSec} 秒后重试，或在右上角「设置」中填入你的 Google AI Studio API Key 解锁不限次体验。`,
      },
      { status: 429 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: '无效的请求体' }, { status: 400 });
  }

  const parsed = chatRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: '请求参数格式不正确' }, { status: 400 });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const emit = (event: SSEEvent) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          // Stream closed by client
        }
      };

      try {
        await runWorkflow({
          projectId,
          prompt: parsed.data.prompt,
          mode: parsed.data.mode,
          requireApproval: parsed.data.requireApproval,
          preferredModel: parsed.data.model,
          apiKey: customApiKey,
          selectedElement: parsed.data.selectedElement,
          errorContext: parsed.data.errorContext,
          approvedPlan: parsed.data.approvedPlan,
          signal: req.signal,
          emit,
        });
      } catch (err) {
        console.error('[POST /api/projects/[id]/chat]', err);
        emit({
          type: 'error',
          message: err instanceof Error ? err.message : '智能体执行过程中发生未知错误',
        });
      } finally {
        try {
          controller.close();
        } catch {
          // Ignore close errors
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
