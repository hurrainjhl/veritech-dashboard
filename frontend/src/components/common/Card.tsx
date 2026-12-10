import { ReactNode } from 'react';
import { cn } from '../../utils/cn';

interface CardProps {
  children: ReactNode;
  className?: string;
  title?: string;
  subtitle?: string;
  style?: React.CSSProperties;
}

export function Card({ children, className, title, subtitle, style }: CardProps) {
  return (
    <div
      className={cn(
        'rounded-lg border border-border bg-card p-6 shadow-md transition-all',
        'hover:shadow-lg hover:border-accent/20',
        className
      )}
      style={style}
    >
      {(title || subtitle) && (
        <div className="mb-4 border-b border-border pb-3">
          {title && (
            <h3 className="text-lg font-semibold text-card-foreground tracking-tight">
              {title}
            </h3>
          )}
          {subtitle && (
            <p className="text-sm text-muted-foreground mt-1">
              {subtitle}
            </p>
          )}
        </div>
      )}
      {children}
    </div>
  );
}
