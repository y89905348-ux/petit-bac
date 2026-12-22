import React from 'react';

export const ArenaAmbient: React.FC = () => {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {/* Subtle breathing indigo aura */}
      <div className="arena-orb-1 absolute -top-24 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-indigo-600/15 blur-3xl" />
      <div className="arena-orb-2 absolute bottom-20 -right-20 h-64 w-64 rounded-full bg-violet-600/10 blur-3xl" />
      {/* Subtle perspective dot grid */}
      <div
        className="absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage: 'radial-gradient(circle, #a1a1aa 1px, transparent 1px)',
          backgroundSize: '26px 26px'
        }}
      />
    </div>
  );
};
