# hippo-pipe

Smooth tubes round a network of curves, built the way Rhino's **MultiPipe** (the Grasshopper component) builds them: the same control net, point for point and face for face, which a SubD smooths into a watertight surface. With the SubD core to smooth it, and a STEP writer so CAD tools get true smooth surfaces.

It is the engine behind [Vessel Studio 3D](https://github.com/gil336699/vessel-studio-3d) (Forks: Rhino) and [Remesh Studio](https://github.com/gil336699/remesh-studio).

Not affiliated with Robert McNeel & Associates. Rhino and Grasshopper are their trademarks. Every rule here was worked out by running MultiPipe and comparing its output (black-box testing); none of Rhino's code was looked at or decompiled.

## What it does

```
segments [a, b, ra, rb, …]  →  rhinoPipe()  →  SubD control net  →  skinNet()  →  triangles (STL, 3MF)
                                                         └──────→  stepFile()  →  STEP (smooth B-spline patches)
```

- **Nodes** where veins meet: two poles and a seam between each two neighbours (2–3 veins, or 4+ in one plane); otherwise the corners of the convex hull of the veins' directions, close corners fused (unless a vein's mouth would be left fewer than 4 points), side points where an edge would be long. Optionally a cube (CubeFit).
- **Tubes** between nodes and to tips: loops EndOffset past each mouth, a ring at every point of a curve turned with its bend, Segment rings in long gaps, round, flat or open ends.
- **Sizes** from each point (SizePoints), one NodeSize, or a gradient; StrutSize scales the tubes.
- **Curves** as given, or a smooth spline through them with rings spaced to the tube's width (fewer, rounder rings than one a segment).

## Use

Add it as a git submodule pinned to a release (what both apps do), and import from its source:

```sh
git submodule add https://github.com/gil336699/hippo-pipe.git vendor/hippo-pipe
git -C vendor/hippo-pipe checkout v1.4.0
```

```ts
import { rhinoPipe, RHINO_PIPE, skinNet, stepFile } from '../vendor/hippo-pipe/src'

// Two segments: a vein from the origin to (10, 0, 0) and on to (10, 8, 0), 0.5 mm radius at every end.
const segs = Float64Array.from([0, 0, 0, 10, 0, 0, 0.5, 0.5, 10, 0, 0, 10, 8, 0, 0.5, 0.5])
const { net } = rhinoPipe(segs, { ...RHINO_PIPE, curves: 'grown' }, 'round')   // the SubD control net
const mesh = skinNet(net, 2)                                                       // triangles on its smooth surface
const step = stepFile([{ name: 'tubes', ...net }], 'tubes')                        // STEP text, in chunks
```

It is plain TypeScript (strict, no dependencies), so a Vite or Vitest project compiles it as its own; CI checks out submodules (`actions/checkout` with `submodules: true`).

## API

| Export | What it is |
| --- | --- |
| `rhinoPipe(segs, rhino?, cap?, ends?)` | The whole net from segments and MultiPipe's settings: `{ net, stats }`. `ends`: points where a tube ends flat even with round caps. |
| `RHINO_PIPE`, `RhinoPipe` | MultiPipe's inputs: sizes (`veins`, `one`, `gradient`), NodeSize, EndOffset, StrutSize, Segment, KinkAngle, CubeFit, curves (`grown`, `spline`), ring spacing. |
| `multiPipe(segs, options)`, `multiPipeCage(segs, options)` | MultiPipe itself on segments: the all-quad net, or the control net before its faces of 3+ sides are split. |
| `rhinoOptions`, `rhinoCurves` | The two steps `rhinoPipe` takes: MultiPipe's options from the settings, and the curves it gets. |
| `splineCurves(segs, fit?, size?)` | A spline through each vein's points, with points spaced to the tube's width; forks, tips and kinks stay put. |
| `subdivide(net)`, `limitPositions(net)`, `skinNet(net, levels)`, `triangulate` | Catmull–Clark subdivision with open rims and creases, the limit surface's points, the skin as triangles. |
| `quadPatches(net)`, `stepFile(parts, product)` | Each quad's smooth B-spline patch, and a STEP file of closed solids. |
| `nodeOf(D, r)`, `fitPlane(P)`, `NODE_REACH` | A node on its own; the least-squares plane; how far a node's points may reach (8 ρ). |

## How exact it is

Against Rhino 9's MultiPipe, to 0.0001 mm, every point and face:

| Test | Exact |
| --- | --- |
| Sweep: 10 networks × NodeSize 0.5, 1 × EndOffset 0–2 × StrutSize 0.5–1.5 × Segment 0, 2 × Caps | 1,296 of 1,440 |
| Random forks of 3 veins / of 3 tapered veins | 100 of 100 / 44 of 44 |
| Random forks of 4 to 8 veins | 481 of 500 (7 more with no 8 ρ cap) |
| Forks near the hardest of those: nudged at random / turned whole / in 24 vein orders | 358 of 366 / 100 of 100 / 607 of 720 |
| CubeFit: tees at every angle and CubeFit, corners, bends, 3D tees | 125 of 125 |
| Loops: three node shapes, seven EndOffsets, struts stepped | 7,192 of 7,224 (the rest exact ties) |
| An attractor lattice, decoded from a Grasshopper picture | 7 of 7 |
| 49 grown vein networks (Vessel Studio 3D's presets, 100 to 600 attractors) | 99.98 % of points, 99.89 % of faces; 34 networks every point, 24 every point and face |

The smooth surface passes each control point where Rhino's SubD does, to 0.000001 mm. What still differs, and how every rule was found, is in [docs/decoding.md](docs/decoding.md): 8 random forks with veins 19° or more apart (three of them first fusions Rhino makes where a mouth keeps only 3 points), 3 where Rhino's seam between two veins under 4° apart lies past the strut's tip, one band in a test tree and some 60 faces in the grown networks (where a mouth meets a ring of fewer points), 13 points and some 105 faces in a Voronoi lattice of straight struts (9 points Rhino builds in single precision), a few loops next to a bend, and two near-flat cones off by 0.00014 mm.

One deliberate difference: a node's points stay within 8 ρ of it (ρ = 1.5 × the radius). It stops the spikes two veins leaving almost side by side throw: Rhino's own seam reaches 9 to 85 ρ in 10 of the 600 random forks (veins 0.7° to 12° apart; 85 ρ is 64 times the radius, far past the strut's own end), and 7.6 ρ at most in every other case tested.

## Develop

```sh
npm install
npm run lint     # ESLint, no warnings
npm test         # Vitest: every fixture is Rhino's own net
npm run build    # TypeScript, strict
```

The fixtures in `test-fixtures/multipipe` are control nets Rhino 9 built (its SubD control points, faces and limit points), each with a test that fails if its rule is undone. New rules come with a new Rhino fixture.

## Licence

MIT. See [LICENSE](LICENSE).
