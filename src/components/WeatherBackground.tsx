import { useEffect, useRef } from 'react';
import { PARTICLE_PRESETS } from '../constants/weather';

interface WeatherBackgroundProps {
  weatherKind: 'clear' | 'clear-night' | 'partly' | 'cloudy' | 'overcast' | 'rain' | 'snow' | 'fog';
  particlePreset: 'none' | 'drizzle' | 'rain-light' | 'rain-mod' | 'rain-heavy' | 'snow-light' | 'snow-heavy';
  windAngleOffset: number;
  enabled: boolean;
}

interface Particle {
  x: number;
  y: number;
  len: number;
  speedY: number;
  opacity: number;
  swing: number;
}

export function WeatherBackground({
  weatherKind,
  particlePreset,
  windAngleOffset,
  enabled,
}: WeatherBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!enabled || prefersReduced || particlePreset === 'none') {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const preset = PARTICLE_PRESETS[particlePreset];
    if (!preset) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const particles: Particle[] = Array.from({ length: preset.count }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      len: preset.len[0] + Math.random() * (preset.len[1] - preset.len[0]),
      speedY: preset.speedY[0] + Math.random() * (preset.speedY[1] - preset.speedY[0]),
      opacity: preset.opacity[0] + Math.random() * (preset.opacity[1] - preset.opacity[0]),
      swing: Math.random() * Math.PI * 2,
    }));

    const isRain = particlePreset.startsWith('rain') || particlePreset === 'drizzle';
    const isSnow = particlePreset.startsWith('snow');
    const lineWidth = particlePreset === 'drizzle' ? 1 : particlePreset === 'rain-heavy' ? 2 : 1.5;

    let rafId = 0;
    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const p of particles) {
        const color = `${preset.color}${p.opacity})`;
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        if (isRain) {
          ctx.lineWidth = lineWidth;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + windAngleOffset * 8, p.y + p.len);
          ctx.stroke();
          p.y += p.speedY;
          p.x += windAngleOffset * 3;
        } else if (isSnow) {
          p.swing += 0.03;
          p.x += Math.sin(p.swing) * 1.1 + windAngleOffset * 1.4;
          p.y += p.speedY;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.len, 0, Math.PI * 2);
          ctx.fill();
        }
        if (p.y > canvas.height) {
          p.y = -20;
          p.x = Math.random() * canvas.width;
        }
        if (p.x > canvas.width) p.x = 0;
        if (p.x < 0) p.x = canvas.width;
      }
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.removeEventListener('resize', resize);
      window.cancelAnimationFrame(rafId);
    };
  }, [enabled, particlePreset, windAngleOffset]);

  if (!enabled) return null;

  const showSun = weatherKind === 'clear' || weatherKind === 'partly';
  const showStars = weatherKind === 'clear-night';
  const showClouds =
    weatherKind === 'partly' ||
    weatherKind === 'cloudy' ||
    weatherKind === 'overcast' ||
    weatherKind === 'rain' ||
    weatherKind === 'snow';

  const cloudOpacity =
    weatherKind === 'partly'
      ? 'opacity-40'
      : weatherKind === 'cloudy'
      ? 'opacity-65'
      : weatherKind === 'overcast'
      ? 'opacity-75 brightness-90'
      : weatherKind === 'rain'
      ? 'opacity-80 brightness-75'
      : 'opacity-75';

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      {showSun && (
        <div
          className="sun-pulse absolute -top-24 right-[8%] h-[420px] w-[420px] rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(251, 191, 36, 0.28) 0%, rgba(245, 158, 11, 0.1) 40%, transparent 72%)',
          }}
        />
      )}

      {showStars && (
        <div
          className="absolute inset-0 opacity-70"
          style={{
            backgroundImage:
              'radial-gradient(1.5px 1.5px at 30px 40px, #fff, transparent), radial-gradient(2px 2px at 140px 110px, #fff, transparent), radial-gradient(1.5px 1.5px at 220px 170px, rgba(255,255,255,0.85), transparent), radial-gradient(2px 2px at 320px 240px, #fff, transparent)',
            backgroundSize: '360px 360px',
          }}
        />
      )}

      {showClouds && (
        <div className={`absolute inset-0 transition-opacity duration-1000 ${cloudOpacity}`}>
          <div
            className="cloud-drift absolute top-[6%] h-48 w-[520px] rounded-full blur-2xl"
            style={{
              animationDuration: '145s',
              animationDelay: '-20s',
              background:
                'radial-gradient(ellipse at 45% 50%, rgba(255,255,255,0.55) 0%, rgba(255,255,255,0.18) 55%, transparent 80%)',
            }}
          />
          <div
            className="cloud-drift absolute top-[26%] h-40 w-[420px] rounded-full blur-2xl"
            style={{
              animationDuration: '125s',
              animationDelay: '-65s',
              background:
                'radial-gradient(ellipse at 50% 50%, rgba(255,255,255,0.48) 0%, rgba(255,255,255,0.14) 55%, transparent 80%)',
            }}
          />
          <div
            className="cloud-drift absolute top-[54%] h-44 w-[620px] rounded-full blur-2xl"
            style={{
              animationDuration: '175s',
              animationDelay: '-105s',
              background:
                'radial-gradient(ellipse at 50% 50%, rgba(255,255,255,0.42) 0%, rgba(255,255,255,0.12) 55%, transparent 80%)',
            }}
          />
        </div>
      )}

      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
}
