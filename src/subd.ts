// The SubD core: a net of quads (control points and faces, open rims and creases), one step of Catmull–Clark
// subdivision, the points where the smooth limit surface passes each control point, and the skin as triangles.
import { creaseNeighbours } from './polysub'

// A net of quads: positions [x, y, z, …], quads four point indices each (anticlockwise seen from outside). open: it has
// rims (edges with one face), which stay as cubic B-splines. creases: point pairs [a, b, …] whose edges stay sharp.
export type QuadNet = { positions: Float64Array; quads: Uint32Array; open?: boolean; creases?: Uint32Array }
// Triangles: positions [x, y, z, …] and three point indices a triangle.
export type MeshData = { positions: Float32Array<ArrayBuffer>; indices: Uint32Array<ArrayBuffer> }

// One step of Catmull–Clark subdivision of a closed all-quad net: every quad becomes four.
export function subdivide(net: QuadNet): QuadNet {
  const P = net.positions, Q = net.quads
  const V = P.length / 3, F = Q.length / 4
  const edgeOf = new Map<number, number>()
  const fe = new Uint32Array(F * 4)
  const e0: number[] = [], e1: number[] = [], f0: number[] = [], f1: number[] = []
  for (let f = 0; f < F; f++) for (let k = 0; k < 4; k++) {
    const a = Q[f * 4 + k], b = Q[f * 4 + ((k + 1) & 3)]
    const key = a < b ? a * V + b : b * V + a
    let e = edgeOf.get(key)
    if (e === undefined) { e = e0.length; edgeOf.set(key, e); e0.push(a); e1.push(b); f0.push(f); f1.push(-1) } else f1[e] = f
    fe[f * 4 + k] = e
  }
  const E = e0.length, FP = V + E
  const out = new Float64Array((V + E + F) * 3)
  for (let f = 0; f < F; f++) for (let a = 0; a < 3; a++) {
    out[(FP + f) * 3 + a] = (P[Q[f * 4] * 3 + a] + P[Q[f * 4 + 1] * 3 + a] + P[Q[f * 4 + 2] * 3 + a] + P[Q[f * 4 + 3] * 3 + a]) / 4
  }
  // Crease edges, by edge index: their points are their midpoints.
  const sharp = new Uint8Array(E)
  if (net.creases) for (let c = 0; c + 1 < net.creases.length; c += 2) {
    const a = net.creases[c], b = net.creases[c + 1], e = edgeOf.get(a < b ? a * V + b : b * V + a)
    if (e !== undefined) sharp[e] = 1
  }
  for (let e = 0; e < E; e++) for (let a = 0; a < 3; a++) {
    const mid = P[e0[e] * 3 + a] + P[e1[e] * 3 + a]
    out[(V + e) * 3 + a] = f1[e] < 0 || sharp[e] ? mid / 2 : (mid + out[(FP + f0[e]) * 3 + a] + out[(FP + f1[e]) * 3 + a]) / 4
  }
  const nf = new Uint32Array(V), ne = new Uint32Array(V), sf = new Float64Array(V * 3), se = new Float64Array(V * 3)
  for (let f = 0; f < F; f++) for (let k = 0; k < 4; k++) {
    const v = Q[f * 4 + k]
    nf[v]++
    for (let a = 0; a < 3; a++) sf[v * 3 + a] += out[(FP + f) * 3 + a]
  }
  for (let e = 0; e < E; e++) for (const v of [e0[e], e1[e]]) {
    ne[v]++
    for (let a = 0; a < 3; a++) se[v * 3 + a] += (P[e0[e] * 3 + a] + P[e1[e] * 3 + a]) / 2
  }
  for (let v = 0; v < V; v++) {
    const n = ne[v]
    for (let a = 0; a < 3; a++) {
      out[v * 3 + a] = n < 3 ? P[v * 3 + a] : (sf[v * 3 + a] / nf[v] + 2 * se[v * 3 + a] / n + (n - 3) * P[v * 3 + a]) / n
    }
  }
  // An open rim is a cubic B-spline of its own: each point on it takes an eighth of its two neighbours on the rim and
  // six eighths of itself, so the rim stays round and doesn't curl in. A point where rims meet stays put.
  if (net.open) {
    const nb = new Uint32Array(V), sb = new Float64Array(V * 3)
    for (let e = 0; e < E; e++) if (f1[e] < 0) for (const [v, w] of [[e0[e], e1[e]], [e1[e], e0[e]]]) {
      nb[v]++
      for (let a = 0; a < 3; a++) sb[v * 3 + a] += P[w * 3 + a]
    }
    for (let v = 0; v < V; v++) if (nb[v]) for (let a = 0; a < 3; a++) out[v * 3 + a] = nb[v] === 2 ? (sb[v * 3 + a] + 6 * P[v * 3 + a]) / 8 : P[v * 3 + a]
  }
  // A point on a crease, as on a rim: on two crease edges, (N1 + 6P + N2) / 8; on more, it stays (a corner).
  let creases: Uint32Array | undefined
  if (net.creases?.length) {
    const c = creaseNeighbours(V, P, net.creases)
    for (let v = 0; v < V; v++) if (c.n[v] >= 2) for (let a = 0; a < 3; a++) out[v * 3 + a] = c.n[v] === 2 ? (c.sum[v * 3 + a] + 6 * P[v * 3 + a]) / 8 : P[v * 3 + a]
    const next: number[] = []
    for (let e = 0; e < E; e++) if (sharp[e]) next.push(e0[e], V + e, V + e, e1[e])
    creases = Uint32Array.from(next)
  }
  const quads = new Uint32Array(F * 16)
  for (let f = 0; f < F; f++) for (let k = 0; k < 4; k++) {
    const o = (f * 4 + k) * 4
    quads[o] = Q[f * 4 + k]; quads[o + 1] = V + fe[f * 4 + k]; quads[o + 2] = FP + f; quads[o + 3] = V + fe[f * 4 + ((k + 3) & 3)]
  }
  return { positions: out, quads, ...(net.open ? { open: true } : {}), ...(creases ? { creases } : {}) }
}

// Each corner of an all-quad net moved to where the smooth surface passes it: (n²P + 4·Σedge + Σdiagonal) / n(n+5).
export function limitPositions(net: QuadNet): Float64Array {
  const P = net.positions, Q = net.quads, V = P.length / 3
  const n = new Uint32Array(V), sum = new Float64Array(V * 3)
  for (let f = 0; f < Q.length; f += 4) for (let k = 0; k < 4; k++) {
    const v = Q[f + k], b = Q[f + ((k + 1) & 3)], c = Q[f + ((k + 2) & 3)], d = Q[f + ((k + 3) & 3)]
    n[v]++
    // Each edge neighbour is met by two faces: 2 each, so 4 in all; the diagonal once.
    for (let a = 0; a < 3; a++) sum[v * 3 + a] += 2 * (P[b * 3 + a] + P[d * 3 + a]) + P[c * 3 + a]
  }
  const out = new Float64Array(V * 3)
  for (let v = 0; v < V; v++) for (let a = 0; a < 3; a++) {
    out[v * 3 + a] = n[v] ? (n[v] * n[v] * P[v * 3 + a] + sum[v * 3 + a]) / (n[v] * (n[v] + 5)) : P[v * 3 + a]
  }
  // On an open rim the surface ends on the rim's own B-spline: a sixth of each neighbour on the rim, four sixths of the
  // point. A rim edge is one no quad uses the other way round.
  if (net.open) {
    const used = new Set<number>()
    for (let f = 0; f < Q.length; f += 4) for (let k = 0; k < 4; k++) used.add(Q[f + k] * V + Q[f + ((k + 1) & 3)])
    const nb = new Uint32Array(V), sb = new Float64Array(V * 3)
    for (let f = 0; f < Q.length; f += 4) for (let k = 0; k < 4; k++) {
      const a = Q[f + k], b = Q[f + ((k + 1) & 3)]
      if (used.has(b * V + a)) continue
      for (const [v, w] of [[a, b], [b, a]]) { nb[v]++; for (let d = 0; d < 3; d++) sb[v * 3 + d] += P[w * 3 + d] }
    }
    for (let v = 0; v < V; v++) if (nb[v]) for (let d = 0; d < 3; d++) out[v * 3 + d] = nb[v] === 2 ? (sb[v * 3 + d] + 4 * P[v * 3 + d]) / 6 : P[v * 3 + d]
  }
  // On a crease, the same: its own B-spline; a corner of creases stays.
  if (net.creases?.length) {
    const c = creaseNeighbours(V, P, net.creases)
    for (let v = 0; v < V; v++) if (c.n[v] >= 2) for (let d = 0; d < 3; d++) out[v * 3 + d] = c.n[v] === 2 ? (c.sum[v * 3 + d] + 4 * P[v * 3 + d]) / 6 : P[v * 3 + d]
  }
  return out
}

// Two triangles a quad, split along its shorter diagonal.
export function triangulate(quads: Uint32Array, positions: ArrayLike<number>): MeshData {
  const indices = new Uint32Array((quads.length / 4) * 6)
  const d2 = (i: number, j: number) => (positions[i * 3] - positions[j * 3]) ** 2 + (positions[i * 3 + 1] - positions[j * 3 + 1]) ** 2 + (positions[i * 3 + 2] - positions[j * 3 + 2]) ** 2
  for (let f = 0, o = 0; f < quads.length; f += 4) {
    const a = quads[f], b = quads[f + 1], c = quads[f + 2], d = quads[f + 3]
    if (d2(a, c) <= d2(b, d)) { indices.set([a, b, c, a, c, d], o) } else { indices.set([a, b, d, b, c, d], o) }
    o += 6
  }
  return { positions: Float32Array.from(positions), indices }
}

// A net subdivided `levels` times, as triangles on its smooth surface.
export function skinNet(net: QuadNet, levels: number): MeshData {
  let q = net
  for (let l = 0; l < levels; l++) q = subdivide(q)
  return triangulate(q.quads, limitPositions(q))
}
