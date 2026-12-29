/**
 * Encoder matching observed wire protocol on POST /api/plan/chat:
 *   content-type: text/event-stream
 *   x-vercel-ai-ui-message-stream: v1
 *   cache-control: no-cache
 *   x-accel-buffering: no
 */
export function formatStreamEvent(payload: Record<string, unknown>): string {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

export function createAiStreamResponse(
  run: (emit: (event: Record<string, unknown>) => void) => Promise<void>
): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(formatStreamEvent(event)));
      };
      try {
        await run(emit);
      } catch (err) {
        emit({ type: 'error', errorText: err instanceof Error ? err.message : String(err) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'x-vercel-ai-ui-message-stream': 'v1',
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
    },
  });
}

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
