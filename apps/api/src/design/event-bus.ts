import { EventEmitter } from 'node:events';
import { DesignRepository } from '../db/repositories.js';

type ListenerPayload = { id: number; event: string; data: Record<string, unknown> };

const emitter = new EventEmitter();
emitter.setMaxListeners(100);

export async function emitDesignEvent(
  planId: string,
  event: 'design.changed' | 'agent' | 'design.closed',
  data: Record<string, unknown>,
  repo = new DesignRepository()
): Promise<ListenerPayload> {
  const id = await repo.recordEvent(planId, event, data);
  const full: ListenerPayload = { id, event, data: { ...data, id: String(id) } };
  emitter.emit(`plan:${planId}`, full);
  return full;
}

export function formatSseFrame(id: number | string, event: string, data: Record<string, unknown>): string {
  return `id: ${id}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export function createDesignStreamResponse(
  planId: string,
  lastEventIdHeader: string | null | undefined,
  repo = new DesignRepository(),
  abortSignal?: AbortSignal
): Response {
  const encoder = new TextEncoder();
  const hasLastEventId = typeof lastEventIdHeader === 'string' && /^\d+$/.test(lastEventIdHeader.trim());
  const parsedLastId = hasLastEventId ? Number(lastEventIdHeader!.trim()) : null;

  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (id: number | string, event: string, data: Record<string, unknown>) => {
        try {
          controller.enqueue(encoder.encode(formatSseFrame(id, event, data)));
        } catch {
          // stream already closed
        }
      };

      const project = await repo.getProject(planId);
      const revision = project?.revision ?? 'sha256-0000000000000000';

      if (parsedLastId !== null) {
        const missed = await repo.getEventsAfter(planId, parsedLastId);
        for (const ev of missed) {
          send(ev.id, ev.event, ev.data);
        }
      } else {
        const cursor = String(await repo.getLatestEventId(planId));
        send(cursor, 'design.ready', {
          cursor,
          revision,
          pages: {},
          events: [],
        });
      }

      const listener = (payload: ListenerPayload) => {
        send(payload.id, payload.event, payload.data);
      };
      emitter.on(`plan:${planId}`, listener);

      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: keepalive\n\n`));
        } catch {
          if (cleanup) cleanup();
        }
      }, 25000);
      heartbeat.unref?.();

      const onAbort = () => {
        cleanup?.();
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      cleanup = () => {
        clearInterval(heartbeat);
        emitter.off(`plan:${planId}`, listener);
        if (abortSignal) abortSignal.removeEventListener('abort', onAbort);
      };

      if (abortSignal) {
        if (abortSignal.aborted) onAbort();
        else abortSignal.addEventListener('abort', onAbort, { once: true });
      }
    },
    cancel() {
      if (cleanup) cleanup();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
    },
  });
}
