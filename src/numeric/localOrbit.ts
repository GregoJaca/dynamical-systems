import type { CompiledSystem, EquilibriumAnalysis, ViewportBounds } from '../core/types';
import { integrateRK45 } from './rk45';

/**
 * Integrate an orbit in both time directions, stopping at the viewport or at a
 * numerically resolved equilibrium. Never extend it with a local normal-form
 * approximation: those synthetic tails can add hundreds of windings that do
 * not belong to the actual orbit and become very dark when the view zooms in.
 */
export function flowOrbit(
  compiled: CompiledSystem,
  y0: number[],
  viewport: ViewportBounds,
  equilibria: EquilibriumAnalysis[],
  direction: 1 | -1,
  budget = 80,
): { points: number[][]; limitId: string } {
  const span = viewportSpan(viewport);
  const stopRadius = Math.min(0.045, Math.max(span / 450, 1e-4));
  const pieces: number[][] = [];
  let y = y0.slice();
  let spent = 0;
  let limitId = 'unresolved';
  while (spent < budget) {
    const step = Math.min(28, budget - spent);
    const result = integrateRK45({
      t0: 0,
      t1: direction * step,
      y0: y,
      params: compiled.parameterValues,
      f: compiled.f,
      rtol: 1e-5,
      atol: 1e-7,
      maxSteps: 1800,
      viewport,
      viewportMargin: 0.04,
      equilibria: equilibriumStops(equilibria),
      equilibriumRadius: stopRadius,
      velocityStop: 1e-8,
      sampleDistance: span / 160,
      blowUpRadius: 1e4,
      detectPeriodic: equilibria.some((eq) => (eq.classification2D ?? '').includes('center')),
    });
    pieces.push(...result.y.slice(1));
    spent += step;
    if (result.equilibriumId) limitId = result.equilibriumId;
    if (result.status === 'periodicOrbitDetected') limitId = 'limit_cycle';
    if (result.status === 'viewportExit' || result.status === 'blowUp') limitId = 'infinity';
    if (result.status !== 'tmax' && result.status !== 'maxSteps') break;
    const last = result.y.at(-1) ?? pieces.at(-1);
    if (!last) break;
    y = last;
    if (!movingCloser(y0, last, equilibria, direction)) break;
  }
  return { points: pieces, limitId };
}

/**
 * Close only a genuine, well-aligned saddle arrival. A focus is never reached
 * in finite time, so its curve must stop where the integrator stopped.
 */
export function completeArrival(
  points: number[][],
  which: 'start' | 'end',
  compiled: CompiledSystem,
  equilibria: EquilibriumAnalysis[],
  timeSign: 1 | -1,
): { points: number[][]; equilibriumId?: string } {
  if (points.length === 0) return { points };
  const index = which === 'end' ? points.length - 1 : 0;
  const point = points[index];
  if (!point) return { points };
  const candidates = equilibria
    .filter(isSaddleLike)
    .map((eq) => ({ eq, gap: dist(point, eq.coords) }))
    .filter((item) => item.gap < 0.03)
    .sort((a, b) => a.gap - b.gap);
  for (const candidate of candidates) {
    if (closingCosine(compiled, candidate.eq, point, timeSign) > 0.9) {
      const next = which === 'end' ? [...points, candidate.eq.coords.slice()] : [candidate.eq.coords.slice(), ...points];
      return { points: next, equilibriumId: candidate.eq.id };
    }
  }
  return { points };
}

export function equilibriumStops(equilibria: EquilibriumAnalysis[]): Array<{ id: string; coords: number[]; role: 'sink' | 'saddle' }> {
  return equilibria.map((eq) => ({ id: eq.id, coords: eq.coords, role: isSaddleLike(eq) ? 'saddle' : 'sink' }));
}

function isSaddleLike(eq: EquilibriumAnalysis): boolean {
  const name = `${eq.classification2D ?? ''} ${eq.classification3D ?? ''}`;
  if (name.includes('saddle')) return true;
  const real = eq.eigenvalues.filter((lambda) => Math.abs(lambda.im) < 1e-6).map((lambda) => lambda.re);
  return real.some((value) => value > 1e-6) && real.some((value) => value < -1e-6);
}

function closingCosine(compiled: CompiledSystem, eq: EquilibriumAnalysis, point: number[], timeSign: 1 | -1): number {
  let velocity: number[];
  try {
    velocity = compiled.f(0, point, compiled.parameterValues);
  } catch {
    return 0;
  }
  let dot = 0;
  let speed = 0;
  let gap = 0;
  for (let index = 0; index < point.length; index += 1) {
    const toward = (eq.coords[index] ?? 0) - (point[index] ?? 0);
    const component = timeSign * (velocity[index] ?? 0);
    dot += component * toward;
    speed += component * component;
    gap += toward * toward;
  }
  const denom = Math.sqrt(speed * gap);
  if (denom < 1e-14) return 1;
  return dot / denom;
}

function movingCloser(start: number[], last: number[], equilibria: EquilibriumAnalysis[], direction: 1 | -1): boolean {
  const attractors = equilibria.filter((eq) => canAttract(eq, direction));
  if (attractors.length === 0) return false;
  const before = Math.min(...attractors.map((eq) => dist(start, eq.coords)));
  const after = Math.min(...attractors.map((eq) => dist(last, eq.coords)));
  return after < before * 0.98;
}

function canAttract(eq: EquilibriumAnalysis, timeSign: 1 | -1): boolean {
  if (eq.radialCubic != null && Math.abs(eq.radialCubic) > 1e-4 && eq.radialCubic * timeSign < 0) return true;
  return eq.eigenvalues.some((lambda) => lambda.re * timeSign < -1e-6);
}

function viewportSpan(viewport: ViewportBounds): number {
  return Math.max(viewport.xMax - viewport.xMin, viewport.yMax - viewport.yMin, (viewport.zMax ?? 1) - (viewport.zMin ?? -1), 1e-3);
}

function dist(a: number[], b: number[]): number {
  let sum = 0;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i += 1) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    sum += d * d;
  }
  return Math.sqrt(sum);
}
