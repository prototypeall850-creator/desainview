import { useEffect, useRef, useState } from 'react';
import { Bot, Loader2, Send, User } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { ChatMessage } from '@desainview/shared';
import { QuickQuestionsCard } from './QuickQuestionsCard';
import { OfferPrdCard } from './OfferPrdCard';

export function ChatPanel({
  messages,
  streamingText,
  streamingReasoning,
  isStreaming,
  hasPrd,
  isGeneratingPipeline,
  readOnly,
  onSendMessage,
  onSubmitAnswers,
  onGeneratePrd,
  designRevisionMode,
  onSendDesignRevision,
}: {
  messages: ChatMessage[];
  streamingText: string;
  streamingReasoning: string;
  isStreaming: boolean;
  hasPrd: boolean;
  isGeneratingPipeline: boolean;
  readOnly?: boolean;
  onSendMessage: (text: string) => void;
  onSubmitAnswers: (answers: Record<string, string>, templateSlug?: string) => void;
  onGeneratePrd: () => void;
  designRevisionMode?: boolean;
  onSendDesignRevision?: (text: string) => void;
}) {
  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamingText, streamingReasoning]);

  const handleSend = () => {
    const val = input.trim();
    if (!val || isStreaming) return;
    setInput('');
    if (designRevisionMode && onSendDesignRevision) onSendDesignRevision(val);
    else onSendMessage(val);
  };

  const hasAnswered = messages.some((m) => m.parts.some((p) => p.type === 'tool-offer_prd'));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', borderRight: '1px solid var(--cd-hairline)', background: 'var(--cd-surface-card)' }}>
      <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--cd-hairline)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13.5, fontWeight: 600 }}>
        <span>Percakapan</span>
        {designRevisionMode && <span className="dv-pill dv-pill-accent">Revisi Desain</span>}
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {messages.map((m) => {
          const isUser = m.role === 'user';
          const textPart = m.parts.find((p) => p.type === 'text')?.text ?? '';
          const quickPart = m.parts.find((p) => p.type === 'tool-ask_quick_questions');
          const offerPart = m.parts.find((p) => p.type === 'tool-offer_prd');

          return (
            <div key={m.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <span
                style={{
                  width: 30,
                  height: 30,
                  flexShrink: 0,
                  borderRadius: 10,
                  display: 'grid',
                  placeItems: 'center',
                  background: isUser ? 'var(--cd-surface-tray)' : 'var(--cd-tint)',
                  color: isUser ? 'var(--cd-on-surface)' : 'var(--cd-primary)',
                }}
              >
                {isUser ? <User size={14} /> : <Bot size={14} />}
              </span>
              <div style={{ flex: 1, minWidth: 0, fontSize: 13.5, lineHeight: 1.55 }}>
                {textPart && (
                  <div className="dv-markdown" style={{ fontSize: 13.5 }}>
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{textPart}</ReactMarkdown>
                  </div>
                )}
                {quickPart?.input && (
                  <QuickQuestionsCard input={quickPart.input as never} disabled={readOnly || hasAnswered || isStreaming} onSubmit={onSubmitAnswers} />
                )}
                {offerPart?.input && !readOnly && (
                  <OfferPrdCard reason={String((offerPart.input as { reason?: string }).reason ?? '')} hasPrd={hasPrd} busy={isGeneratingPipeline} onGenerate={onGeneratePrd} />
                )}
                {m.metadata?.model && (
                  <div className="cd-tabular" style={{ marginTop: 6, fontSize: 11.5, color: 'var(--cd-on-surface-variant)' }}>
                    {m.metadata.model}
                    {m.metadata.usage ? ` · ${m.metadata.usage.durationMs}ms · $${m.metadata.usage.costUsd.toFixed(4)}` : ''}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {isStreaming && (
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <span style={{ width: 30, height: 30, flexShrink: 0, borderRadius: 10, display: 'grid', placeItems: 'center', background: 'var(--cd-tint)', color: 'var(--cd-primary)' }}>
              <Loader2 size={14} className="spin" />
            </span>
            <div style={{ flex: 1, fontSize: 13.5 }}>
              {streamingReasoning && <div style={{ fontSize: 12, color: 'var(--cd-on-surface-variant)', marginBottom: 4 }}>{streamingReasoning}</div>}
              <div>{streamingText || 'Memproses dengan AI live...'}</div>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {!readOnly && (
        <div style={{ padding: 12, borderTop: '1px solid var(--cd-hairline)' }}>
          <div style={{ display: 'flex', gap: 8, background: 'var(--cd-surface)', border: '1px solid var(--cd-hairline-strong)', borderRadius: 'var(--r-pill)', padding: '4px 4px 4px 16px' }}>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
              placeholder={designRevisionMode ? 'Minta revisi desain...' : 'Tanya atau minta revisi...'}
              style={{ flex: 1, background: 'transparent', border: 'none', outline: 'none', fontSize: 13.5 }}
            />
            <button className="dv-btn dv-btn-primary" style={{ minHeight: 38, width: 38, padding: 0 }} disabled={isStreaming} onClick={handleSend}>
              <Send size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
