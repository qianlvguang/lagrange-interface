import React from 'react';
import { Scissors } from 'lucide-react';
import type { CropRegion } from '../../types/lagrange';

interface CroppedAssetPreviewProps {
  src: string;
  alt: string;
  cropRegion?: CropRegion;
  className?: string;
  showCropBadge?: boolean;
  onClick?: () => void;
}

export const CroppedAssetPreview: React.FC<CroppedAssetPreviewProps> = ({
  src,
  alt,
  cropRegion,
  className = '',
  showCropBadge = false,
  onClick,
}) => {
  if (!cropRegion) {
    return (
      <div
        onClick={onClick}
        className={`relative overflow-hidden bg-[#F3EFE6] ${onClick ? 'cursor-pointer' : ''} ${className}`}
      >
        <img src={src} alt={alt} className="w-full h-full object-cover block" />
      </div>
    );
  }

  const safeW = Math.max(0.08, Math.min(1, cropRegion.w));
  const safeH = Math.max(0.08, Math.min(1, cropRegion.h));
  const safeX = Math.max(0, Math.min(1 - safeW, cropRegion.x));
  const safeY = Math.max(0, Math.min(1 - safeH, cropRegion.y));

  return (
    <div
      onClick={onClick}
      className={`relative overflow-hidden bg-[#F3EFE6] ${onClick ? 'cursor-pointer' : ''} ${className}`}
    >
      <img
        src={src}
        alt={alt}
        draggable={false}
        style={{
          width: `${(1 / safeW) * 100}%`,
          height: `${(1 / safeH) * 100}%`,
          maxWidth: 'none',
          transform: `translate(${-safeX * 100}%, ${-safeY * 100}%)`,
        }}
        className="object-fill select-none pointer-events-none block"
      />
      {showCropBadge && (
        <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-[#1C1B18]/78 text-white text-[9px] font-mono inline-flex items-center gap-0.5 backdrop-blur-sm">
          <Scissors className="w-2.5 h-2.5 text-[#D97757]" />
          局部
        </span>
      )}
    </div>
  );
};
