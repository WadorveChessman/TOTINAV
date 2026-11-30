import React, { useState } from 'react';

const bundledLogoModules = import.meta.glob<string>(
  '/src/assets/images/logo-totinav.{png,webp,jpg,jpeg,svg}',
  { eager: true, import: 'default' }
);

const BUNDLED_LOGO_URL = Object.values(bundledLogoModules)[0] ?? null;
const PUBLIC_LOGO_URL = './assets/images/logo-totinav.png';

interface OfficialLogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

export const OfficialLogo: React.FC<OfficialLogoProps> = ({ className = '', size = 'lg' }) => {
  const [hidden, setHidden] = useState(false);

  const src = BUNDLED_LOGO_URL ?? PUBLIC_LOGO_URL;
  if (!src || hidden) {
    return null;
  }

  const sizeClass =
    size === 'sm'
      ? 'h-9 sm:h-10 max-w-[160px]'
      : size === 'md'
      ? 'h-14 sm:h-16 max-w-[240px]'
      : 'h-20 sm:h-24 md:h-28 max-w-[300px] sm:max-w-[360px]';

  return (
    <img
      src={src}
      alt="Logo officiel TÒTINAV"
      onError={() => setHidden(true)}
      className={`w-auto object-contain select-none ${sizeClass} ${className}`}
    />
  );
};
