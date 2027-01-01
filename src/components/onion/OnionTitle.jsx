import React from 'react';

// The title in Alex's own look: heavy white letters on the yellow box with melting edges.
export default function OnionTitle() {
  return (
    <h1
      className="relative isolate px-[0.1em] pb-[0.28em] pt-[0.42em] text-center text-[clamp(2.4rem,11.5vw,7rem)] font-black leading-[0.95] text-white"
      style={{
        fontFamily: '"League Spartan", "Arial Black", sans-serif',
        textShadow: '0 0 0.1em rgba(40,40,30,.95), 0 0 0.05em rgba(40,40,30,.9), 0 0 0.02em rgba(40,40,30,.9)',
      }}
    >
      <span aria-hidden="true" className="absolute inset-0 -z-10 bg-[#fdf100] blur-[9px]" />
      {/* (Condensed like the letters on his posts.) */}
      <span className="inline-block scale-x-[0.82]">
        The onion
        <br /> command center
      </span>
    </h1>
  );
}
