import { useState } from 'react';
import { Check, Sparkles } from 'lucide-react';

interface QuickQuestionsInput {
  questions: Array<{ question: string; options: string[] }>;
  template?: {
    reason: string;
    recommended: string;
    options: Array<{ slug: string; title: string; blurb: string; includes: string[] }>;
  };
}

export function QuickQuestionsCard({
  input,
  disabled,
  onSubmit,
}: {
  input: QuickQuestionsInput;
  disabled?: boolean;
  onSubmit: (answers: Record<string, string>, templateSlug?: string) => void;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    input.questions.forEach((q, idx) => { init[`q${idx}`] = q.options[0] ?? ''; });
    return init;
  });
  const [tplSlug, setTplSlug] = useState<string>(input.template?.recommended ?? '');

  return (
    <div style={{ marginTop: 10, padding: 14, borderRadius: 'var(--r-lg)', background: 'var(--cd-surface-tray)', border: '1px solid var(--cd-hairline)', display: 'flex', flexDirection: 'column', gap: 12 }}>
      {input.questions.map((q, idx) => (
        <div key={idx}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6, color: 'var(--cd-on-surface)' }}>
            {idx + 1}. {q.question}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {q.options.map((opt) => {
              const selected = answers[`q${idx}`] === opt;
              return (
                <button
                  key={opt}
                  disabled={disabled}
                  onClick={() => setAnswers((prev) => ({ ...prev, [`q${idx}`]: opt }))}
                  style={{
                    all: 'unset',
                    cursor: disabled ? 'default' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '9px 12px',
                    borderRadius: 10,
                    fontSize: 13,
                    background: selected ? 'var(--cd-tint)' : 'var(--cd-surface-card)',
                    border: `1px solid ${selected ? 'var(--cd-primary)' : 'var(--cd-hairline)'}`,
                    color: selected ? 'var(--cd-primary)' : 'var(--cd-on-surface)',
                    fontWeight: selected ? 600 : 400,
                  }}
                >
                  <Check size={14} style={{ opacity: selected ? 1 : 0.15 }} />
                  <span>{opt}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}

      {input.template && (
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
            4. Starter Template <span style={{ color: 'var(--cd-on-surface-variant)', fontWeight: 400 }}>({input.template.reason})</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            {input.template.options.map((opt) => {
              const active = tplSlug === opt.slug;
              return (
                <button
                  key={opt.slug}
                  disabled={disabled}
                  onClick={() => setTplSlug(opt.slug)}
                  style={{
                    all: 'unset',
                    cursor: disabled ? 'default' : 'pointer',
                    padding: 10,
                    borderRadius: 10,
                    background: active ? 'var(--cd-tint)' : 'var(--cd-surface-card)',
                    border: `1px solid ${active ? 'var(--cd-primary)' : 'var(--cd-hairline)'}`,
                  }}
                >
                  <div style={{ fontSize: 12.5, fontWeight: 600, color: active ? 'var(--cd-primary)' : 'var(--cd-on-surface)' }}>{opt.title}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--cd-on-surface-variant)', marginTop: 2 }}>{opt.blurb}</div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {!disabled && (
        <button className="dv-btn dv-btn-primary" onClick={() => onSubmit(answers, tplSlug || undefined)}>
          <Sparkles size={14} /> Kirim Jawaban
        </button>
      )}
    </div>
  );
}
