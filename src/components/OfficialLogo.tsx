import React, { useState } from 'react';

const bundledLogoModules = import.meta.glob<string>(
  '/src/assets/images/logo-totinav.{png,webp,jpg,jpeg,svg}',
  { eager: true, import: 'default' }
);

const BUNDLED_LOGO_URL = Object.values(bundledLogoModules)[0] ?? null;
const PUBLIC_CANDIDATES = [
  './assets/images/logo-totinav.png',
  './pages-build/assets/images/logo-totinav.png',
  './public/assets/images/logo-totinav.png',
];

interface OfficialLogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

export const OfficialLogo: React.FC<OfficialLogoProps> = ({ className = '', size = 'lg' }) => {
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [hidden, setHidden] = useState(false);

  const src = BUNDLED_LOGO_URL ?? PUBLIC_CANDIDATES[candidateIdx];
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
      onError={() => {
        if (!BUNDLED_LOGO_URL && candidateIdx + 1 < PUBLIC_CANDIDATES.length) {
          setCandidateIdx((i) => i + 1);
        } else {
          setHidden(true);
        }
      }}
      className={`w-auto object-contain select-none ${sizeClass} ${className}`}
    />
  );
};
