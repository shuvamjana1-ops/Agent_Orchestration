import { GlassAiButton } from '../shaders/glass-ai-button/GlassAiButton';

export function Scene({ className = '' }: { className?: string }) {
  return (
    <div className={className ? `shader-frame ${className}` : 'shader-frame'}>
      <GlassAiButton />
    </div>
  );
}
