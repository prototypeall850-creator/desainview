import { ArrowUp, Github, Instagram } from 'lucide-react';
import { BrandRing } from './BrandRing';

export function Footer() {
  return (
    <footer style={{ position: 'relative', background: 'var(--cd-surface)', paddingTop: 72, overflow: 'hidden' }}>
      <div className="cd-container">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: 32,
            paddingBottom: 40,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <BrandRing size={26} />
              <strong style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 600 }}>DesainView</strong>
            </div>
            <p style={{ fontSize: 13.5, color: 'var(--cd-on-surface-variant)', maxWidth: 300, lineHeight: 1.55, marginTop: 12 }}>
              Ubah ide aplikasi menjadi PRD 7 bagian, Roadmap, Task siap eksekusi, dan prototipe interaktif dalam satu workspace jernih.
            </p>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, justifySelf: 'end' }}>
            <strong style={{ fontSize: 14, marginBottom: 6 }}>Platform</strong>
            <a href="#top" style={{ color: 'var(--cd-on-surface-variant)', textDecoration: 'none', fontSize: 14, padding: '4px 0' }}>Composer</a>
            <a href="#projects" style={{ color: 'var(--cd-on-surface-variant)', textDecoration: 'none', fontSize: 14, padding: '4px 0' }}>Proyek</a>
            <a href="#presets" style={{ color: 'var(--cd-on-surface-variant)', textDecoration: 'none', fontSize: 14, padding: '4px 0' }}>Design System</a>
          </div>
        </div>

        <div
          style={{
            borderTop: '1px solid var(--cd-hairline)',
            padding: '20px 0 36px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            fontSize: 13,
            color: 'var(--cd-on-surface-variant)',
          }}
        >
          <span>© 2026 DesainView</span>
          <span>by rapithwin</span>
          <button
            className="dv-btn dv-btn-ghost"
            style={{ minHeight: 36, padding: '0 10px', color: 'var(--cd-primary)' }}
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          >
            Back to Top <ArrowUp size={14} />
          </button>
        </div>
      </div>

      {/* Giant Horizon Wordmark */}
      <div aria-hidden="true" className="cd-footer-wordmark">
        DesainView
      </div>

      {/* Floating Frosted-Glass Social Popup (Icons Only) */}
      <div
        style={{
          position: 'absolute',
          left: '50%',
          bottom: 24,
          transform: 'translateX(-50%)',
          zIndex: 5,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          padding: '6px',
          borderRadius: 'var(--r-pill)',
          background: 'rgba(255, 255, 255, 0.78)',
          backdropFilter: 'blur(18px) saturate(1.5)',
          WebkitBackdropFilter: 'blur(18px) saturate(1.5)',
          border: '1px solid rgba(255, 255, 255, 0.92)',
          boxShadow: '0 16px 36px -12px rgba(18, 52, 120, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.95)',
        }}
      >
        <a
          href="https://instagram.com/r.apithwin"
          target="_blank"
          rel="noreferrer"
          aria-label="Instagram @r.apithwin"
          title="Instagram @r.apithwin"
          className="dv-btn dv-btn-ghost"
          style={{
            minHeight: 40,
            width: 40,
            padding: 0,
            color: 'var(--cd-primary)',
            textDecoration: 'none',
          }}
        >
          <Instagram size={19} />
        </a>
        <span aria-hidden="true" style={{ width: 1, height: 18, background: 'var(--cd-hairline-strong)' }} />
        <a
          href="https://github.com/rapithwin"
          target="_blank"
          rel="noreferrer"
          aria-label="GitHub rapithwin"
          title="GitHub rapithwin"
          className="dv-btn dv-btn-ghost"
          style={{
            minHeight: 40,
            width: 40,
            padding: 0,
            color: 'var(--cd-on-surface)',
            textDecoration: 'none',
          }}
        >
          <Github size={19} />
        </a>
      </div>
    </footer>
  );
}
