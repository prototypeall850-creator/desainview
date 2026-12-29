import { useEffect, useState } from 'react';
import { BrandLogo } from './BrandLogo';

export function Header({
  aiConfigured,
  aiModel,
  credits,
  onSkyMode = false,
  onHome,
  rightSlot,
}: {
  aiConfigured: boolean;
  aiModel?: string;
  credits: number | null;
  onSkyMode?: boolean;
  onHome: () => void;
  rightSlot?: React.ReactNode;
}) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const floating = !onSkyMode || scrolled;

  return (
    <header className="cd-header-outer">
      <div className={`cd-header-inner ${floating ? 'floating' : 'on-sky'}`}>
        <BrandLogo onClick={onHome} onSky={!floating} />

        {onSkyMode && (
          <nav className={`cd-nav-group ${!floating ? 'on-sky' : ''}`} style={{ display: 'inline-flex' }}>
            <a href="#top" style={{ padding: '0 14px', height: 40, display: 'inline-flex', alignItems: 'center', fontSize: 14, fontWeight: 500, textDecoration: 'none', color: !floating ? '#FFFFFF' : 'var(--cd-on-surface)' }}>
              Composer
            </a>
            <a href="#projects" style={{ padding: '0 14px', height: 40, display: 'inline-flex', alignItems: 'center', fontSize: 14, fontWeight: 500, textDecoration: 'none', color: !floating ? '#FFFFFF' : 'var(--cd-on-surface)' }}>
              Proyek
            </a>
            <a href="#presets" style={{ padding: '0 14px', height: 40, display: 'inline-flex', alignItems: 'center', fontSize: 14, fontWeight: 500, textDecoration: 'none', color: !floating ? '#FFFFFF' : 'var(--cd-on-surface)' }}>
              Design System
            </a>
          </nav>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          {!aiConfigured && (
            <span
              className="dv-pill dv-pill-error"
              style={{
                height: 32,
                whiteSpace: 'nowrap',
                background: !floating ? 'rgba(255, 255, 255, 0.22)' : undefined,
                color: !floating ? '#FFFFFF' : undefined,
                borderColor: !floating ? 'rgba(255, 255, 255, 0.36)' : undefined,
              }}
            >
              API Key Belum Diisi
            </span>
          )}
          {credits !== null && (
            <span
              className="dv-pill cd-tabular"
              style={{
                height: 32,
                whiteSpace: 'nowrap',
                background: !floating ? 'rgba(255,255,255,0.18)' : undefined,
                color: !floating ? '#FFFFFF' : undefined,
                borderColor: !floating ? 'rgba(255,255,255,0.32)' : undefined,
              }}
            >
              {credits.toFixed(0)} kredit
            </span>
          )}
          {rightSlot}
        </div>
      </div>
    </header>
  );
}
