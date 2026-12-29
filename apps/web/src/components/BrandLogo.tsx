import { BrandRing } from './clearday/BrandRing';

export function BrandLogo({ onClick, onSky = false }: { onClick?: () => void; onSky?: boolean }) {
  return (
    <button
      onClick={onClick}
      style={{
        all: 'unset',
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 10,
      }}
    >
      <BrandRing size={24} onSky={onSky} />
      <span
        style={{
          fontFamily: 'var(--font-display)',
          fontSize: 22,
          fontWeight: 600,
          letterSpacing: '-0.025em',
          color: onSky ? '#FFFFFF' : 'var(--cd-on-surface)',
        }}
      >
        DesainView
      </span>
    </button>
  );
}
