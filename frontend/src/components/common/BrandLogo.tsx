import { useState } from 'react';
import { cn } from '../../utils/cn';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  lightText?: boolean;
  className?: string;
}

/**
 * Displays /logo.png inside a crisp circular badge with fallback initials
 * so the emblem stands out cleanly on both dark and light surfaces.
 */
export function BrandLogo({ size = 'md', lightText = false, className }: BrandLogoProps) {
  const [imgError, setImgError] = useState(false);

  const imgDims = {
    sm: 'w-8 h-8',
    md: 'w-9 h-9',
    lg: 'w-11 h-11',
  }[size];

  const titleClass = {
    sm: 'text-sm',
    md: 'text-sm',
    lg: 'text-lg',
  }[size];

  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <div
        className={cn(
          imgDims,
          'rounded-full flex items-center justify-center flex-shrink-0 overflow-hidden',
          'bg-white p-0.5 shadow-sm ring-1',
          lightText ? 'ring-white/20' : 'ring-black/10 dark:ring-white/15'
        )}
      >
        {!imgError ? (
          <img
            src="/logo.png"
            alt="VERITECH Logo"
            className="w-full h-full object-contain rounded-full"
            onError={() => setImgError(true)}
          />
        ) : (
          <span className="text-[11px] font-black text-neutral-900">VT</span>
        )}
      </div>

      <div className="min-w-0">
        <div
          className={cn('font-bold tracking-wide leading-tight', titleClass)}
          style={lightText ? { color: '#ffffff' } : undefined}
        >
          VERITECH
        </div>
        <div
          className="text-[10px] tracking-widest uppercase truncate"
          style={{ color: 'var(--color-muted-foreground)' }}
        >
          Digital Forensics Workspace
        </div>
      </div>
    </div>
  );
}
