import type { CSSProperties, PointerEvent } from 'react';
import { ArrowUpRight, MapPin } from 'lucide-react';

const RING_COUNT = 22;

function trackRadarPointer(event: PointerEvent<HTMLDivElement>) {
  if (event.pointerType === 'touch') return;

  const model = event.currentTarget;
  const { left, top, width, height } = model.getBoundingClientRect();
  const x = Math.min(1, Math.max(0, (event.clientX - left) / width));
  const y = Math.min(1, Math.max(0, (event.clientY - top) / height));

  model.style.setProperty('--radar-pointer-x', String(x));
  model.style.setProperty('--radar-pointer-y', String(y));
}

export interface RadarHeroHudProps {
  activeLoops: number;
  responseRate: number;
  walkinsCount: number;
  walkinsRefreshing: boolean;
  homeCity: string;
  nextUrgentLabel?: string;
  onOpenWalkins: () => void;
  onOpenNearby: () => void;
}

export function RadarHeroHud({
  activeLoops,
  responseRate,
  walkinsCount,
  walkinsRefreshing,
  homeCity,
  nextUrgentLabel,
  onOpenWalkins,
  onOpenNearby,
}: RadarHeroHudProps) {
  return (
    <section className="pipeline-cover" aria-label="Application overview">
      <div className="pipeline-main">
        <div className="pipeline-copy">
          <p className="pipeline-city"><MapPin size={14} />{homeCity}</p>
          <h2><span>Applications</span>{' '}<em>Pipeline</em></h2>
          {nextUrgentLabel && <p className="pipeline-next">Next up: {nextUrgentLabel}</p>}
          <div className="pipeline-actions">
            <button type="button" onClick={onOpenWalkins}>Walk-ins <ArrowUpRight size={16}/></button>
            <button type="button" onClick={onOpenNearby}>Nearby companies <ArrowUpRight size={16}/></button>
          </div>
        </div>
        <div
          className="pipeline-model"
          aria-hidden="true"
          onPointerEnter={trackRadarPointer}
          onPointerMove={trackRadarPointer}
        >
          <div className="pipeline-glow" />
          <div className="pipeline-art">
            <div className="pipeline-rings">
              {Array.from({ length: RING_COUNT }, (_, index) => (
                <i
                  key={index}
                  style={{
                    '--radar-ring-point': index / (RING_COUNT - 1),
                    transform: [
                      `translate3d(${(index - 10) * 2}px, 0, ${(index - 11) * 4}px)`,
                      `rotateX(${index * 1.8}deg)`,
                      `rotateZ(${-38 + index * 3}deg)`,
                      `scale(${1 - index * 0.016})`,
                    ].join(' '),
                  } as CSSProperties}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
      <dl className="pipeline-strip">
        <div><dt>In progress</dt><dd>{activeLoops}</dd></div>
        <div><dt>Response rate</dt><dd>{responseRate}%</dd></div>
        <div><dt>Local walk-ins</dt><dd>{walkinsRefreshing && !walkinsCount ? 'Loading' : walkinsCount}</dd></div>
      </dl>
    </section>
  );
}
