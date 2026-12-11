import React from 'react';

interface BrandLogoProps {
  /** Height & layout utility classes (e.g. "h-6" or "h-7"). Width scales automatically from SVG aspect ratio. */
  className?: string;
  /** Force a specific logo variant regardless of page theme (e.g. on always-dark cards). */
  forceMode?: 'dark' | 'light';
}

const assetUrl = (file: string) => {
  const base = import.meta.env.BASE_URL || '/';
  return base.endsWith('/') ? `${base}${file}` : `${base}/${file}`;
};

export const BrandLogo: React.FC<BrandLogoProps> = ({
  className = 'h-7',
  forceMode,
}) => {
  const lightLogo = assetUrl('paysplitr-light.svg');
  const darkLogo = assetUrl('paysplitr-dark.svg');

  if (forceMode === 'dark') {
    return (
      <img
        src={lightLogo}
        alt="PaySplitr"
        className={`${className} w-auto object-contain select-none shrink-0`}
        draggable={false}
      />
    );
  }

  if (forceMode === 'light') {
    return (
      <img
        src={darkLogo}
        alt="PaySplitr"
        className={`${className} w-auto object-contain select-none shrink-0`}
        draggable={false}
      />
    );
  }

  return (
    <span className="inline-flex items-center min-w-0 shrink">
      <img
        src={darkLogo}
        alt="PaySplitr"
        className={`${className} w-auto max-w-full object-contain select-none dark:hidden`}
        draggable={false}
      />
      <img
        src={lightLogo}
        alt="PaySplitr"
        className={`${className} w-auto max-w-full object-contain select-none hidden dark:block`}
        draggable={false}
      />
    </span>
  );
};

interface PartnerLogoProps {
  className?: string;
}

export const FrontierForgeLogo: React.FC<PartnerLogoProps> = ({ className = 'h-7' }) => {
  const lightModeLogo = assetUrl('FrontierForge_D.svg');
  const darkModeLogo = assetUrl('FrontierForge_L.svg');

  return (
    <span className="inline-flex items-center shrink-0 pointer-events-none select-none">
      <img
        src={lightModeLogo}
        alt="Frontier Forge"
        className={`${className} w-auto object-contain dark:hidden`}
        draggable={false}
      />
      <img
        src={darkModeLogo}
        alt="Frontier Forge"
        className={`${className} w-auto object-contain hidden dark:block`}
        draggable={false}
      />
    </span>
  );
};

export const StormLabsLogo: React.FC<PartnerLogoProps> = ({ className = 'h-4' }) => {
  const lightModeLogo = assetUrl('stormlabs-dark.png');
  const darkModeLogo = assetUrl('stormlabs-light.png');

  return (
    <span className="inline-flex items-center shrink-0 pointer-events-none select-none">
      <img
        src={lightModeLogo}
        alt="StormLabs"
        className={`${className} w-auto object-contain dark:hidden`}
        draggable={false}
      />
      <img
        src={darkModeLogo}
        alt="StormLabs"
        className={`${className} w-auto object-contain hidden dark:block`}
        draggable={false}
      />
    </span>
  );
};

