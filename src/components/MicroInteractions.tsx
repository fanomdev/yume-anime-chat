import { useEffect } from 'react';

const CLICKABLE = 'button, a, [role="button"], [role="option"], .chip, .card-lift, input[type="checkbox"], input[type="radio"], summary';

function reducedMotion(): boolean {
  return (
    document.documentElement.classList.contains('reduce-motion') ||
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
}

/** Lightweight app-wide click ripple + press feedback; no animation library needed. */
export function MicroInteractions() {
  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (reducedMotion()) return;
      const target = event.target instanceof Element ? event.target : null;
      const clickable = target?.closest(CLICKABLE) as HTMLElement | null;
      if (!clickable || clickable.hasAttribute('disabled') || clickable.getAttribute('aria-disabled') === 'true') return;

      const rect = clickable.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const size = Math.max(rect.width, rect.height);
      const ripple = document.createElement('span');
      ripple.className = 'click-ripple';
      ripple.setAttribute('aria-hidden', 'true');
      ripple.style.width = `${size}px`;
      ripple.style.height = `${size}px`;
      ripple.style.left = `${event.clientX - rect.left - size / 2}px`;
      ripple.style.top = `${event.clientY - rect.top - size / 2}px`;

      const computed = window.getComputedStyle(clickable);
      if (computed.position === 'static') clickable.style.position = 'relative';
      clickable.classList.add('has-ripple');
      clickable.appendChild(ripple);
      const remove = () => ripple.remove();
      ripple.addEventListener('animationend', remove, { once: true });
      window.setTimeout(remove, 700);
    }

    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  return null;
}
