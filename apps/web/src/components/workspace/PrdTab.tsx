import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Edit3, GitCompare, RefreshCw, Save, Sparkles, X } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import mermaid from 'mermaid';
import type { PlanDocument } from '@desainview/shared';

mermaid.initialize({
  startOnLoad: false,
  theme: 'base',
  securityLevel: 'strict',
  suppressErrorRendering: true,
  themeVariables: {
    primaryColor: '#DCEBFD',
    primaryTextColor: '#0B1220',
    primaryBorderColor: '#1257E3',
    lineColor: '#5A6475',
    secondaryColor: '#EEF2F8',
    tertiaryColor: '#FCFCFE',
    fontFamily: 'Inter, system-ui, sans-serif',
  },
});

function sanitizeMermaidChart(raw: string): string {
  let text = raw.replace(/\r\n/g, '\n').trim();
  // Repair common LLM erDiagram truncation (unclosed entity block)
  if (/^\s*erDiagram\b/i.test(text)) {
    const opens = (text.match(/\{/g) || []).length;
    const closes = (text.match(/\}/g) || []).length;
    if (opens > closes) {
      // Remove the last truncated attribute line if it lacks a complete "type name" pair
      const lines = text.split('\n');
      while (lines.length > 0 && !/^\s*[A-Za-z_][\w-]*\s+[A-Za-z_][\w-]*/.test(lines[lines.length - 1]) && !lines[lines.length - 1].includes('{')) {
        lines.pop();
      }
      text = `${lines.join('\n')}\n${'}\n'.repeat(opens - closes)}`;
    }
  }
  // Quote flowchart/graph node labels inside [...] that contain slashes or parentheses
  if (/^\s*(flowchart|graph)\b/i.test(text)) {
    text = text.replace(/\[([^\]"\n]+)\]/g, (full, inner: string) => {
      if (inner.startsWith('(') && inner.endsWith(')')) return full; // DB cylinder [(Label)]
      if (/[\/():&]/.test(inner)) {
        return `["${inner.replace(/"/g, "'").trim()}"]`;
      }
      return full;
    });
  }
  return text;
}

function MermaidBlock({ chart }: { chart: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);
    const cleaned = sanitizeMermaidChart(chart);
    const id = `mmd_${Math.random().toString(36).slice(2, 9)}`;

    (async () => {
      try {
        await mermaid.parse(cleaned);
        const { svg } = await mermaid.render(id, cleaned);
        if (active && ref.current) {
          ref.current.innerHTML = svg;
        }
      } catch {
        // Remove any stray error node Mermaid may have appended to body
        document.getElementById(`d${id}`)?.remove();
        document.getElementById(id)?.remove();
        if (active) setFailed(true);
      }
    })();

    return () => { active = false; };
  }, [chart]);

  if (failed) {
    return (
      <div style={{ margin: '18px 0', padding: 16, borderRadius: 'var(--r-md)', background: 'var(--cd-surface-tray)', border: '1px solid var(--cd-hairline)' }}>
        <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--cd-on-surface-variant)', marginBottom: 8 }}>
          Diagram belum dapat dirender (kode terpotong atau format perlu dirapikan)
        </div>
        <pre style={{ margin: 0, maxHeight: 220, overflow: 'auto', fontSize: 11.5 }}>
          <code>{chart}</code>
        </pre>
      </div>
    );
  }

  return (
    <div ref={ref} style={{ margin: '18px 0', padding: 18, borderRadius: 'var(--r-md)', background: 'var(--cd-surface-tray)', border: '1px solid var(--cd-hairline)', overflowX: 'auto' }} />
  );
}

function computeLineDiff(prevText: string, nextText: string) {
  const a = prevText.split('\n');
  const b = nextText.split('\n');
  const bSet = new Set(b);
  const aSet = new Set(a);
  const lines: Array<{ kind: 'same' | 'add' | 'del'; text: string }> = [];
  for (const line of a) if (!bSet.has(line)) lines.push({ kind: 'del', text: line });
  for (const line of b) lines.push({ kind: aSet.has(line) ? 'same' : 'add', text: line });
  return lines;
}

export function PrdTab({
  planId,
  documents,
  readOnly,
  busy,
  onGenerate,
  onSave,
  onReconcile,
}: {
  planId: string;
  documents: PlanDocument[];
  readOnly?: boolean;
  busy: boolean;
  onGenerate: () => void;
  onSave: (contentMd: string, note: string) => void;
  onReconcile: () => void;
}) {
  const prds = documents.filter((d) => d.docType === 'prd');
  const [selectedVersion, setSelectedVersion] = useState<number>(prds[0]?.version ?? 1);
  const [editing, setEditing] = useState(false);
  const [showDiff, setShowDiff] = useState(false);
  const [draft, setDraft] = useState('');
  const [note, setNote] = useState('');
  const [scrollPct, setScrollPct] = useState(0);

  const activeDoc = prds.find((d) => d.version === selectedVersion) ?? prds[0] ?? null;
  const prevDoc = activeDoc ? prds.find((d) => d.version === activeDoc.version - 1) ?? null : null;

  const headings = useMemo(() => {
    if (!activeDoc) return [];
    return Array.from(activeDoc.contentMd.matchAll(/^(#{1,3})\s+(.+)$/gm)).map((m) => ({ level: m[1].length, title: m[2].trim() }));
  }, [activeDoc?.id, activeDoc?.contentMd]);

  const diffLines = useMemo(() => (showDiff && activeDoc && prevDoc ? computeLineDiff(prevDoc.contentMd, activeDoc.contentMd) : []), [showDiff, activeDoc?.id, prevDoc?.id]);

  useEffect(() => {
    if (prds[0]) setSelectedVersion(prds[0].version);
  }, [prds.length]);

  if (!activeDoc) {
    return (
      <div style={{ padding: 56, textAlign: 'center' }}>
        <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 500, margin: 0 }}>Belum ada dokumen PRD</h3>
        <p style={{ color: 'var(--cd-on-surface-variant)', maxWidth: 420, margin: '8px auto 20px' }}>
          Generate PRD terstruktur 7 bagian (<code>Overview</code> s.d. <code>Tech Stack</code>) lengkap dengan diagram Mermaid.
        </p>
        {!readOnly && (
          <button className="dv-btn dv-btn-primary" disabled={busy} onClick={onGenerate}>
            <Sparkles size={15} /> {busy ? 'Menulis PRD...' : 'Generate PRD Sekarang'}
          </button>
        )}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: 'var(--cd-surface-card)' }}>
      <div style={{ padding: '10px 18px', borderBottom: '1px solid var(--cd-hairline)', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <select
          value={activeDoc.version}
          onChange={(e) => { setSelectedVersion(Number(e.target.value)); setShowDiff(false); }}
          style={{ background: 'var(--cd-surface-tray)', border: '1px solid var(--cd-hairline)', borderRadius: 999, padding: '6px 12px', fontSize: 12.5, fontWeight: 500 }}
        >
          {prds.map((d) => <option key={d.id} value={d.version}>Versi {d.version} ({d.createdBy})</option>)}
        </select>
        {prevDoc && (
          <button className={`dv-btn ${showDiff ? 'dv-btn-primary' : ''}`} style={{ minHeight: 36, padding: '0 12px', fontSize: 12.5 }} onClick={() => setShowDiff((v) => !v)}>
            <GitCompare size={13} /> Diff vs v{prevDoc.version}
          </button>
        )}
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {!readOnly && !editing && (
            <>
              <button className="dv-btn" style={{ minHeight: 36, padding: '0 14px', fontSize: 12.5 }} onClick={() => { setDraft(activeDoc.contentMd); setNote('Revisi PRD'); setEditing(true); setShowDiff(false); }}>
                <Edit3 size={13} /> Edit
              </button>
              <button className="dv-btn" style={{ minHeight: 36, padding: '0 14px', fontSize: 12.5 }} disabled={busy} onClick={onReconcile}>
                <RefreshCw size={13} /> Reconcile
              </button>
            </>
          )}
          {!readOnly && (
            <>
              <a className="dv-btn" style={{ minHeight: 36, padding: '0 14px', fontSize: 12.5, textDecoration: 'none' }} href={`/api/plan/${planId}/export/prd.md`}>
                <Download size={13} /> .md
              </a>
              <a className="dv-btn" style={{ minHeight: 36, padding: '0 14px', fontSize: 12.5, textDecoration: 'none' }} href={`/api/plan/${planId}/export/bundle.zip`}>
                <Download size={13} /> .zip
              </a>
            </>
          )}
        </div>
      </div>

      <div style={{ flex: 1, position: 'relative', minHeight: 0 }}>
        <div
          onScroll={(e) => {
            const el = e.currentTarget;
            setScrollPct(Math.min(1, Math.max(0, el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight))));
          }}
          style={{ height: '100%', overflowY: 'auto', padding: '28px 48px 28px 32px' }}
        >
          {editing ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 840, margin: '0 auto' }}>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Catatan perubahan" style={{ padding: '10px 14px', borderRadius: 12, border: '1px solid var(--cd-hairline-strong)', background: 'var(--cd-surface)' }} />
              <textarea value={draft} onChange={(e) => setDraft(e.target.value)} style={{ minHeight: 460, padding: 16, borderRadius: 14, border: '1px solid var(--cd-hairline-strong)', background: 'var(--cd-surface)', fontFamily: 'var(--font-mono)', fontSize: 13, lineHeight: 1.55 }} />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button className="dv-btn" onClick={() => setEditing(false)}><X size={14} /> Batal</button>
                <button className="dv-btn dv-btn-primary" onClick={() => { onSave(draft, note || 'Edit manual'); setEditing(false); }}><Save size={14} /> Simpan Versi Baru</button>
              </div>
            </div>
          ) : showDiff && prevDoc ? (
            <div style={{ maxWidth: 840, margin: '0 auto', background: 'var(--cd-surface)', border: '1px solid var(--cd-hairline)', borderRadius: 'var(--r-md)', padding: 14, fontFamily: 'var(--font-mono)', fontSize: 12.5 }}>
              {diffLines.map((l, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: '2px 8px',
                    borderRadius: 4,
                    background: l.kind === 'add' ? 'var(--cd-success-container)' : l.kind === 'del' ? 'var(--cd-error-container)' : 'transparent',
                    color: l.kind === 'add' ? 'var(--cd-success)' : l.kind === 'del' ? 'var(--cd-error)' : 'var(--cd-on-surface)',
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {l.kind === 'add' ? '+ ' : l.kind === 'del' ? '- ' : '  '}{l.text}
                </div>
              ))}
            </div>
          ) : (
            <div className="dv-markdown" style={{ maxWidth: 780, margin: '0 auto' }}>
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  code({ className, children }) {
                    const raw = String(children).replace(/\n$/, '');
                    if (className === 'language-mermaid') return <MermaidBlock chart={raw} />;
                    return <code className={className}>{children}</code>;
                  },
                }}
              >
                {activeDoc.contentMd}
              </ReactMarkdown>
            </div>
          )}
        </div>

        {!editing && !showDiff && headings.length > 0 && (
          <div style={{ position: 'absolute', right: 14, top: 28, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6, pointerEvents: 'none' }}>
            {headings.slice(0, 18).map((h, i) => {
              const activeIdx = Math.round(scrollPct * Math.max(0, Math.min(17, headings.length - 1)));
              return (
                <span key={i} style={{ width: h.level === 1 ? 18 : h.level === 2 ? 14 : 9, height: 3, borderRadius: 999, background: i === activeIdx ? 'var(--cd-primary)' : 'rgba(11,18,32,0.16)' }} />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
