import { Mascot } from '@/components/mascot';

const COLOURS = ['#ff9500', '#10b981', '#0ea5e9', '#f43f5e', '#facc15'];
const PIECES = Array.from({ length: 14 }, (_, i) => {
  const angle = Math.PI * (1 + i / 13);
  return {
    left: `${Math.round(Math.cos(angle) * 90)}px`,
    top: `${Math.round(Math.sin(angle) * 70) + 20}px`,
    colour: COLOURS[i % COLOURS.length],
  };
});

/** The parrot hops and confetti flies, once, when a round is finished. Decoration only. */
export function Celebration() {
  return (
    <div aria-hidden className="relative w-fit">
      <Mascot mood="happy" className="w-24" />
      {PIECES.map(({ left, top, colour }, index) => (
        <span
          key={index}
          className="confetti absolute left-1/2 top-1/3 h-2.5 w-1.5 rounded-sm"
          style={{ '--x': left, '--y': top, backgroundColor: colour } as React.CSSProperties}
        />
      ))}
    </div>
  );
}
