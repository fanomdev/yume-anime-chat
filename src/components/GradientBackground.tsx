import { useEffect } from 'react';
import { GradFlow } from 'gradflow';
import type { Background } from '@shared/types';
import { useAuth } from '@/lib/auth';
import { BACKGROUND_PRESETS } from '@/lib/backgrounds';

/** The app-wide animated background. Sits behind the shell, including /auth. */
export function GradientBackground() {
  const { settings } = useAuth();

  useEffect(() => {
    document.body.classList.add('has-gradflow');
    return () => document.body.classList.remove('has-gradflow');
  }, []);

  const background = (settings.background in BACKGROUND_PRESETS ? settings.background : 'aurora') as Background;
  const config = BACKGROUND_PRESETS[background] ?? BACKGROUND_PRESETS.aurora;

  return (
    <div aria-hidden="true" className="gradflow-layer">
      <GradFlow config={config} interactive={!settings.reducedMotion} paused={settings.reducedMotion} />
    </div>
  );
}
