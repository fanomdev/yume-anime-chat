import { useEffect, useState } from 'react';
import { cn, gradientFor, initials } from '@/lib/utils';

interface AvatarProps {
  src?: string | null;
  name: string;
  size?: number;
  className?: string;
  rounded?: string;
  fluid?: boolean;
}

export function Avatar({ src, name, size = 40, className, rounded = 'rounded-2xl', fluid = false }: AvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const style = fluid ? { width: '100%', height: '100%' } : { width: size, height: size, minWidth: size };

  if (!src || failed) {
    return (
      <div
        className={cn(
          'avatar-ring flex items-center justify-center overflow-hidden font-semibold text-white/90',
          rounded,
          className,
        )}
        style={{ ...style, background: gradientFor(name), fontSize: Math.max(10, size * 0.32) }}
        aria-hidden
      >
        {initials(name)}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={name}
      width={size}
      height={size}
      loading="lazy"
      onError={() => setFailed(true)}
      className={cn('avatar-ring object-cover object-top', rounded, className)}
      style={style}
    />
  );
}
