export function BrandRing({
  size = 24,
  onSky = false,
  spin = false,
}: {
  size?: number;
  onSky?: boolean;
  spin?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={`cd-ring${onSky ? ' on-sky' : ''}${spin ? ' spin' : ''}`}
      style={{ width: size, height: size }}
    />
  );
}
