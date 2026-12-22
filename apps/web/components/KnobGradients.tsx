export function KnobGradients() {
  return (
    <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}>
      <defs>
        <radialGradient id="knob-chrome" cx="38%" cy="32%" r="75%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.35" stopColor="#c9ccd1" />
          <stop offset="0.75" stopColor="#7d8188" />
          <stop offset="1" stopColor="#3d4045" />
        </radialGradient>
        {/* The stage theme's dark machined cap. */}
        <radialGradient id="knob-dark" cx="38%" cy="30%" r="78%">
          <stop offset="0" stopColor="#6b717a" />
          <stop offset="0.3" stopColor="#363a40" />
          <stop offset="0.8" stopColor="#17191c" />
          <stop offset="1" stopColor="#0b0c0e" />
        </radialGradient>
      </defs>
    </svg>
  );
}
