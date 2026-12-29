import { useEffect, useState } from 'react';
import { Blocks, Check, Download, ExternalLink, Globe, Maximize2, Minimize2, Minus, Palette, Play, Plus, RefreshCw, Search, Sparkles, Trash2, X } from 'lucide-react';
import type { DesignProposal, DesignToken, PublishInfo } from '@desainview/shared';
import { UI_VISIBLE_TOKEN_TYPES } from '@desainview/shared';
import { api } from '../../lib/api';

function isHtmlComplete(html: string): boolean {
  if (!html) return false;
  const lower = html.toLowerCase();
  return lower.includes('<body') && lower.includes('</body>');
}

export function DesignTab({ planId, onCreditsChanged }: { planId: string; onCreditsChanged?: () => void }) {
  const [subTab, setSubTab] = useState<'pages' | 'components' | 'system'>('pages');
  const [proposal, setProposal] = useState<DesignProposal | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>(['dashboard']);
  const [pages, setPages] = useState<Array<{ id: string; name: string; route: string; viewportWidth: number; viewportHeight: number; html: string }>>([]);
  const [modules, setModules] = useState<Array<{ id: string; kind: string }>>([]);
  const [tokens, setTokens] = useState<DesignToken[]>([]);
  const [tokenQuery, setTokenQuery] = useState('');
  const [revision, setRevision] = useState('');
  const [busy, setBusy] = useState(false);
  const [playMode, setPlayMode] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [activePageId, setActivePageId] = useState<string>('');
  const [publishModal, setPublishModal] = useState(false);
  const [publishInfo, setPublishInfo] = useState<PublishInfo | null>(null);
  const [slugInput, setSlugInput] = useState('');
  const [slugStatus, setSlugStatus] = useState<{ available: boolean; reason: string } | null>(null);
  const [inGallery, setInGallery] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const loadAll = async () => {
    const [projRes, sysRes] = await Promise.all([api.getDesignProject(planId), api.getDesignSystem(planId)]);
    if (projRes.project) {
      setRevision(projRes.project.revision);
      setProposal(projRes.project.proposal);
      setPages(projRes.project.pages);
      setModules(projRes.project.modules ?? []);
      if (projRes.project.pages[0] && !activePageId) setActivePageId(projRes.project.pages[0].id);
    }
    setTokens(sysRes.system.tokens);
  };

  useEffect(() => {
    loadAll().catch(() => {});
    const es = new EventSource(`/api/plan/${planId}/design/stream`, { withCredentials: true });
    es.addEventListener('design.ready', (ev) => {
      try {
        const d = JSON.parse((ev as MessageEvent).data) as { revision: string };
        setRevision(d.revision);
      } catch { /* skip */ }
    });
    es.addEventListener('design.changed', (ev) => {
      try {
        const d = JSON.parse((ev as MessageEvent).data) as { revision: string; activity?: { status: string } };
        setRevision(d.revision);
        if (!d.activity || d.activity.status === 'completed') loadAll().catch(() => {});
      } catch { /* skip */ }
    });
    return () => es.close();
  }, [planId]);

  useEffect(() => {
    if (!publishModal || slugInput.length < 3) { setSlugStatus(null); return; }
    const t = setTimeout(() => { api.checkPublishSlug(planId, slugInput).then(setSlugStatus).catch(() => {}); }, 250);
    return () => clearTimeout(t);
  }, [publishModal, slugInput, planId]);

  const handleProposal = async () => {
    setBusy(true); setErrMsg(null);
    try {
      const { proposal: prop } = await api.createDesignProposal(planId);
      setProposal(prop);
      setSelectedIds(prop.pages.filter((p) => p.selected).map((p) => p.id));
      onCreditsChanged?.();
    } catch (e) { setErrMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  const handleGenerate = async () => {
    setBusy(true); setErrMsg(null);
    try {
      await api.startDesignRun(planId, selectedIds.length ? selectedIds : ['dashboard']);
      await loadAll();
      onCreditsChanged?.();
    } catch (e) { setErrMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  const handlePatchToken = async (token: DesignToken, value: string) => {
    setTokens((prev) => prev.map((t) => (t.name === token.name ? { ...t, value } : t)));
    const res = await api.patchDesignSystem(planId, [{ ...token, value }]);
    setRevision(res.system.revision);
    await loadAll();
  };

  const activePage = pages.find((p) => p.id === activePageId) ?? pages[0];
  const visibleTokens = tokens.filter((t) => UI_VISIBLE_TOKEN_TYPES.has(t.type)).filter((t) => t.name.toLowerCase().includes(tokenQuery.toLowerCase()) || t.type.toLowerCase().includes(tokenQuery.toLowerCase()));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: fullscreen ? '100vh' : '100%', position: fullscreen ? 'fixed' : 'relative', inset: fullscreen ? 0 : undefined, zIndex: fullscreen ? 80 : undefined, background: 'var(--cd-surface)' }}>
      <div style={{ padding: '10px 16px', borderBottom: '1px solid var(--cd-hairline)', background: 'var(--cd-surface-card)', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div className="cd-segmented" style={{ height: 38, padding: 3 }}>
          <button style={{ height: 32, padding: '0 12px', fontSize: 12.5 }} data-active={subTab === 'pages'} onClick={() => setSubTab('pages')}>Halaman ({pages.length})</button>
          <button style={{ height: 32, padding: '0 12px', fontSize: 12.5 }} data-active={subTab === 'components'} onClick={() => setSubTab('components')}><Blocks size={13} /> Komponen ({modules.length})</button>
          <button style={{ height: 32, padding: '0 12px', fontSize: 12.5 }} data-active={subTab === 'system'} onClick={() => setSubTab('system')}><Palette size={13} /> Token</button>
        </div>

        {revision && <code style={{ fontSize: 11, color: 'var(--cd-on-surface-variant)' }}>{revision}</code>}

        <div style={{ marginLeft: 'auto', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {pages.length > 0 && (
            <>
              <button className="dv-btn" style={{ minHeight: 36, padding: '0 12px', fontSize: 12.5 }} disabled={busy} onClick={() => { if (activePage) { setBusy(true); setErrMsg(null); api.startDesignRun(planId, [activePage.id]).then(() => loadAll()).catch((e) => setErrMsg(e instanceof Error ? e.message : String(e))).finally(() => setBusy(false)); } }}><RefreshCw size={13} /> {busy ? 'Membuat...' : 'Regenerate'}</button>
              <button className={`dv-btn ${playMode ? 'dv-btn-primary' : ''}`} style={{ minHeight: 36, padding: '0 12px', fontSize: 12.5 }} onClick={() => setPlayMode((v) => !v)}><Play size={13} /> {playMode ? 'Selesai' : 'Play'}</button>
              <button className="dv-btn" style={{ minHeight: 36, padding: '0 10px' }} onClick={() => setFullscreen((v) => !v)}>{fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}</button>
              <a className="dv-btn" style={{ minHeight: 36, padding: '0 12px', fontSize: 12.5, textDecoration: 'none' }} href={`/api/plan/${planId}/design/export`}><Download size={13} /> .zip</a>
              <button className="dv-btn dv-btn-primary" style={{ minHeight: 36, padding: '0 14px', fontSize: 12.5 }} onClick={async () => { const { publish } = await api.getPublish(planId); setPublishInfo(publish); setSlugInput(publish.site?.slug ?? publish.suggestedSlug); setInGallery(publish.site?.inGallery ?? false); setPublishModal(true); }}><Globe size={13} /> Publish</button>
            </>
          )}
        </div>
      </div>

      {errMsg && <div style={{ padding: '10px 18px', background: 'var(--cd-error-container)', color: 'var(--cd-error)', fontSize: 13 }}>{errMsg}</div>}

      {subTab === 'components' ? (
        <div style={{ flex: 1, overflowY: 'auto', padding: 24 }}>
          <div style={{ maxWidth: 720, margin: '0 auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
            {modules.length === 0 ? <p style={{ color: 'var(--cd-on-surface-variant)' }}>Generate halaman desain dulu untuk melihat layout bersama.</p> : modules.map((m) => (
              <div key={m.id} className="dv-card"><strong>{m.id}</strong><div style={{ fontSize: 12, color: 'var(--cd-on-surface-variant)', marginTop: 4 }}>Diekspor ke <code>src/layouts/{m.id}.layout.jsx</code></div></div>
            ))}
          </div>
        </div>
      ) : subTab === 'system' ? (
        <div style={{ flex: 1, overflowY: 'auto', padding: 20 }}>
          <div style={{ maxWidth: 840, margin: '0 auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <strong style={{ fontFamily: 'var(--font-display)', fontSize: 18 }}>Editor Token Live (54 token API / 51 UI)</strong>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#fff', border: '1px solid var(--cd-hairline-strong)', borderRadius: 999, padding: '6px 14px', minWidth: 220 }}>
                <Search size={14} style={{ color: 'var(--cd-on-surface-variant)' }} />
                <input value={tokenQuery} onChange={(e) => setTokenQuery(e.target.value)} placeholder="Cari token..." style={{ border: 'none', outline: 'none', fontSize: 13, width: '100%' }} />
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 10, marginTop: 14 }}>
              {visibleTokens.map((t) => (
                <div key={t.name} className="dv-card" style={{ padding: 12 }}>
                  <div style={{ fontSize: 11.5, fontFamily: 'var(--font-mono)', color: 'var(--cd-on-surface-variant)' }}>{t.name}</div>
                  {t.type === 'color' ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
                      <input type="color" value={/^#[0-9a-f]{6}$/i.test(t.value) ? t.value : '#1257e3'} onChange={(e) => handlePatchToken(t, e.target.value)} style={{ width: 32, height: 26, border: 'none', background: 'transparent', cursor: 'pointer' }} />
                      <code style={{ fontSize: 12 }}>{t.value}</code>
                    </div>
                  ) : (
                    <input value={t.value} onChange={(e) => setTokens((prev) => prev.map((x) => (x.name === t.name ? { ...x, value: e.target.value } : x)))} onBlur={(e) => handlePatchToken(t, e.target.value)} style={{ marginTop: 6, width: '100%', padding: '5px 8px', borderRadius: 6, border: '1px solid var(--cd-hairline-strong)', fontSize: 12 }} />
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : pages.length === 0 ? (
        <div className="dv-dot-canvas" style={{ flex: 1, overflowY: 'auto', padding: 32 }}>
          <div style={{ maxWidth: 660, margin: '0 auto' }}>
            {!proposal ? (
              <div className="cd-tray-card">
                <div className="cd-tray-face with-wash" style={{ textAlign: 'center', padding: 36 }}>
                  <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 500, marginTop: 0, marginBottom: 20 }}>Desain Studio</h3>
                  <button className="dv-btn dv-btn-primary" disabled={busy} onClick={handleProposal}><Sparkles size={15} /> {busy ? 'Menyusun proposal...' : 'Buat Proposal Halaman'}</button>
                </div>
              </div>
            ) : (
              <div className="dv-card">
                <h3 style={{ fontFamily: 'var(--font-display)', marginTop: 0 }}>Rencana Halaman — {proposal.projectName}</h3>
                <p style={{ color: 'var(--cd-on-surface-variant)', fontSize: 13.5 }}>{proposal.message}</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, margin: '14px 0' }}>
                  {proposal.pages.map((p) => {
                    const checked = selectedIds.includes(p.id);
                    return (
                      <label key={p.id} style={{ display: 'flex', gap: 10, padding: 12, borderRadius: 12, background: checked ? 'var(--cd-tint)' : 'var(--cd-surface-tray)', border: `1px solid ${checked ? 'var(--cd-primary)' : 'var(--cd-hairline)'}`, cursor: 'pointer' }}>
                        <input type="checkbox" checked={checked} onChange={() => setSelectedIds((prev) => (prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]))} />
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 14 }}>{p.name} <code style={{ fontSize: 11.5, color: 'var(--cd-on-surface-variant)' }}>{p.route}</code></div>
                          <div style={{ fontSize: 12.5, color: 'var(--cd-on-surface-variant)', marginTop: 2 }}>{p.purpose}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
                <button className="dv-btn dv-btn-primary" disabled={busy || selectedIds.length === 0} onClick={handleGenerate}><Sparkles size={14} /> {busy ? 'Men-generate...' : `Konfirmasi & Generate (${selectedIds.length} halaman)`}</button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="dv-dot-canvas" style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', position: 'relative' }}>
          <div style={{ padding: '8px 16px', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12.5, color: 'var(--cd-on-surface-variant)' }}>Mulai dari:</span>
            <select value={activePage?.id ?? ''} onChange={(e) => setActivePageId(e.target.value)} style={{ background: '#fff', border: '1px solid var(--cd-hairline-strong)', borderRadius: 8, padding: '5px 10px', fontSize: 12.5 }}>
              {pages.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.route})</option>)}
            </select>
            {playMode && <span className="dv-pill dv-pill-accent">Play Mode Aktif</span>}
          </div>
          <div style={{ flex: 1, padding: 16, display: 'flex', justifyContent: 'center', overflow: 'auto' }}>
            {activePage && isHtmlComplete(activePage.html) ? (
              <div style={{ width: '100%', maxWidth: activePage.viewportWidth === 390 ? 410 : 1200, transform: `scale(${zoom})`, transformOrigin: 'top center' }}>
                <iframe title={activePage.name} sandbox="allow-scripts" srcDoc={activePage.html} style={{ width: '100%', height: fullscreen ? '82vh' : 640, border: playMode ? '2px solid var(--cd-primary)' : '1px solid var(--cd-hairline-strong)', borderRadius: 16, background: '#fff', boxShadow: '0 24px 48px -16px var(--cd-shadow)' }} />
              </div>
            ) : activePage ? (
              <div className="cd-tray-card" style={{ maxWidth: 540, alignSelf: 'center', width: '100%' }}>
                <div className="cd-tray-face with-wash" style={{ textAlign: 'center', padding: 32 }}>
                  <h3 style={{ fontFamily: 'var(--font-display)', marginTop: 0 }}>Halaman "{activePage.name}" terpotong</h3>
                  <p style={{ color: 'var(--cd-on-surface-variant)', fontSize: 13.5, marginBottom: 18 }}>
                    Hasil sebelumnya berhenti sebelum konten halaman selesai dibuat. Klik tombol di bawah untuk membuat ulang halaman ini secara utuh.
                  </p>
                  <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                    <button className="dv-btn dv-btn-primary" disabled={busy} onClick={() => { setBusy(true); setErrMsg(null); api.startDesignRun(planId, [activePage.id]).then(() => loadAll()).catch((e) => setErrMsg(e instanceof Error ? e.message : String(e))).finally(() => setBusy(false)); }}>
                      <RefreshCw size={14} /> {busy ? 'Membuat ulang...' : 'Regenerate Halaman Ini'}
                    </button>
                    <button className="dv-btn" disabled={busy} onClick={() => { setBusy(true); setErrMsg(null); api.startDesignRun(planId, pages.map((p) => p.id)).then(() => loadAll()).catch((e) => setErrMsg(e instanceof Error ? e.message : String(e))).finally(() => setBusy(false)); }}>
                      <Sparkles size={14} /> Regenerate Semua ({pages.length})
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
          <div style={{ position: 'absolute', left: 16, bottom: 16, display: 'flex', alignItems: 'center', gap: 4, padding: 4, borderRadius: 999, background: '#fff', border: '1px solid var(--cd-hairline)', boxShadow: '0 8px 20px -8px var(--cd-shadow)' }}>
            <button className="dv-btn dv-btn-ghost" style={{ minHeight: 32, padding: '0 8px' }} onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(1)))}><Minus size={13} /></button>
            <span className="cd-tabular" style={{ fontSize: 11.5, minWidth: 38, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
            <button className="dv-btn dv-btn-ghost" style={{ minHeight: 32, padding: '0 8px' }} onClick={() => setZoom((z) => Math.min(1.3, +(z + 0.1).toFixed(1)))}><Plus size={13} /></button>
          </div>
        </div>
      )}

      {publishModal && publishInfo && (
        <div className="dv-modal-backdrop" onClick={() => setPublishModal(false)}>
          <div className="dv-modal" style={{ width: 'min(480px, 100%)' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontFamily: 'var(--font-display)' }}>Publikasikan Desain</h3>
              <button className="dv-btn dv-btn-ghost" onClick={() => setPublishModal(false)}><X size={16} /></button>
            </div>
            {publishInfo.site?.status === 'live' ? (
              <div style={{ marginTop: 14 }}>
                <span className="dv-pill dv-pill-success"><Check size={13} /> Situs Live</span>
                <div style={{ marginTop: 10, padding: 12, borderRadius: 12, background: 'var(--cd-surface-tray)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <code style={{ fontSize: 12 }}>{publishInfo.site.url}</code>
                  <a className="dv-btn" style={{ minHeight: 34, textDecoration: 'none' }} href={publishInfo.site.url} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Buka</a>
                </div>
                <button className="dv-btn" style={{ marginTop: 12, width: '100%', color: 'var(--cd-error)' }} onClick={async () => { const res = await api.unpublishSite(planId); setPublishInfo(res.publish); }}><Trash2 size={14} /> Turunkan Situs</button>
              </div>
            ) : (
              <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label style={{ fontSize: 13.5, fontWeight: 500 }}>Slug URL Publik</label>
                  {slugStatus && <span className={`dv-pill ${slugStatus.available ? 'dv-pill-success' : 'dv-pill-error'}`} style={{ height: 22, fontSize: 11 }}>{slugStatus.reason}</span>}
                </div>
                <input value={slugInput} onChange={(e) => setSlugInput(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))} style={{ padding: '10px 14px', borderRadius: 12, border: '1px solid var(--cd-outline)', fontFamily: 'var(--font-mono)', fontSize: 13 }} />
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--cd-on-surface-variant)' }}>
                  <input type="checkbox" checked={inGallery} onChange={(e) => setInGallery(e.target.checked)} /> Tampilkan di galeri publik
                </label>
                <button className="dv-btn dv-btn-primary" disabled={Boolean(slugStatus && !slugStatus.available)} onClick={async () => { const res = await api.publishSite(planId, slugInput, inGallery); setPublishInfo(res.publish); }}><Globe size={14} /> Publikasikan Sekarang</button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
