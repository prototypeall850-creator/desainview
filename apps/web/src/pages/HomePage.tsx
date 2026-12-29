import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  FileText,
  Globe,
  History,
  Layers,
  MessageSquare,
  Mic,
  Monitor,
  Palette,
  Plus,
  Search,
  Smartphone,
  Sparkles,
  Terminal,
} from 'lucide-react';
import type { AiModelInfo, DesignSystemPreset, DesignTemplate } from '@desainview/shared';
import { api } from '../lib/api';
import { Header } from '../components/Header';
import { ComposerModal } from '../components/ComposerModal';
import { SyncCodebaseStepper } from '../components/SyncCodebaseStepper';
import { BrandRing } from '../components/clearday/BrandRing';
import { KineticGrid } from '../components/clearday/KineticGrid';
import { Footer } from '../components/clearday/Footer';

export function HomePage({
  aiConfigured,
  aiModel,
  credits,
  onOpenPlan,
}: {
  aiConfigured: boolean;
  aiModel: string;
  credits: number | null;
  onOpenPlan: (id: string, tab?: string) => void;
}) {
  const [composerTab, setComposerTab] = useState<'chat' | 'design'>('chat');
  const [idea, setIdea] = useState('');
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [selectedModel, setSelectedModel] = useState('auto');
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [modelQuery, setModelQuery] = useState('');
  const [compareMode, setCompareMode] = useState(false);
  const [webSearch, setWebSearch] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [models, setModels] = useState<AiModelInfo[]>([]);
  const [templates, setTemplates] = useState<DesignTemplate[]>([]);
  const [systems, setSystems] = useState<DesignSystemPreset[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [selectedSystemId, setSelectedSystemId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [plans, setPlans] = useState<
    Array<{ id: string; title: string; hasDesign: boolean; hasPrd: boolean; hasTaskStage: boolean; updatedAt: string }>
  >([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getModels().then((r) => setModels(r.models)).catch(() => {});
    api.getDesignCatalog().then((r) => {
      setTemplates(r.templates);
      setSystems(r.systems);
    }).catch(() => {});
    api.listPlans().then((r) => setPlans(r.plans)).catch(() => {});
  }, []);

  const minLen = composerTab === 'design' ? 20 : 5;
  const canSubmit = idea.trim().length >= minLen && !submitting;

  const handleSubmit = async () => {
    if (!canSubmit) {
      setError(`Minimal ${minLen} karakter untuk mode ${composerTab === 'design' ? 'Desain' : 'Chat'}.`);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const { planId } = await api.createPlan({
        idea: idea.trim(),
        designFirst: composerTab === 'design',
        viewport,
        templateId: selectedTemplateId,
        designSystemId: selectedSystemId,
        model: selectedModel,
        webSearch,
      });
      onOpenPlan(planId, composerTab === 'design' ? 'design' : undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSubmitting(false);
    }
  };

  const selectedModelInfo = models.find((m) => m.id === selectedModel);
  const filteredModels = models.filter(
    (m) =>
      m.name.toLowerCase().includes(modelQuery.toLowerCase()) ||
      m.id.toLowerCase().includes(modelQuery.toLowerCase()) ||
      m.vendor.toLowerCase().includes(modelQuery.toLowerCase())
  );

  const toggleSpeech = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => { lang: string; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; start: () => void };
      webkitSpeechRecognition?: new () => { lang: string; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; start: () => void };
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      setError('Browser ini belum mendukung dikte suara (Web Speech API).');
      return;
    }
    const r = new Rec();
    r.lang = 'id-ID';
    setListening(true);
    r.onresult = (e) => {
      const txt = e.results?.[0]?.[0]?.transcript ?? '';
      if (txt) setIdea((prev) => (prev ? `${prev} ${txt}` : txt));
    };
    r.onend = () => setListening(false);
    r.start();
  };

  const selectedLabel =
    systems.find((s) => s.id === selectedSystemId)?.name ??
    templates.find((t) => t.id === selectedTemplateId)?.name ??
    'Pilih template';

  return (
    <div id="top" style={{ minHeight: '100vh', background: 'var(--cd-surface)', color: 'var(--cd-on-surface)' }}>
      <Header aiConfigured={aiConfigured} aiModel={aiModel} credits={credits} onSkyMode onHome={() => {}} />

      {/* SIGNATURE 1: Full-Bleed Clearday Sky Panel */}
      <section className="cd-sky-panel">
        <div className="cd-sky-rays">
          <div className="cd-sky-ray left" />
          <div className="cd-sky-ray right" />
        </div>
        <KineticGrid cellSize={80} fadeBottom />
        <div className="cd-sky-halo" />

        <div className="cd-container" style={{ position: 'relative', zIndex: 2, textAlign: 'center', paddingTop: 28 }}>
          <span className="cd-pill-label on-sky" style={{ marginBottom: 18 }}>
            <span className="cd-pill-disc">
              <Sparkles size={12} strokeWidth={2.2} />
            </span>
            Satu Workspace Jernih
          </span>

          <h1 className="cd-display" style={{ maxWidth: 860, margin: '0 auto', color: '#FFFFFF' }}>
            One Clear Plan <BrandRing size={44} onSky spin />
            <br />
            From One Simple Idea
          </h1>

          <p
            style={{
              maxWidth: 560,
              margin: '20px auto 34px',
              fontSize: 'clamp(16px, 0.19vw + 15.3px, 18px)',
              lineHeight: 1.5,
              color: 'var(--cd-on-sky-variant)',
            }}
          >
            Tulis idemu sekali. DesainView langsung menyusun PRD 7 bagian, Roadmap, Task siap-paste, dan prototipe interaktif.
          </p>

          {/* Showpiece Glass-Rimmed Composer */}
          <div style={{ maxWidth: 780, margin: '0 auto', textAlign: 'left' }}>
            {syncOpen ? (
              <div className="cd-glass-rim">
                <div className="cd-glass-face" style={{ padding: 20 }}>
                  <SyncCodebaseStepper onClose={() => setSyncOpen(false)} />
                </div>
              </div>
            ) : (
              <div className="cd-glass-rim">
                <div className="cd-glass-face" style={{ padding: 20 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
                    <div className="cd-segmented">
                      <button data-active={composerTab === 'chat'} onClick={() => setComposerTab('chat')}>
                        <MessageSquare size={14} /> Chat
                      </button>
                      <button data-active={composerTab === 'design'} onClick={() => setComposerTab('design')}>
                        <Palette size={14} /> Desain
                      </button>
                    </div>
                    <span className="dv-pill">
                      <Layers size={13} style={{ color: 'var(--cd-primary)' }} />
                      {composerTab === 'chat' ? 'PRD + Roadmap + Task' : 'Prototype Interaktif'}
                    </span>
                  </div>

                  <textarea
                    value={idea}
                    onChange={(e) => setIdea(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleSubmit();
                    }}
                    placeholder={
                      composerTab === 'chat'
                        ? 'Ceritakan ide aplikasimu... (contoh: Buatkan aplikasi CatatKas UMKM untuk mencatat kas harian warung)'
                        : 'Ceritakan aplikasi yang mau didesain (minimal 20 karakter)...'
                    }
                    style={{
                      width: '100%',
                      minHeight: 112,
                      padding: '12px 14px',
                      borderRadius: 'var(--r-md)',
                      border: '1px solid var(--cd-hairline-strong)',
                      background: 'var(--cd-surface)',
                      color: 'var(--cd-on-surface)',
                      fontSize: 15.5,
                      lineHeight: 1.55,
                      resize: 'vertical',
                      outline: 'none',
                    }}
                  />

                  {error && (
                    <div style={{ marginTop: 10, display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--cd-error)', fontSize: 13 }}>
                      <span>{error}</span>
                    </div>
                  )}

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', position: 'relative' }}>
                      {composerTab === 'chat' ? (
                        <>
                          <div style={{ position: 'relative' }}>
                            <button className="dv-btn" style={{ padding: '0 12px' }} title="Tambah" onClick={() => { setPlusOpen((v) => !v); setModelMenuOpen(false); }}>
                              <Plus size={16} />
                            </button>
                            {plusOpen && (
                              <div className="dv-card" style={{ position: 'absolute', left: 0, bottom: 52, width: 220, padding: 6, zIndex: 30, boxShadow: '0 16px 32px -12px var(--cd-shadow)' }}>
                                <button className="dv-btn dv-btn-ghost" style={{ width: '100%', justifyContent: 'flex-start' }} onClick={() => { setPlusOpen(false); setPickerOpen(true); }}>
                                  <Palette size={14} /> Pakai template
                                </button>
                                <button className="dv-btn dv-btn-ghost" style={{ width: '100%', justifyContent: 'flex-start' }} onClick={() => { setPlusOpen(false); setSyncOpen(true); }}>
                                  <Terminal size={14} /> Hubungkan codebase
                                </button>
                              </div>
                            )}
                          </div>

                          <div style={{ position: 'relative' }}>
                            <button className="dv-btn" onClick={() => { setModelMenuOpen((v) => !v); setPlusOpen(false); }}>
                              <Sparkles size={14} style={{ color: 'var(--cd-primary)' }} />
                              {selectedModelInfo?.name ?? 'Auto'}
                              {compareMode ? ' · Bandingkan' : ''}
                            </button>
                            {modelMenuOpen && (
                              <div className="dv-card" style={{ position: 'absolute', left: 0, bottom: 52, width: 290, padding: 12, zIndex: 30, boxShadow: '0 16px 32px -12px var(--cd-shadow)' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, border: '1px solid var(--cd-hairline-strong)', borderRadius: 10, padding: '8px 10px', marginBottom: 8 }}>
                                  <Search size={14} style={{ color: 'var(--cd-on-surface-variant)' }} />
                                  <input value={modelQuery} onChange={(e) => setModelQuery(e.target.value)} placeholder="Cari model..." style={{ border: 'none', outline: 'none', width: '100%', fontSize: 13, background: 'transparent' }} />
                                </div>
                                <label style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: 'var(--cd-on-surface-variant)', marginBottom: 8, cursor: 'pointer' }}>
                                  <span>Bandingkan model</span>
                                  <input type="checkbox" checked={compareMode} onChange={(e) => setCompareMode(e.target.checked)} />
                                </label>
                                <div style={{ maxHeight: 190, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                                  {filteredModels.map((m) => (
                                    <button
                                      key={m.id}
                                      className={`dv-btn ${selectedModel === m.id ? 'dv-btn-primary' : 'dv-btn-ghost'}`}
                                      style={{ justifyContent: 'space-between', minHeight: 38, padding: '0 12px', fontSize: 13 }}
                                      onClick={() => { setSelectedModel(m.id); setModelMenuOpen(false); }}
                                    >
                                      <span style={{ textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.name}</span>
                                      <span style={{ fontSize: 11, opacity: 0.8, flexShrink: 0 }}>
                                        {m.tier}
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>

                          <button className={`dv-btn ${webSearch ? 'dv-btn-primary' : ''}`} style={{ padding: '0 12px' }} title="Cari di web" onClick={() => setWebSearch((v) => !v)}>
                            <Globe size={16} />
                          </button>
                        </>
                      ) : (
                        <>
                          <div className="cd-segmented" style={{ height: 44 }}>
                            <button style={{ height: 36 }} data-active={viewport === 'mobile'} onClick={() => setViewport('mobile')}>
                              <Smartphone size={14} /> HP
                            </button>
                            <button style={{ height: 36 }} data-active={viewport === 'desktop'} onClick={() => setViewport('desktop')}>
                              <Monitor size={14} /> Desktop
                            </button>
                          </div>
                          <button className="dv-btn" onClick={() => setPickerOpen(true)}>
                            <Palette size={14} style={{ color: 'var(--cd-primary)' }} /> {selectedLabel}
                          </button>
                        </>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <button className={`dv-btn ${listening ? 'dv-btn-primary' : 'dv-btn-ghost'}`} style={{ padding: '0 12px' }} title="Bicara (id-ID)" onClick={toggleSpeech}>
                        <Mic size={16} />
                      </button>
                      <button className="dv-btn dv-btn-ink" disabled={!canSubmit} onClick={handleSubmit}>
                        <span>{submitting ? 'Membuat...' : 'Mulai Rencana'}</span>
                        <span className="dv-btn-arrow-disc">
                          <ArrowRight size={15} />
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'center', gap: 12, marginTop: 18, flexWrap: 'wrap' }}>
              <button
                className="dv-btn"
                style={{ background: 'rgba(255,255,255,0.16)', color: '#FFFFFF', borderColor: 'rgba(255,255,255,0.28)' }}
                onClick={() => setSyncOpen(true)}
              >
                <Terminal size={14} /> Sync Codebase
              </button>
              <a
                href="#projects"
                className="dv-btn"
                style={{ textDecoration: 'none', background: 'rgba(255,255,255,0.16)', color: '#FFFFFF', borderColor: 'rgba(255,255,255,0.28)' }}
              >
                <History size={14} /> Lihat Riwayat ({plans.length})
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Projects Section (Tray Cards + Pill Label + Two-Tone Headline) */}
      <section id="projects" className="cd-blueprint-bg" style={{ padding: '88px 0 64px' }}>
        <div className="cd-container">
          <div style={{ textAlign: 'center', maxWidth: 680, margin: '0 auto 44px' }}>
            <span className="cd-pill-label" style={{ marginBottom: 14 }}>
              <span className="cd-pill-disc">
                <FileText size={12} strokeWidth={2.2} />
              </span>
              Proyek Tersimpan
            </span>
            <h2 className="cd-headline cd-two-tone">
              Lanjutkan Rencana <span className="accent">Kapan Saja</span>
            </h2>
            <p style={{ color: 'var(--cd-on-surface-variant)', margin: '12px auto 0', maxWidth: 520, lineHeight: 1.55 }}>
              Semua percakapan, versi PRD, roadmap, task, dan desain tersimpan rapi dalam satu tempat.
            </p>
          </div>

          {plans.length === 0 ? (
            <div className="cd-tray-card" style={{ maxWidth: 560, margin: '0 auto' }}>
              <div className="cd-tray-face with-wash" style={{ textAlign: 'center', padding: 36 }}>
                <strong style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 600 }}>Belum Ada Proyek</strong>
                <p style={{ color: 'var(--cd-on-surface-variant)', fontSize: 14, margin: '8px 0 0' }}>
                  Tulis satu kalimat ide di Sky Panel atas untuk membuat proyek pertamamu.
                </p>
              </div>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 20 }}>
              {plans.map((p) => (
                <button
                  key={p.id}
                  className="cd-tray-card"
                  style={{ textAlign: 'left', cursor: 'pointer' }}
                  onClick={() => onOpenPlan(p.id, p.hasDesign && !p.hasPrd ? 'design' : undefined)}
                >
                  <div className="cd-tray-face with-wash">
                    <div style={{ fontFamily: 'var(--font-display)', fontSize: 19, fontWeight: 600, color: 'var(--cd-on-surface)' }}>
                      {p.title}
                    </div>
                    <div style={{ display: 'flex', gap: 6, marginTop: 12, flexWrap: 'wrap' }}>
                      {p.hasPrd && <span className="dv-pill dv-pill-success">PRD</span>}
                      {p.hasTaskStage && <span className="dv-pill">Task</span>}
                      {p.hasDesign && <span className="dv-pill dv-pill-accent">Desain</span>}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Design System Presets Section */}
      <section id="presets" style={{ padding: '48px 0 88px' }}>
        <div className="cd-container">
          <div style={{ textAlign: 'center', maxWidth: 680, margin: '0 auto 44px' }}>
            <span className="cd-pill-label" style={{ marginBottom: 14 }}>
              <span className="cd-pill-disc">
                <Palette size={12} strokeWidth={2.2} />
              </span>
              Design System
            </span>
            <h2 className="cd-headline cd-two-tone">
              Pilih Palet <span className="accent">Siap Pakai</span>
            </h2>
          </div>

          {systems.length === 0 ? (
            <div className="cd-tray-card" style={{ maxWidth: 560, margin: '0 auto' }}>
              <div className="cd-tray-face" style={{ textAlign: 'center', padding: 28 }}>
                <p style={{ margin: 0, color: 'var(--cd-on-surface-variant)', fontSize: 14 }}>
                  Preset katalog belum tersedia saat ini.
                </p>
              </div>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 18 }}>
              {systems.slice(0, 6).map((sys) => (
                <div key={sys.id} className="cd-tray-card">
                  <div className="cd-tray-face">
                    <strong style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 600 }}>{sys.name}</strong>
                    <p style={{ fontSize: 13.5, color: 'var(--cd-on-surface-variant)', margin: '6px 0 16px', lineHeight: 1.5 }}>
                      {sys.description}
                    </p>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {sys.palette.map((hex, i) => (
                        <span
                          key={i}
                          style={{ flex: 1, height: 22, borderRadius: 6, background: hex, border: '1px solid rgba(11,18,32,0.08)' }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Closing Bookend Card */}
      <section className="cd-container" style={{ marginBottom: 20 }}>
        <div className="cd-closing-card">
          <KineticGrid cellSize={64} fadeBottom={false} />
          <div style={{ position: 'relative', zIndex: 2, maxWidth: 620, margin: '0 auto' }}>
            <span className="cd-pill-label on-sky" style={{ marginBottom: 16 }}>
              <span className="cd-pill-disc">
                <Check size={12} strokeWidth={2.4} />
              </span>
              Mulai Sekarang
            </span>
            <h2 className="cd-headline" style={{ color: '#FFFFFF', marginBottom: 28 }}>
              Bangun Ide Lebih Cepat Dengan Satu Alur Jernih
            </h2>
            <button
              className="dv-btn dv-btn-ink"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            >
              <span>Mulai Proyek Baru</span>
              <span className="dv-btn-arrow-disc">
                <ArrowRight size={15} />
              </span>
            </button>
          </div>
        </div>
      </section>

      <Footer />

      {pickerOpen && (
        <ComposerModal
          templates={templates}
          systems={systems}
          selectedTemplateId={selectedTemplateId}
          selectedSystemId={selectedSystemId}
          onSelect={({ templateId, systemId }) => {
            setSelectedTemplateId(templateId);
            setSelectedSystemId(systemId);
          }}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </div>
  );
}
