import React, { useState } from 'react';

interface BookCoverProps {
  title: string;
  author: string;
  coverUrl?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const CLOTH_PALETTES = [
  { bg: '#1E3A5F', ink: '#F4F7FB', rule: 'rgba(244,247,251,0.22)' },
  { bg: '#2B3A42', ink: '#F4F6F8', rule: 'rgba(244,246,248,0.22)' },
  { bg: '#26463B', ink: '#F3F7F5', rule: 'rgba(243,247,245,0.22)' },
  { bg: '#3E2F44', ink: '#F7F4F9', rule: 'rgba(247,244,249,0.22)' },
  { bg: '#4A3832', ink: '#FAF6F4', rule: 'rgba(250,246,244,0.22)' },
  { bg: '#233044', ink: '#F2F5FA', rule: 'rgba(242,245,250,0.22)' },
];

function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export const BookCover: React.FC<BookCoverProps> = ({
  title,
  author,
  coverUrl,
  size = 'md',
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const sizeClasses = {
    sm: 'w-14 h-[84px] rounded-md',
    md: 'w-20 h-[120px] rounded-lg',
    lg: 'w-full aspect-[3/4] rounded-xl',
  }[size];

  const palette = CLOTH_PALETTES[hashString(`${title}:${author}`) % CLOTH_PALETTES.length];
  const showImage = Boolean(coverUrl) && !imgFailed;

  if (showImage) {
    return (
      <div
        className={`relative overflow-hidden bg-[#E8ECF2] border border-[#DCE2EC] shrink-0 ${sizeClasses} ${className}`}
      >
        <img
          src={coverUrl}
          alt={`Cover for ${title} by ${author}`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  const isCompact = size === 'sm';

  return (
    <div
      aria-label={`Typographic cover for ${title} by ${author}`}
      className={`relative overflow-hidden shrink-0 flex flex-col justify-between select-none border border-black/10 ${sizeClasses} ${className}`}
      style={{ backgroundColor: palette.bg, color: palette.ink }}
    >
      {/* Subtle cloth spine crease */}
      <div
        className="absolute inset-y-0 left-0 w-[10%] pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(255,255,255,0.12) 0%, rgba(0,0,0,0.18) 65%, transparent 100%)',
        }}
      />

      <div
        className={`relative z-10 flex flex-col justify-between h-full ${
          isCompact ? 'p-2 pl-2.5' : size === 'md' ? 'p-2.5 pl-3.5' : 'p-5 pl-7'
        }`}
      >
        <div
          className="w-full h-px"
          style={{ backgroundColor: palette.rule }}
        />

        <div className="my-auto py-1">
          <p
            className={`font-serif font-semibold leading-tight line-clamp-3 ${
              isCompact ? 'text-[10px]' : size === 'md' ? 'text-xs' : 'text-lg'
            }`}
          >
            {title}
          </p>
        </div>

        <div className="space-y-1">
          <div
            className="w-full h-px"
            style={{ backgroundColor: palette.rule }}
          />
          <p
            className={`truncate opacity-80 ${
              isCompact ? 'text-[8px]' : size === 'md' ? 'text-[10px]' : 'text-xs'
            }`}
          >
            {author}
          </p>
        </div>
      </div>
    </div>
  );
};
