import { NoiseTexture } from '@/components/magicui/noise-texture';
import twilight from '@/art/twilight.jpg';

/**
 * Behind the start screen: Frederic Church's "Twilight in the Wilderness" (1860), out of focus and slowly drifting. The
 * same sky moves the other way over it, so the clouds seem to. Only transforms move, so it costs next to nothing.
 */
export const Art = () => (
  <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden bg-stage">
    <img src={twilight} alt="" className="absolute inset-0 size-full scale-125 object-cover object-top blur-[5px] saturate-125 motion-safe:animate-art-drift" />
    <img src={twilight} alt="" className="absolute inset-0 size-full scale-150 object-cover object-top opacity-35 mix-blend-screen blur-xl motion-safe:animate-art-sweep" />
    {/* dark enough to read on, and the films below stand on the plain ground */}
    <div className="absolute inset-0 bg-linear-to-b from-stage/25 via-stage/45 to-stage" />
    <NoiseTexture frequency={0.8} octaves={3} noiseOpacity={0.35} className="mix-blend-overlay" />
  </div>
);
