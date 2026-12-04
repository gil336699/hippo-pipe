// MultiPipe's own inputs as one settings object, and the whole net from a network of segments: the curves (as given, or
// a spline through them, lib/splinecurves), the sizes (NodeSize and SizePoints) and the rest of MultiPipe's inputs.
import { multiPipe, type MultiPipeOptions, type MultiPipeStats } from './multipipe'
import { SPLINE_FIT, splineCurves } from './splinecurves'
import type { QuadNet } from './subd'

// A tube's end: round (a cap), flat (one face, its rim a crease) or open.
export type CapType = 'round' | 'flat' | 'none'
// MultiPipe's (Grasshopper) inputs. sizes: where NodeSize comes from: veins, each point the largest radius of its
// segments there (a SizePoint at every point); one, nodeSize everywhere; gradient, a SizePoint at every point, sized
// evenly from `from` at the network's start along `axis` to `to` at its end (two SizePoints alone would split the
// network in two, as MultiPipe spreads them). kink in radians, as MultiPipe's. curves: the segments as given, or a
// spline through them with points `spacing` tube radii apart (lib/splinecurves).
export type RhinoPipe = { sizes: 'veins' | 'one' | 'gradient'; nodeSize: number; axis: 'x' | 'y' | 'z'; from: number; to: number; endOffset: number; strutSize: number; segment: number; kink: number; cubeFit: number; curves: 'grown' | 'spline'; spacing: number }
export const RHINO_PIPE: RhinoPipe = { sizes: 'veins', nodeSize: 0.5, axis: 'x', from: 0.5, to: 1, endOffset: 1, strutSize: 1, segment: 0, kink: 0.6, cubeFit: 0, curves: 'spline', spacing: SPLINE_FIT.spacing }

// MultiPipe's inputs for a network from these settings: the gradient's SizePoints at every point.
export function rhinoOptions(segs: Float64Array, rhino: RhinoPipe, cap: CapType): MultiPipeOptions {
  const base: MultiPipeOptions = { endOffset: rhino.endOffset, strutSize: rhino.strutSize, segment: rhino.segment, kink: rhino.kink, cubeFit: rhino.cubeFit, caps: cap }
  if (rhino.sizes === 'one') return { ...base, nodeSize: rhino.nodeSize }
  if (rhino.sizes !== 'gradient') return base
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
  for (let s = 0; s + 7 < segs.length; s += 8) for (const o of [0, 3]) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], segs[s + o + a]); hi[a] = Math.max(hi[a], segs[s + o + a]) }
  const ax = { x: 0, y: 1, z: 2 }[rhino.axis], span = Math.max(1e-9, hi[ax] - lo[ax])
  const seen = new Set<string>(), points: number[] = [], sizes: number[] = []
  for (let s = 0; s + 7 < segs.length; s += 8) for (const o of [0, 3]) {
    const key = `${segs[s + o]},${segs[s + o + 1]},${segs[s + o + 2]}`
    if (seen.has(key)) continue
    seen.add(key); points.push(segs[s + o], segs[s + o + 1], segs[s + o + 2])
    sizes.push(rhino.from + ((rhino.to - rhino.from) * (segs[s + o + ax] - lo[ax])) / span)
  }
  return { ...base, sizePoints: { points, sizes } }
}

// The curves MultiPipe gets: as given, or splined with points spaced to the tube MultiPipe will build there (its
// NodeSize, the gradient's size or the segment's own, times StrutSize).
export function rhinoCurves(segs: Float64Array, rhino: RhinoPipe): Float64Array {
  if (rhino.curves !== 'spline') return segs
  const strut = rhino.strutSize
  let size = (_p: number[], r: number) => r * strut
  if (rhino.sizes === 'one') size = () => rhino.nodeSize * strut
  else if (rhino.sizes === 'gradient') {
    const ax = { x: 0, y: 1, z: 2 }[rhino.axis]
    let lo = Infinity, hi = -Infinity
    for (let s = 0; s + 7 < segs.length; s += 8) for (const o of [0, 3]) { lo = Math.min(lo, segs[s + o + ax]); hi = Math.max(hi, segs[s + o + ax]) }
    const span = Math.max(1e-9, hi - lo)
    size = p => (rhino.from + ((rhino.to - rhino.from) * (p[ax] - lo)) / span) * strut
  }
  return splineCurves(segs, { spacing: rhino.spacing, turn: SPLINE_FIT.turn, kink: rhino.kink }, size)
}

// The whole net for a network of segments [ax, ay, az, bx, by, bz, ra, rb, …] (radius at each end), as Rhino's MultiPipe
// builds it from these settings. ends: points [x, y, z, …] where a tube should end flat even with round caps (say, where
// it comes in through a model's skin).
export function rhinoPipe(segs: Float64Array, rhino: RhinoPipe = RHINO_PIPE, cap: CapType = 'round', ends?: number[]): { net: QuadNet; stats: MultiPipeStats } {
  const curves = rhinoCurves(segs, rhino)
  return multiPipe(curves, { ...rhinoOptions(curves, rhino, cap), ...(ends?.length ? { flatEnds: ends } : {}) })
}
