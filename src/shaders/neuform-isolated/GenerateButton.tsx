import type { ButtonHTMLAttributes, CSSProperties } from 'react';

export type RectangleButtonsProps = {
  variant?: 'generate-button';
  mode?: 'dark' | 'light';
  hue?: number;
  saturation?: number;
  brightness?: number;
  label?: string;
  loadingLabel?: string;
  isLoading?: boolean;
  wrapperClassName?: string;
  style?: CSSProperties;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'style' | 'children'>;

function renderLetters(text: string, prefix: string) {
  return Array.from(text).map((char, index) => (
    <span key={`${prefix}-${index}`} className="threeui-gen-letter">
      {char === ' ' ? '\u00A0' : char}
    </span>
  ));
}

/**
 * Exact DOM + CSS implementation of ThreeUI's `generate-button` variant
 * (sourced from `src/shaders/neuform-isolated/sources/generate-button.html`).
 * Rendered as a native <button> so it can submit forms directly with full
 * keyboard and screen-reader accessibility.
 */
export function RectangleButtons({
  variant: _variant = 'generate-button',
  mode = 'dark',
  hue = 0,
  saturation = 1,
  brightness = 1,
  label = 'Generate',
  loadingLabel = 'Generating',
  isLoading = false,
  type = 'button',
  className = '',
  wrapperClassName = '',
  style,
  disabled,
  ...rest
}: RectangleButtonsProps) {
  const filterParts: string[] = [];
  if (hue !== 0) filterParts.push(`hue-rotate(${hue}deg)`);
  if (saturation !== 1) filterParts.push(`saturate(${saturation})`);
  if (brightness !== 1) filterParts.push(`brightness(${brightness})`);
  const filter = filterParts.length > 0 ? filterParts.join(' ') : undefined;

  return (
    <div
      className={`threeui-gen-wrapper${wrapperClassName ? ` ${wrapperClassName}` : ''}`}
      data-mode={mode}
      style={filter ? { filter } : undefined}
    >
      <button
        type={type}
        disabled={disabled || isLoading}
        data-loading={isLoading ? 'true' : undefined}
        aria-label={rest['aria-label'] ?? (isLoading ? loadingLabel : label)}
        title={rest.title ?? (isLoading ? loadingLabel : label)}
        className={`threeui-gen-btn${className ? ` ${className}` : ''}`}
        style={style}
        {...rest}
      >
        <svg
          className="threeui-gen-svg"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          width="24"
          height="24"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 0 2.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 0 0 2.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 0 0-2.456 2.456ZM16.894 20.567 16.5 21.75l-.394-1.183a2.25 2.25 0 0 0-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 0 0 1.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 0 0 1.423 1.423l1.183.394-1.183.394a2.25 2.25 0 0 0-1.423 1.423Z"
          />
        </svg>
        <div className="threeui-gen-txt-wrapper">
          <div className="threeui-gen-txt-1">{renderLetters(label, 'idle')}</div>
          <div className="threeui-gen-txt-2" aria-hidden={!isLoading}>
            {renderLetters(loadingLabel, 'load')}
          </div>
        </div>
      </button>
    </div>
  );
}
