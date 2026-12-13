import { useState } from 'react';

export type IllustrationKey =
  | 'single'
  | 'double'
  | 'surprise'
  | 'short'
  | 'normal'
  | 'epic'
  | 'solo'
  | 'date'
  | 'friends'
  | 'cozy'
  | 'thriller'
  | 'mind-bending'
  | 'tearjerker'
  | 'adrenaline'
  | 'any'
  | 'mine'
  | 'rent'
  | 'anywhere';

const CUSTOM_ICON_PATHS: Record<IllustrationKey, string> = {
  single: '/assets/illustrations/image_be022bc3.png',
  double: '/assets/illustrations/image_070c3386.png',
  surprise: '/assets/illustrations/image_19864629.png',
  short: '/assets/illustrations/image_8cf2fd0e.png',
  normal: '/assets/illustrations/image_55764209.png',
  epic: '/assets/illustrations/image_3166a025.png',
  solo: '/assets/illustrations/image_2ad701e9.png',
  date: '/assets/illustrations/image_43cdbdaf.png',
  friends: '/assets/illustrations/image_28aba7e3.png',
  cozy: '/assets/illustrations/image_0331252b.png',
  thriller: '/assets/illustrations/image_258dbc69.png',
  'mind-bending': '/assets/illustrations/image_a68ede19.png',
  tearjerker: '/assets/illustrations/image_95cdf5a6.png',
  adrenaline: '/assets/illustrations/image_3666aba6.png',
  any: '/assets/illustrations/image_35e619eb.png',
  mine: '/assets/illustrations/image_8a5090c3.png',
  rent: '/assets/illustrations/image_30f32e09.png',
  anywhere: '/assets/illustrations/image_78793c1e.png',
};

export function OptionIllustration({
  kind,
  className = 'w-12 h-12',
}: {
  kind: IllustrationKey;
  className?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (!imgFailed) {
    return (
      <img
        src={CUSTOM_ICON_PATHS[kind]}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${className} object-contain scale-[1.22] pointer-events-none select-none`}
        style={{ mixBlendMode: 'multiply' }}
      />
    );
  }

  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <circle cx="32" cy="32" r="20" fill="#F6C5D3" stroke="#262220" strokeWidth="2.4" />
      <path
        d="M32 18 L36 27.5 L46 28.8 L38.6 35.4 L40.6 45 L32 40.2 L23.4 45 L25.4 35.4 L18 28.8 L28 27.5 Z"
        fill="#F2D388"
        stroke="#262220"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
