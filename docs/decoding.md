# How hippo-pipe's rules were decoded

These are the working notes from decoding Rhino's MultiPipe (the Grasshopper component), round by round, as they were
written during the work in Vessel Studio 3D (2026-12-02 and 03). Every rule came from running MultiPipe in Rhino 9
(through `rhinocode` and Grasshopper's NodeInCode) and comparing its control nets with ours: black-box testing only,
nothing of Rhino's code looked at or decompiled.

Paths in the notes (`local/probe/…`, `local/wt/…`, the scratchpad's `mp/…`) are the probe scripts and Rhino runs of that
work, in Vessel Studio 3D's gitignored `local/` folder; they are not part of this repository. The rules themselves are
in `src/`, and each has a test on Rhino's own nets in `src/multipipe.test.ts`.

---

# Reverse-engineering Rhino MultiPipe (2026-12-02)

Gil: "I want it work exactly in rhino multipipe", "do thorough test and full factorial sweep". Rhino 9.1 (evaluation, Gil
signed in), driven by `rhinocode script`; MultiPipe called as the Grasshopper component through NodeInCode, so every
input is reachable without a document window.

**The component:** `MultiPipe(Curves, NodeSize, SizePoints, EndOffset, StrutSize, Segment, KinkAngle, CubeFit, Caps) →
Pipe (SubD)`. Defaults: NodeSize 0.5, EndOffset 1, StrutSize 1, Segment 0, KinkAngle 0.6, CubeFit 0, Caps 0 (none).
NodeSize: pipe radius (one, or one per SizePoint, interpolated). EndOffset: the first edge loop's distance from the node
as a multiple of NodeSize; 0 adds none. StrutSize: struts' size as a multiple of NodeSize (<1 taper, >1 bulge).
Segment: loop spacing along struts; 0 adds none. CubeFit: 0–1, how readily a node is fitted with a cube. Caps: 0 none,
1 round, 2 flat.

**Full factorial** (`sweep.py`, `sweep.json`, nets in `data/sweep-nets.tgz`): the 10 test networks × NodeSize {0.5, 1} ×
EndOffset {0, 0.5, 1, 2} × StrutSize {0.5, 1, 1.5} × Segment {0, 2} × CubeFit {0, 1} × Caps {0, 1, 2} = 2,880 runs,
0 errors, every one a single piece.

**What it builds (Caps none):**
- **All quads, and the node has no faces of its own.** The struts' mouths share their points edge to edge.
- **Ring sizes vary, 4 to 6, per strut, and a strut keeps its size to its tip.** Between two nodes of different sizes
  it changes with triangles (the tree: 32 triangles, 32 valence-5 points).
- **Rings:** a square of corner radius 1.5 × NodeSize (so the limit surface passes through NodeSize at its corners),
  its corners facing the node's poles. The tip ring sits exactly at the line's end, open, with crease edges.
- **Loops:** with EndOffset > 0, one loop EndOffset × NodeSize past the mouth (0.5, 1, 2 all give the same topology);
  Segment adds more; a large NodeSize drops loops where there's no room.
- **StrutSize and CubeFit (on these cases) never change the topology.**
- **Caps:** round doubles the face count; flat adds a few, with 5- and 6-sided faces on bigger rings.

**The node** (`nodes.py`: 51 single-node cases; `nodestat.py`, `mouths.py`):
- Its corner points come from the convex hull of the strut directions: each hull face is a corner, shared by the struts
  round it (a triangle: valence 6; a merged quad: valence 8). Octahedral struts: 8 corners, rings 4. Cube-corner
  struts: 6 corners, rings 6.
- Struts all in one plane, or all on a cone (coplanar tips), make two poles and one seam point between each two
  neighbours, all rings 4 (the Y: 2 poles + 3 seams, as 1.17's shared forks; the flat X: two valence-8 poles).
- Mouths with fewer than 4 corners get extra side points; some of the hull's triangles are merged into quads first.
  Which ones exactly isn't pinned yet: a hull/merge/split rule (`hyp.py`) matches 41 of 51 cases' ring sizes.
- Two nearly parallel branches get a seam point pushed far out between them (5.7 mm on 8 mm struts).

## The node rule, decoded so far (probes `data/probe`, 600 random nodes `data/rand`)

Symmetric test nodes have exact ties that MultiPipe breaks by processing order (the same node rotated, or with its
struts listed in another order, comes out differently), so the rules were fitted on 600 random generic nodes of 3–8
struts (a third with a near-straight trunk through them).

1. **Corners** (points where 3+ tubes meet): one per face of the convex hull of the unit strut directions, on that
   face's normal, at the distance where it is ρ = 1.5 × NodeSize from its struts' axes (ρ / sin of the angle to them).
   Unfused corners match MultiPipe's exactly.
2. **Fusing:** two neighbouring corners closer than about 0.73 (≈ ρ, NodeSize 0.5) become one point at their mean.
   Right on 97 % of 4,551 sides; whole nodes 356 of 600 exact. Misses: near-flat quads of the hull split along the other
   diagonal; chains; nearly flat nodes that MultiPipe builds with two poles instead.
3. **Side points** (where 2 tubes meet): on the seam between the two tubes, where both are ρ from the axes (its
   distance is 0.93–1.0 of ρ / sin(half the angle between the struts)). Added when that seam reaches past the side's
   corners (seam radius > 1.2 × the farther corner's): right on 89 % of 3,657 sides. Every mouth ends with at least 4
   points. Not yet exact.
4. **Flat or cone-shaped nodes** (all tips in one plane): two poles and a seam point between each two neighbours.

Not used: decompiling Rhino (its licence forbids it); everything here is from running MultiPipe and reading results.

## Round 2 of decoding (pictures: `sweep-chart.png`, `multipipe-grid.png` A1–J6)

**Corners, now:** three struts → two poles (always). Otherwise hull corners, fused nearest pair first while closer than
0.75 (= ρ), the fused point at the mean. Exact corner layout on random nodes: 3 struts 100/100, 4 struts 104/104,
5 struts 101/112, 6: 70/88, 7: 67/101, 8: 53/95 (495/600). Tried and worse: angle thresholds, farthest-first, a
"keep 3 corners" guard (fits two hand-worked cases, breaks 174), linkages min/max/average, reprojected positions,
an explicit flatness test for poles (only 3-strut nodes need one).

**Side points, now:** sides are consecutive corners round a strut (in pole nodes, neighbours round the pole axis:
every seam is split, rings 4). In tetrahedral 4-strut nodes MultiPipe works strut by strut in index order: a strut
short of 4 splits nearly all its sides (gaps over ~93°); one already at 4 splits only wide gaps; the wide-gap threshold
fits 118° in one node and not another, so a hidden factor remains. Ring sizes from the current rule: 3 struts 100/100,
4 struts 75/104, more struts far less.

**Daniel Piker's GitHub** has no MultiPipe; Exoskeleton2 (2014, LGPL-3.0, with Stasiuk) builds nodes from the convex
hull of the struts' cross-section rings, a forerunner.

## Public sources (2026-12-02)

Daniel Piker on the McNeel forum and bug tracker (URLs in the session; `MultiPipeNotes.pdf` is his input notes):
- Nodes are a **spherical Voronoi** of the strut directions (= the hull corners above), then "a lot of further
  topological processing to get rid of short edges, turn it into pipes with similar numbers of sides and connect it
  all up with quads".
- Elbow points come from where the two struts' cylinders intersect (our seam points).
- ×1.5: "A radius of 1 for this [control polygon] results in a SubD of radius 2/3."
- The **Rhino command** prioritises all quads and 4-sided pipes; the **Grasshopper component** (what this study ran,
  via NodeInCode) allows more 3-sided faces and gives symmetric results. 2023: moving the GH code into the command;
  2024: "an EndOffset of 0 gives you the same result as the Rhino command".
- curva (github.com/curva3d/curva PR 651, library crates MIT/Apache-2.0) matched the Rhino 8 *command* on 12–21
  junctions: rings always 4; poles for all-on-a-circle arms (with Rhino tipping them 10–20°, not matched); hull
  corners; struts with 3 corners paired across hull edges (a fixed order, backtracking) for a 4th point at unit(a+b)
  pushed to 1.5 r; refuses lines with more than 4 neighbours.

**Crossings, the 17 grown networks** (`mp-cross.ts`, `mp-cross-welded.log`; Rhino's render mesh welded first): ours
282,445, MultiPipe GH component 828,603 (bean 3,259 vs 35,038; tree 2,350 vs 54,393); MultiPipe lower on 3 of 17.

## Round 3: side points (target confirmed: the Grasshopper component)

**Side-point rule:** a side between struts i and j gets the elbow point E (on their bisector, ρ / sin(θ/2) out: where
the two cylinders meet) when E is over 2.06× as far out as the side's middle, or over 1.24× as far as its farther
corner. Then any mouth still under 4 points takes the side with the farthest-out elbow. Two-pole nodes (all struts on
both poles): every seam, rings 4. Tetrahedral 4-strut nodes: 347/360 sides right.

**Ring sizes exact, 600 random nodes:** 3 struts 100/100, 4 struts 89/104, 5 struts 61/112, 6: 24/88, 7: 29/101,
8: 20/95 (`ringpred.py`, `predict3`). Not used: a gap threshold (fits worse); the bisector-between-corners test.

**How often each fork size occurs** in the 17 grown networks: 3-way 90.9 %, 4-way 8.5 %, 5-way 0.5 %, 6–7-way under
0.1 %. Weighted, the rules reproduce about 98.5 % of real forks exactly. **Not tested yet: unequal radii** (every
random node had one NodeSize; real forks have a thick vein and thinner branches).

## Round 4: the replica built (2026-12-02), branch ring6, commits 0aea211 … 51c5e48

Built as `src/lib/multipipe.ts` (+ `polysub.ts`, creases in `subd.ts` / `step.ts`), in the app as Forks: Rhino with
MultiPipe's own inputs (SizePoints Veins / One size / Gradient, NodeSize, EndOffset, StrutSize, Segment, KinkAngle,
CubeFit, Caps). Tests: `src/lib/multipipe.test.ts` on Rhino's own nets (`test-fixtures/multipipe`), 33 tests, 33
mutations all caught.

**Rules found this round** (all black box, from Rhino runs in this folder's scratchpad copy):
- Side points: on the two cylinders' seam, in the direction of the side's middle (204/204 sides).
- Pole-node seams: the flat bisector tipped back onto the veins' cone (seam·n = h), on the cylinders (100/100 3-vein).
- Ring radius for m points: 3r / (2 + cos 2π/m) (4: 1.5r, 5: 1.299r, 6: 1.2r).
- Tube turn: to a tip, the mean of the mouth's point angles less their place round the ring (3249/3249); between
  nodes, the sum of the radial vectors of the pair closest in angle (ties within 1e-4 rad: the pair closest in space).
- Mouths measured round their own vein; a fork gap past 180° bisected on its far side.
- Loops: want = reach + EndOffset·r; exists if the segment ≥ max(want, reach + want/4); toward a point, there if
  want ≤ 2/3 of the segment else its middle; between nodes on one segment both if wantA + wantB ≤ 2/3 L, else one in
  the middle, none if they'd cross (7192/7224, the rest exact ties).
- 4+ vein nodes: a mouth short of 4 takes every side whose gap round it is over 93°; unequal rings joined by nearest
  angle (15 of 16 tree bands; one band differs).
- Sizes: a segment's tube is the mean of its ends; a ring at a point that point's own size; SizePoints snap to the
  nearest point, the rest start at the nearest given size and take 20 rounds of neighbours' means (exact to 1e-6).
- StrutSize multiplies the tubes' rings; Segment fills gaps between loops with ceil(d/Segment) parts.
- Round caps: a ring 0.375r out and an apex (1.975 − 0.075m)r out; flat caps one face with its rim a crease.
- CubeFit: a cube 0.707ρ (Rhino's rounded constant) when every vein takes its own face; the frame is fitted by a
  rotation weighting the straight pair once and the others by how well they lie on their axis (tan δ = sin d cos d /
  (1 + cos² d) for a pair and a branch d off square); built if tan(residual) ≤ 0.4 × CubeFit (125/125 cases).

**Match:** sweep 1152/1440 exact (points and faces to 1e-4; failures only six-at-a-point's symmetric tie and the
tree's one band); random nodes 3-vein 100/100, 4-vein 45/104, 5+ few; tapered 3-vein 44/44; limit surfaces equal
Rhino's SurfacePoint to 1e-6 (`compare/`, side-by-side sheets). All 17 grown networks close; STEP valid in
OpenCascade. Crossings (17 networks, level 2, Joint 0.5): 1,450,342 against Grafted's 282,445, as Rhino's own.

**Open:** 4+ vein hull nodes beyond the decoded cases (lunes with unequal tilts), the tree's one band, ties.

## Round 5 (2026-12-02/03): grown networks, Gil's lattice, smooth Murray

**Grown networks, Veins mode** (`local/probe/mp-veins*.ts`, networks in the scratchpad `mp/small`, grown by `grow-small.ts`;
Rhino by `mp/small.py`). Points matched, 1.19.0 → now: bean-0 (600 attractors) 41.9 → 98.4 %; bean100 13.8 → 99.5 %;
all 12 small networks (bean, organ, coral, tree at 100/200/400) 98–100 %.
- A ring at a point of the curve that bends has its first point along the bend, k = d2 − d1 (0.0° off on every ring
  measured). Rhino carries no frame along a run.
- A node's loop next to such a point turns halfway between the mouth and that point's ring: the closest-angle pair's
  radial vectors summed (as between two mouths). 450 of 450 loops.
- A run with points along it has 4-point rings whatever its mouths (5/5, 5/4, 5/– all 4; 400+ runs).
- Still differs: 4-vein forks; the band from a 5-point mouth to a 4-point ring sometimes joins one point differently
  (`grown-five`, 2 faces). Neither "each larger point to the nearest smaller" nor "each smaller to the nearest larger"
  explains all cases (the second fixes grown-five but loses ~150 faces on bean-0).
- Tests: `grown-bends`, `grown-loop`, `grown-five` fixtures, each mutation-checked.

**Gil's lattice picture, decoded** (`compare/lattice`, scratchpad `mp/grid8`): 8 × 8 lines one square apart, each one
square past the outer lines, split at crossings; a SizePoint at every point, size = 0.0214 × distance to an attractor
point (2.2 squares left of the first line, 2.45 up from the bottom); EndOffset 1, CubeFit 0, flat caps. Fit to the
picture's widths: rms 0.66 px; the rebuild's mask differs by a 1-pixel edge. Ours = Rhino exactly at EO 0.5–2, CF 0/1.
Test: `lattice-attractor`.

**Smooth Murray: Length taper** (`veins/network veinWidths`, setting `lengthTaper`, default 0). Flow at a point = ends fed
+ lengthTaper × (vein length beyond it / segment); width = tip × flow^(1/n). Murray holds at forks (flows add, the first
segment's length included); tips keep the tip width. Research: side-session note `sca-thickness-research.md` (Grasshopper
users get smoothness from per-node sizes; Huo & Kassab 2009 length-based Murray; Blender Space Tree; Nautilus).
Trial on bean100: 0.2 gives ~3 % narrowing a point (max 7 %), 0.5 % of points at Widest.
- Grafted splits the Tree preset with Loops on (seed 2) into 2–3 pieces at taper ≥ 0.1; Forks: Rhino stays one piece.
  That's why the default is 0. `local/probe/taper-pieces.ts` reproduces it.
- `compare/taper`: Rhino and ours at 0.2 on bean100, 99.3 % of points.

**Curve preparation before MultiPipe** (Gil: "maybe the problem is how we prepare the curve"; `compare/prep`, scripts
`prep.py`, `spline.py`; Rhino on each). MultiPipe puts a ring at every point and turns it with the bend, so 1 mm grown
points make lumpy tubes. Tried on bean100 (taper 0.2): raw; Smooth centre lines; Resample 2.5 mm; both; one
interpolated curve per vein (Rhino ignores Segment on NURBS curves and spaces rings itself; sizes only at forks and tips,
so twigs flare, not Murray); centripetal Catmull–Rom through every point then every 2.5 mm; the same then "fit": rings
2.4 tube radii apart (a quarter of the ring round: square faces), closer where it turns over 15°. Best: spline-fit.
Ours vs Rhino: raw 99.3 %, resample 99.0 %, spline-fit 98.7 % of points; spline every 2.5 mm only 93.9 % (not looked into).

**Built: Forks: Rhino, Curves: Spline (default) and Ring spacing** (`src/lib/splinecurves.ts`). Centripetal Catmull–Rom
through each vein's points (runs between forks, tips and kinks past KinkAngle), the ends continued on the parabola of
their last three points; points every Ring spacing × the local radius (2.4), closer at more than 15° of turn, the last
dropped only if the piece left still turns less than 15°. Tests: 5 in splinecurves.test.ts (each rule mutation-caught),
`grown-spline` (Rhino given our splined curves: exact), routing. In the app (bean, 100 attractors): Spline 560,192
triangles against As grown 633,728; with Length taper 0.2, 475,648; no console errors. Gil's "one curve a vein, sized for
Murray" tried in Rhino (`prep-collar.py`): twigs keep their Murray width but each cut leaves a knot; Spline does better.

## Round 6 (2026-12-03): the far-end loop, decoded

After 1.20.1's spline, Rhino and ours differed on 81 of 429 fork loops next to a bending point (79 at a vein's far end,
loop B), each a pure turn round the tube of 0.4–1.4°. Probes in the ring6 worktree's `local/probe`: `bloop.ts` (which
rings differ, by kind), `bloop2.ts` (every mouth–ring pair, and which one gives Rhino's turn), `bloop3.ts` (hypotheses
scored on the five fs121 presets), `farloop-all.ts` (every grown network Rhino built, 1.20.1 against now),
`cut-farloop.ts` (test pieces; Rhino by the scratchpad's `mp/cut2/cut.py`). `mpx-1201/` is 1.20.1's multipipe.ts with a
trace line; `mpx/` the current one.

- **The rule:** the loop's turn is the radial sum of the mouth point and the ring point **nearest each other as seen
  along the tube** (their distance in the plane square to it), not the two closest in angle. A 3-vein fork's poles sit
  nearer the axis (0.93 against the seams' 1.04 there), so a pole a degree farther round can be the nearer point; Rhino
  then pairs the ring with a pole (the two poles tie by symmetry). Ties: closer in angle, then in space.
- Why loop B and seldom A: with the spline's longer pieces, a far-end loop meets the bend ring 20–44° out of phase,
  where the radius difference outweighs the angle; near-in-phase pairs (most loop A) pick the same point either way.
- Scores (fs121, five presets): loop B 251 → 326 of 330, loop A 97 → 99 of 99. Tried and worse: angles round the bend
  ring's own axis (13/330), round the mitre (29/330), poles only (183/330), largest reach (168/330).
- Points: fs121 96.5–99.9 % → 98.9–100 %; 49 networks 98.92 → 99.15 %, none lost a point; the old "spline every 2.5 mm"
  trial 93.9 → 97.3 %. Sweep 1152/1440 unchanged, random 3-vein 100/100.
- **Not between two mouths:** the same rule for the phase of a run joining two forks directly gains 24 points on one
  trial net but breaks the tree fixture's 4-vein forks (2 tests), so Rhino keeps closest-in-angle there.
- Left: 4 loops (1 bean, 3 surface) that no single pair reproduces (0.02–1.75°): maybe a 2-vein (kink) node's mouth.
- Tests: `grown-farloop`, `grown-farloop2` (Rhino's own nets, 5 and 6 segments cut from the bean); the old rule misses
  4 points on each, and the test fails with it.

## Round 7 (2026-12-03): 4-vein forks — lunes, side points, near-flat nodes

Gil: "decode the 4-vein forks too". Worktree `local/wt/fork4` (branch fork4, from 1.20.2), uncommitted until Gil says
release. Probes in its `local/probe` (gitignored): `rand4.ts`/`rand4v.ts` (what differs per random node), `lune4*.ts`,
`randv.ts`/`rands.ts` (600 random nodes, trial copy `mpx/` with flags / src), `sides.ts` (every hull side with Rhino's
split, to the scratchpad's `sides.json`), `flattol.ts`, `flat-an*.ts`, `flat-check*.ts`, `fars.ts` (49 grown networks
against 1.20.1's node code), `fix-check.ts`, `pick-fixtures.ts`. Python in the scratchpad's `py/` (`sim4.py`,
`pairs2d.py`, `orbits.py`, `elbow.py`, `perm_an.py`). Rhino scripts: `perm/perm.py` (every 4-vein node in all 24 vein
orders), `flat/flat.py`, `flat/flat2.py` (near-flat sweeps), `fix/fix.py` (fixtures).

- **Lunes** (hull corners fused into two poles shared by every vein; 37 of the 104 random 4-vein nodes, every point
  wrong before): Rhino keeps the two poles where fusing put them (the mean of each cluster's corners), not evened out
  to ±n·mean (70/74 poles). Each seam is on both veins' cylinders, aimed at the middle of its hull edge's two corners
  *before fusing* (`sidePoint(a, b, base[f1], base[f2])`): 140/148 seams; the 8 left were the two near-flat lunes.
- **Side points** of every hull node likewise from the unfused corners (we used the fused ones): random nodes 147 →
  262 exact (5 veins 1 → 47, 6: 1 → 16, 7: 0 → 10).
- **Near-flat nodes:** Rhino builds 4+ veins as flat when every tip (unit direction) lies within **0.001 of the tips'
  least-squares plane** — swept in Rhino: tipped 0.004 → flat, 0.00425 → hull, at NodeSize 0.25/0.5/1 and struts
  2/8/20 (directions, not size). Poles on that plane's normal, r(k+1)/k/√(1−h²) out (h = the centroid's height). Each
  seam on both cylinders, at the height of the vein *before* it anticlockwise round the normal (oriented as the first
  three tips go round): 104/108 near-flat seams; the 4 left are one cone at the edge (h 0.3, tipped 0.004), 0.00012
  off. On a flat node the two heights are equal, so flat and 3-vein nodes are unchanged.
- **Order:** Rhino gives the same splits whatever order the veins are listed in (60/60 unfused 4-vein nodes × 24
  orders): the split rule is a symmetric function of the geometry, no vein-by-vein pass.
- **Score:** random nodes 147 → 263/600 (3 veins 100/100, 4: 45 → 88/104, 5: 1 → 47, 6: 1 → 16, 7: 0 → 10, 8:
  0 → 2); 116 more nodes exact (80 hull, 35 lune, 1 flat). Grown networks (49): 99.15 → 99.92 % of points, 40 better,
  9 the same, none worse; many now 100 % (bean/organ/coral at 100–400, prep raw/resample/spline-fit). Sweep 1152/1440
  unchanged. 293 tests; 4 new fixtures (Rhino's own nets): `lune-node` (R018), `fused-sides` (R023), `near-flat`
  (R232), `near-flat-cone` (h 0.3, tipped 0.003); 7 mutations, each failing its test.
- **Still open — which sides split (ring sizes):** 15 of 104 4-vein nodes, more at 5+. In a tetrahedral node opposite
  edges share their gap and seam-to-middle ratio, yet Rhino often splits one of the pair: the rule needs a per-side
  measure beyond those. Searched: 24 measures one at a time (best `out` 22 errors of 367 sides), every pair with a
  linear boundary (best gap + nearer corner's distance, 8 errors, all Rhino splits we miss), "or" of two thresholds
  (best 11), elbow-beyond-the-edge measures (25+), two-step sequential rules (52/67 nodes, same as now). Next idea:
  Rhino may split, then re-fuse or drop points that end too close (Piker: "get rid of short edges"), so look at the
  final mouths' point spacing rather than the sides' own measures. Measuring the split test from the unfused corners
  (`SIDE=pos,reach`) gains 16 random nodes at 5–6 veins but loses 2 at 7 and 0.01 % on grown networks: left as it was.

## Round 8 (2026-12-03): which sides split, and how corners fuse

Gil: "decode the side point splits too", "decode everything would be useful in the future". Worktree `local/wt/fork4`
(on 1.20.3, uncommitted). Probes: `sides3.ts` (every side from 1.20.3's code with fusing history, to the scratchpad's
`sides3.json`; debug copy `mpx3/`), `fuse-an.ts` (Rhino's corners in our terms, `mpx4/`), `randv5.ts`/`far5.ts`/
`sweep5.ts` (trial copy `mpx5/`, FUSE=lex), `fix-check2.ts`, `pick2.ts`. Python in the scratchpad's `py/`: `dpmin.py`,
`simsplit.py`, `race.py`, `allpts.py`, `pf.py`, `partner.py`, `perm2an.py`, `flips.py`, `faceorder.py`, `orient.py`,
`cwrule.py`, `rest11.py`, `fillcases.py`, `fusesim*.py`, `fuserest.py`, `tri.py`. Rhino: `perm2/perm2.py` (19 fused
nodes × 24 vein orders).

- **The split rule:** a side takes its point (aimed at the unfused corners' middle) when that point lies **more than ρ
  from both its corners as they were before fusing** — Piker's "get rid of short edges". Rhino: not split up to
  0.749, split from 0.7506 (ρ = 0.75): 0 errors on 367 tetrahedral sides, 0 at 6–8 veins unfused. The old "seam far
  out" thresholds are gone.
- **Order matters for fused corners only:** unfused nodes give the same splits in all 24 vein orders; fused ones don't
  (2–7 different results each). A too-close corner that fused still lets the point stand when the point clears the
  fused corner and that corner's hull face, its veins in the given order, starts at the vein off the side and runs
  clockwise seen from outside (16 of 16 sides that one face explains; 380/456 node-orders). Likely Rhino stores faces in
  input order and fuses/decides as it walks them. In our hull() terms: `F[0] === t && F[1] > F[2]`.
- **Fill:** a mouth still short of 4, veins in order, takes its widest gap, one side at a time.
- **Fusing:** each hull edge once, **in order of its two veins (i < j, by i then j)**, its two faces' corners (as fused
  so far) fused at their **midpoint** when closer than ρ — a corner fused twice is a midpoint of a midpoint, not the mean
  of three. Corner layouts right on 450 random hull nodes: 227 (nearest first, centroid) → 352. Tried: nearest first
  with midpoints 274, face-pair order 314, round each mouth 311, (i, −j) 339 (fixes some chains but loses more).
- **Score:** random nodes 263 → 498/600 (3: 100, 4: 103/104, 5: 102/112, 6: 73/88, 7: 71/101, 8: 49/95). Grown
  networks 99.92 → 99.96 %, 9 better, none worse; 34 of 49 exact (every point). Sweep 1152/1440 unchanged. 296 tests;
  fixtures `split-short` (R140), `split-many` (R048), `split-fused-order` (R015), `split-fused-out` (R094),
  `fuse-chain` (R053), `fuse-chain7` (R055), `fuse-order` (R566); 8 mutations, each failing its test.
- **Still open:**
  - Fusing order in about 100 random 5–8-vein nodes: in 28 three-corner chains Rhino took the edge to the higher vein
    first ((0, 5) before (0, 4)), against i-then-j elsewhere. Best guess: Rhino walks its convex hull's faces in the
    order its incremental hull made them (points added in input order), so the face order — not the vein order — sets
    both the fusing and the clockwise split exception. Replicating that hull's face order is the next step.
  - 11 of the 28 order-dependent splits need more than one face's order (both ends fused, or fills: R554, R266 add a
    point Rhino places off our side-point formula).
  - Grown networks left: Surface preset 99.45–99.62 %, the old "spline every 2.5 mm" trial 99.11 %, trees and organs
    99.97–99.99 % — all with Rhino's point and face counts.
  - From earlier rounds: 4 loops next to a bend (Round 6), two near-flat cones 0.00014 off (Round 7), the sweep's
    six-at-a-point tie and the tree's one band.

## Round 9 (2026-12-03): the fusing walk

After 1.20.4 (worktree `local/wt/fork4`, uncommitted). Rhino: `perm3/perm3.py` (30 random nodes whose corners were
off, 24 vein orders each: 2–17 different corner layouts per node). Python in the scratchpad's `py/`: `permfuse.py`,
`perm3an.py`, `inchull.py`, `chains.py`, `chains2.py`, `ring_lo.py`, `cwfuse.py`, `cwfuse2.py`, `cwrest.py`,
`pairtest.py`, `nodelevel.py`, `seqfuse.py`, `walknode.py`; trial copy `mpx6/` (FUSE=cw), `randv6.ts`, `far6.ts`,
`sweep6.ts`, `pick3.ts`.

- **Fusing follows the veins' list order:** by list position 329/720 node-orders against 125 by vein index; a plain
  incremental hull's face order ~190.
- **The walk:** in 560 three-corner chains seen over all orders, the edge whose lower vein comes first in the list is
  fused first (384/384); when both edges share their lower vein, Rhino goes **clockwise round that vein (seen from
  outside), starting from its first-listed neighbour** (176/176). So: vein by vein in list order, round each clockwise
  from its first-listed neighbour, each edge to a later vein once; an edge placed round the vein by the middle of its
  two corners (slightly better than by the neighbour's direction).
- **Score:** random nodes 498 → 546/600 (5: 105/112, 6: 79/88, 7: 87/101, 8: 72/95). **Sweep 1152 → 1296/1440: the
  six-at-a-point fork, called a symmetric tie before, is this walk** (144/144). Grown networks unchanged (99.96 %, 34
  of 49 exact). Fixtures `fuse-walk` (R021: fuses across (0, 5) before (0, 4)), `fuse-walk8` (R027); 4 mutations
  (anticlockwise, start at the last-listed neighbour, plain vein-pair order, centroid) each fail the test.
- **Tried, worse:** deciding fuse and split in the same walk (a side judged against its corners as fused so far):
  361/450 against 378 in the same model — so the split exception is not that, and its "clockwise face" rule stays.
- **Still open:** about 54 random nodes. Rhino keeps some pairs closer than ρ apart (24 simple pairs, at 0.10–0.74),
  not tied to the veins' corner counts (3-corner veins do fuse) nor to any single measure tried; Rhino fuses other
  pairs in those same nodes. Next idea: a fuse that would leave a mouth with two corners from one cluster, or a
  convexity test on the merged mouth. The tree's one band in the sweep; the Surface preset's 0.5 % on grown networks.
- **With 1.21.1 (released by the other session meanwhile: node points capped within 6 ρ against spikes):** Round 9's
  patch applies cleanly onto it; 305 tests pass; random nodes 515/600 (546 without the cap — 31 random nodes have a
  Rhino point past 6 ρ, where the cap stops on purpose). `fuse-walk8` uses R035 (all points within 6 ρ), not R027.
- **Released as 1.21.2** (commit 8b9a2c2, on top of 1.21.1): random 471 → 515/600 (5–8 veins 270 → 314), sweep 1008 →
  1152 (six-at-a-point fixed). **1.21.1's 6 ρ cap broke the sweep's two-shallow network** (Rhino's seam 7.6 ρ out; 0/144
  since 1.21.1) and 24 random forks (Rhino reaches up to 7.1 ρ there). An 8 ρ cap: random 539/600, sweep 1296, but the
  Voronoi-box spike test fails (something pokes ≥ 1 mm out of the box). Left as 6 ρ pending Gil.

## Round 10 (2026-12-03): one loop in the middle of a link

After 1.21.3 (worktree `local/wt/fork4`, uncommitted). Probes: `where.ts` (each missed point by our nearest point's
role; trace copy `mpx9/`), `treecmp.ts`, `phaselog.ts`, `phase3.ts`, `cut-middle.ts`, `fix-check3.ts` (trial copy
`mpx10/`, PH=angle|flat|gap|middle). Rhino: the scratchpad's `cut3/cut.py`.

- **Left after 1.21.3 on grown networks:** Surface preset 23 points (19 node points off < 0.01, the 4 far-end loops of
  Round 6), the spline trial 24 (loop A rings between two forks), tree/organ 1–2 node points, bean-0 11 scattered.
- **The rule:** a single segment between two forks with **one loop in its middle** (both wanted loops don't fit) turns
  that loop by the mouth pair **nearest seen along the tube** (as a loop next to a ring, Round 6); otherwise the pair
  closest in angle, ties to the closest in space. All 6 spline-trial links where the two differ are such links; in the
  tree fixture (loops at both ends, fill rings) the two differ only on exact angle ties, and Rhino breaks those by
  space. Flat for every two-mouth run: tree 547/571; 3D distance: tree 375/571; middle-loop only: tree 571/571 and
  grown +48 points.
- **Score:** grown 99.965 → 99.977 %; 36 of 49 networks exact (spline trial 99.11 → 100 %); random and sweep unchanged
  (539/600, 1296/1440). Fixtures `middle-loop`, `middle-loop2` (4 segments cut from the spline trial, built by Rhino);
  the test fails with the rule undone.
- **Still open:** Surface preset's 19 node points (< 0.01 off), the 4 far-end loops, ~60 random forks (pairs closer
  than ρ that Rhino keeps apart), the sweep tree's one band, two near-flat cones.

## Round 11 (2026-12-03): when Rhino keeps close corners apart

In hippo-pipe (after v1.0.0). Rhino's data copied out of the old scratchpads into `local/data` (211 MB, gitignored). Probes
in `local/probe`: `score.ts` (random, sweep and grown sets in one run, 6 s; `MP=` runs a trial copy), `keep.ts` (which
of our fusions, left out, give Rhino's net), `nodes.ts`, `keep-perm.ts`, `walk-perm.ts`, `jitter-make.ts` /
`jitter-an.ts`, `rot-make.ts`, `score-extra.ts`, `pick-veto.ts`; trial copy `local/mpx` (hooks FLOG, SKIP, NODES,
VETO, VMIN, VFIRST, SIDELOG); Python in `local/py`. Rhino: `local/rh/jitter/jitter.py` (366 nodes: six forks, each vein
nudged at random, hull unchanged), `local/rh/rot/rot.py` (four forks turned whole, 25 ways).

- **The rule:** a fusion takes a corner from both its edge's veins, and **Rhino keeps the two corners apart, however
  close, when either vein's mouth would be left with fewer than 4 points**: its corners plus the sides round it that
  would take their point (by the split rule, judged as the corners would stand after the fusion). Piker's "turn it into
  pipes with similar numbers of sides". In order: our walk; at each edge closer than ρ, count both mouths as they would
  be; fuse only if both keep 4 or more.
- **How it was found:** leaving out one or two of our fusions gave Rhino's net exactly for 38 of the 61 forks we
  missed (41 fusions; one at 0.138 ρ, so no distance rule). Moving each to the end of the walk didn't help (36 still
  fuse), nor did the link condition, folds, concave mouths, mouth size alone, or any single measure (best AUC 0.75).
  The vein-order set showed the pairs compete: R105 fuses (1,4) or (1,2), whichever the walk reaches first, in all 24
  orders. Nudged copies of six such forks flipped Rhino's choice with the hull unchanged (R105: 40 kept, 20 fused);
  turning a fork whole never did (100/100 the same), so nothing depends on the world frame. Grouped by which edges pass
  the split test, every group was pure (R075: kept 30/30 without a point on (3,4), fused 12/12 with one), and counting
  corners plus side points split them all: every kept fusion would leave a mouth 3 points; 9 of 1,339 fused ones did
  too on the plain split test, which the fused-corner case of the split rule explains.
- **Score:** random forks 539 → 574/600 (5: 108/112, 6: 83/88, 7: 95/101, 8: 85/95), 37 fixed, none broken. Jittered
  366: 209 → 355; turned 100: 0 → 100; vein orders 720: 363 → 607. Sweep 1296/1440 unchanged. Grown 99.977 → 99.976 %
  (34 of 49 networks exact, from 36): bean200 (both copies) loses 2 points, a 5-vein node's first fusion that Rhino
  makes though a mouth keeps 3 points. Fixtures `veto-mouth` (R105), `veto-isolated` (R515), `veto-first` (R268),
  `veto-sides` (R009); six mutations (no veto, corners only, the plain split test, a threshold of 3 or of 5, one vein
  only) each fail the test.
- **Tried:** sparing a node's first fusion from the count: random 576, grown back to 36, but vein orders 588 (Rhino
  refuses a first fusion in 20 of the 24 cases where that decides the match: R268, and R075 and R505 in their orders).
  The 4 it makes (R162, R427, R547, bean200's node) don't separate from the 20 by distance, counts, which vein drops to
  3, or the edge's place in the walk.
- **Still open, random forks (26):** none is fixed by leaving out fusions. One point off in 11 (R014, R042, R043, R050,
  R051, R056, R135, R449, R470, R526, R596: likely one side point placed or chosen differently); every point right but
  faces or counts different in 7 (R077, R309, R456, R509, R538, R552, R553); most points off in 8 (R125, R162, R241,
  R266, R333, R427, R547, R554). From earlier rounds: the sweep tree's band, the Surface preset's loops and node points,
  two near-flat cones.

## Round 12 (2026-12-03): the rest of the random forks

After Round 11. Probes `odd.ts` (each fork's unmatched points, described), `facediff.ts` (the faces that differ),
`score-reach.ts` / `left.ts` (the cap lifted), `unveto.ts` (letting the veto's refusals through), `jit2-make.ts` /
`jit2-an.ts` (Rhino: `local/rh/jit2`, 244 nodes nudged round R162, R427, R547, R268); trial copy
`local/mpx/multipipe-src.ts` (src with hooks REACH, BAND, UNVETO, VLOG, SIDEV).

- **A mouth joined to a ring of its own count** at the turn that puts the points nearest in angle all together (least
  total angle); ours took the ring point nearest the mouth's first point. Seven random forks had every point right and
  five or six faces wrong, all the band between a 5- or 6-point mouth (a side point far out) and its first ring, one
  step round. Least total angle, least squared angle, least total or squared distance and least worst angle all fix
  the seven and agree on every set (random, sweep, grown, nudged, turned, vein orders), so the simplest is kept.
  Random 574 → 581; nudged 355 → 358. Fixtures `band-turn` (R456), `band-turn2` (R538); the test fails with the old
  turn or the worst one.
- **The 8 ρ cap, measured:** 10 random forks have two veins 0.7° to 12° apart, and Rhino's seam between them lies 9 to
  85 ρ out (R056 85 ρ, R470 49 ρ, R125 33 ρ). With no cap, 7 of them come out exact (581 → 588); the other 3 (veins
  under 4° apart) have the seam past the strut's tip, and Rhino builds their tube some other way. So "Rhino reaches
  7.6 ρ at most" held for the sweep and the grown networks, not for these random forks.
- **First fusions that leave a mouth 3 points:** Rhino makes R162's, R427's and R547's (each exact with that one
  refusal let through) and refuses R268's. Nudged copies flip both ways (made / refused: R162 16 / 44, R427 30 / 21,
  R547 11 / 49, R268 0 / 46), so it's geometry, not order; no single measure tried passes 91 % (the angle between the
  pair's veins, the merged corner's height on the 3-point vein), and counting side points any other way is worse
  (now-corners: 546, side points placed from fused corners: 474).
- **Left (19 random forks):** the cap's 10; the three first fusions; R241, R266, R333, R554 (most points off; R266 and
  R554 have a fill point Rhino places off our side-point formula, Round 8); R526 (a near-flat cone, points 0.0001 to
  0.0004 off).
- **The sweep tree's band (all 144 of its runs):** every point right; one triangle and one quad differ, in the band from
  a 4-point mouth (corners 90° apart) to a 6-point ring (60° apart). Ours joins each ring point to the mouth point
  nearest in angle (triangles on mouth points Q1 and Q3, opposite); Rhino's triangles sit on Q2 and Q3, next to each
  other, with ring point P0 (127°) joined to Q2 (181°), not the nearer Q1 (91°), and so the pentagon's longer diagonal.
  Measuring angles round the mouth's or the ring's own centre, or nearest in space, changes nothing anywhere; spreading
  the triangles evenly (Bresenham) from the best-aligned pair gets one right and the other wrong. Best guess: the ring
  keeps the layout of the mouth at the tube's far end (4 corners and 2 side points), and Rhino puts the triangles where
  that mouth's side points fall. Not tried yet.

## Round 13 (2026-12-04): bands, checked face by face

The grown networks had only been scored on points. Scored on faces too (`local/probe/score.ts` now prints both), 34 of
them had every point but only 4 every face: 99.712 % of 403,563 faces. Probes `face-prof.ts` (which faces differ, by
what their points are), `eq-turn.ts` / `eq-metric.ts` / `eq-anchor.ts` (equal bands), `uneq-all.ts` / `uneq-fit.ts` /
`seam.ts` (unequal bands), `eq-start.ts` / `ring-start.ts` / `mouth-start.ts` / `tree-start.ts` (Rhino's own numbering,
read from its face order), `cut-pieces.ts` + `local/rh/turn` (pieces cut from grown networks, rerun in Rhino) and
`check-pieces.ts`; hooks in `local/mpx/multipipe-src.ts`: EQLOG, BANDLOG with CUR, TAG, ORIGIN, PHASELOG, UNEQ2.

- **Equal bands turn by least total distance.** Of Rhino's 90,893 bands of equal counts in the grown networks, least
  total angle (Round 12) got all but 168: mouth to mouth 50, mouth to ring 39, ring to mouth 44, ring to ring 35. In each
  the ring sits about 45° off a node's mouth (a tube between two nodes whose phase pair sets the ring between them), so
  two turns tie in angle. Least total distance between joined points gets all 90,893; least squared distance, squared
  angle, worst angle, the distance seen along the tube and cos all miss some. Anchoring the turn on the phase pair, or
  ring k to ring k, is far worse (a ring at a bend restarts along the bend). Fixtures `turn-distance` (bean200),
  `turn-distance2` (organ200): tubes cut with their two nodes' first segments, rerun in Rhino, exact; the test fails
  with the angle cost.
- **Unequal bands: matched, then the leftovers.** 1,145 bands of 5 or 6 mouth points to 4 ring points (the grown networks,
  and the tree across the sweep). Rhino lists each band's triangles first, then its quads (all 761 read in the grown
  networks), and the ring's points are matched to as many mouth points, in order, at the least total angle: those pairs
  are in Rhino's join in 1,143 of 1,145 (least total distance: 778; greedy closest pairs: 747 of the 751 5/4 bands). A mouth point left
  over joins one of its two neighbours' ring points, the nearer in angle in 687 of 747 (nearer in space, the shorter
  diagonal, smaller triangle, flatter quad: all worse).
- **The last band's seam.** In a tube's last band (ring into the end node's mouth) a leftover between our ring points 2
  and 3 always joins 3 (51 of 51, nearer or not). Rhino measures angles there from its ring's first point without
  wrapping, that point counting as a full turn: a point just past it is nearly a turn away from it. Rhino's ring starts
  (read from where its walk of a ring-to-ring band begins: every equal band is listed as a walk, clockwise, ours
  anticlockwise) at our point m/2 in 96 % of tubes between two nodes with no tie in the phase pair. With the seam there:
  5/4 last bands 160 → 181 of 184; with Rhino's measured start, 138 of 141 and 61 of 61 6/4 (the tree's band among
  them). Fixtures `last-seam` (bean200), `last-seam2` (organ200); the test fails with the seam taken out, the matching by
  distance, or the leftover to the farther neighbour.
- Both rules: grown faces 99.712 → 99.894 %, networks exact 4 → 24; random 581, sweep 1,296, nudged 358, turned 100,
  vein orders 607 unchanged. The 66 faces still wrong on the 34 point-exact networks are all mouth-to-fewer-ring bands.
- **Still open: the first band's leftover, and Rhino's numbering.** In a first band (a node's mouth into its first ring)
  the nearer neighbour is right in 529 of 567 5/4 bands; a seam at the ring's start, or at any mouth point matched to a
  ring point, is worse. Rhino's reference there is probably its mouth's first point, and its mouth numbering comes from
  its hull: for a pole node it always starts at a pole (random forks, 3,214 mouths read); for a hull node it isn't the
  first face in any one face order (R004: vein 0 starts at face 0.1.2's corner, vein 2 at 0.2.3's, which would need
  each before the other). Where the phase pair ties (symmetric nodes, as in the tree) Rhino's ring start is a quarter
  or half turn from ours and only half of those are another tied pair's; the tree's band needs that start (our point 1).

## Round 14 (2026-12-04): Rhino's own mouth numbering

Rhino lists every equal band as a walk round the tube, so the first face of a vein's mouth-to-ring band shows where
Rhino's mouth starts (and that it goes clockwise round the vein's way out, ours anticlockwise). Read for all 3,214 mouths
of the 600 random forks (`local/probe/mouth-start.ts`, `local/py/mouthedge.py`, `mouthrule.py`, `polestart.py`):

- **Hull and lune mouths start at the edge to the vein's lowest-numbered neighbour w** (2,702 of 2,702 hull mouths,
  207 of 207 lunes). With lo, hi that edge's ends, and C1 the corner of the hull face holding the directed edge lo→hi
  (faces anticlockwise round their outward normal), C2 the other face's: the vein lo starts at C1 (even where the edge
  takes a side point, which comes next); the vein hi starts at the edge's side point if it takes one, else at C1 if
  the side point (placed from the corners before fusing) lies within ρ of C1's corner before fusing, else at C2. A
  fused corner holding both faces is the start itself. As if the side point that fails to stand falls into C1 when it
  can, else C2. In the trial copy as `rhinoStarts` (`local/mpx/multipipe-src.ts`).
- **Pole nodes (3 veins) start at a pole**, the same pole for all three veins (100 of 100 nodes), but which pole follows
  nothing tried: our normal's sign, (D1−D0)×(D2−D0), D0×D1 and the other pairs, the side the tips lean to, world axes,
  a plane fitted to the tips (Jacobi), each 43–57 %. Flat nodes untested (5 mouths).
- Planes round the vein (openNURBS' `PerpendicularTo`, ours, world axes projected), with the start the least or most
  angle: about one in four, chance.
- **What it doesn't settle.** A first band's leftover (the 38 5/4 and 15 6/4 first bands still wrong) isn't measured
  from the mouth's start: seams there, either way round, score below the plain nearer neighbour (189 against 202, 293
  against 316). Rhino's ring start isn't the ring point joined to the mouth's start (85 + 18 of 361, chance), and walks
  from the ring's start are far worse (148–185 of 335). Where the phase pair ties, Rhino's ring start comes from no
  tied pair in 501 of 2-way ties, and an exact least angle (no 1e-4 tolerance) is worse; nearly all tied tubes have a
  pole node at one end (1,507 of 1,990 at both), so the tree's band waits on the pole choice too.
- **R266 is a fusion at 3 points, then a fill.** Rhino fuses corners 1.3.2 and 2.3.4 (0.23 ρ apart; vein 3 would keep
  3 points, so the veto refuses it, though 1 corner had already fused) and then fills vein 3 with its side to vein 5,
  where our widest gap would take the side to vein 4. Letting the refusal through fixes the corners but not the fill;
  none of R241, R266, R333, R554 comes out exact by letting refusals through. On the 244 nudged first-fusion forks
  (`jit2`), no single feature of the fill that would follow (the widest gap left, the fill side's distance to its
  corners, its edge's length, the fusion's distance, the number of candidates) splits made from refused better than
  65 of 79 (57 by always guessing made). Fill data now logged with each refusal (VLOG `fill`).

## Round 15 (2026-12-04): which pole a 3-vein node starts at, and the ring start in ties

Gil: "Yes, run it" (3-vein nodes in all six vein orders). Rhino runs in `local/rh/pole3` (the 100 random 3-vein forks,
each in 6 vein orders, curves reversed one at a time and all together, mirrored, turned 3 ways, moved: 2,800 runs),
`pole3b` (20 nodes moved by 1e-12 to 100: 640), `pole3c` (5 nodes moved along 6 rays, 0.1 to 1000 in 120 steps:
3,605). Read with `local/probe/pole3.ts` (Rhino's own first face of each mouth band, not ours; `SET=pole3b`...).
Ring starts in ties: `local/probe/tie-pick.ts` (8,587 tubes from a 3-vein node, tree and grown networks),
`tube-poles.ts`.

- **One list per vein, from the node's pole P.** Every vein's mouth list starts at the same pole P (2,800 of 2,800
  runs); a curve that ends at the node walks the same list backwards (starts one point after P and ends at P: 1,200 of
  1,200 reversed veins). Reversing one curve changes nothing at the other veins.
- **Which pole is P: decided inside Rhino, at a near-tie that reads absolute position.** Mirroring keeps P (600 of
  600, so not a handedness rule). Vein order changes it (swapping veins 1 and 2 keeps 78 %, any order that moves vein
  0 keeps 40 %), so do turns (45–56 % kept) and moves: 15 % of nodes flip when moved by 1e-12 (always the same few,
  the rest never), and for the others P holds up to about 1.5 units from the world origin, flickers between steps 8 %
  apart from about 2 to 30, and is mostly the other pole beyond. The two poles are exactly as far from the node in
  Rhino's own numbers, P is the lower-numbered vertex half the time, and it isn't the pole nearer the world origin
  (153 of 300). Not reproducible from outside short of Rhino's exact arithmetic.
- **What sets the faces is the ring start, and that comes from the phase pair.** Rhino's ring starts half a turn from
  the bisector of the pair closest in angle (6,529 of 6,816 tubes between two 3-vein nodes with no tie; 318 of 329 into
  hull and lune nodes). Two-way ties: the pair closer in space, as ours (352 of 381). Four-way ties are exact (flat
  nodes, both mouths square round the tube, at any angle 0–45°): Rhino's pick falls on all four pairs (538, 175, 156,
  184 by distance rank), with no order in Rhino's own numbering, distance or exact angle; but between two 3-vein nodes
  every band is 4 to 4 and turns by least distance, so the ring start there changes no face.
- **The tree's band** is the last band (ring of 4 into a 6-point hull mouth) of tube 2.039,−4.822,23.583 →
  7.431,−8.096,29.306, a two-way tie whose two pairs face opposite ways. In all four such tubes of the tree (pole node to
  a 4-vein hull node, two-way tie) Rhino's ring sits a quarter turn from both pairs. The raw mean of the two tied
  phases gives 18 of the 25 two-way misses but breaks 343 of the 352 hits; nothing found tells them apart.
- Ruled out for the ring start's misses (4 % with no tie): near-ties at a looser tolerance (Rhino's pick is up to 43°
  worse in angle), the ring point joined to P (a mouth point's rung goes to either ring point beside it).
- Engine unchanged.

## Round 16 (2026-12-04): the first band's leftover

Gil: "Yes, decode them". Probe `local/probe/firstband.ts` (every unequal band of the grown networks and the tree sweep:
Rhino's join, ours as hippo-pipe 1.2.0, the curve's direction at that node, Rhino's ring start from the next equal
band's walk; `RAND=1` for the random forks, which have none: their rings take the mouth's count), and
`local/py/leftover-measure.py`, `leftover-seam.py`, `join-cost.py`, `leftover-edge.py`.

- **Where we stand:** first bands 5→4: 316 of 335 right; 6→4: 188 of 188; last bands 4←5: 181 of 184; 4←6: 55 of 73.
  The last-band misses (21) all have Rhino's ring started where a phase tie put it (Round 15), the tree's band among
  them; they follow once the ring start does.
- **Our run direction is Rhino's curve direction** in every unequal band (first bands always at a curve's start, last
  at its end), so a first band is never Rhino's last band in disguise.
- **The 19 first-band misses** (about 11 distinct, the small and veins sets share networks): every 5-point mouth there is
  3 hull corners and 2 side points, the matching is Rhino's (335 of 335), and the leftover joins the farther neighbour's
  ring point by 0.2–10.7°. Rhino's ring start is our point 2 in all of them (no tie). No miss has the leftover at Rhino's
  mouth start (0 of 61 there).
- **Tried, none beats the nearer neighbour (316):** angles round t from the node (ours), from the ring's or mouth's
  centroid, round the node-to-ring-centre axis, round the ring's or mouth's fitted normal (264–316); 3D distance, 3D
  angle, distance in the ring's plane (309–313); whole-band costs over every in-order join (rung angle sum, square,
  max, length, length², face area, perimeter, quad diagonal: 0–316); seams at Rhino's mouth start or ring start; least
  twist (201); triangle on the shorter edge (194–203).
- **A lead, not a rule:** matching mouth *edges* instead (each mouth edge to a ring point, as a triangle, or a ring
  edge, as a quad, cost the angle from the edge's middle) fixes 17 of the 19 but breaks 23 hits (310); a 50/50 blend
  with the rung angle gets 328 of 335. The edge view wins more often where the corner-to-corner edge (the one without a
  side point) comes before the leftover in our order (12 against 8) than after it (2 against 9), a sign of a walk in one
  direction. Not adopted: a fitted blend with nothing behind it, and no other set to check it on.
- Engine unchanged.

## Round 17 (2026-12-04): the first-band leftovers rerun in Rhino

Gil: "Yes, run it". Pieces cut round 12 distinct missed first bands and 14 near-tie hits (`local/probe/cut-left.ts`:
the tube's run plus the first segment of every other vein at its two nodes), each in 7 copies: plain, mirrored, every
curve reversed, both, two turns about the node, and the curves listed in reverse order. Rhino: `local/rh/left`
(182 runs). Read with `local/probe/left-read.ts` (Rhino's triangle taken back to the plain copy's frame, Rhino's build
direction from the next ring-to-ring band's walk, its ring start, our predicted mouth start).

- **Every piece reproduces its network's band** (plain copy: the same Rhino join, ours as wrong as in the network).
- **Mostly geometric:** 6 of the 12 misses keep Rhino's triangle in all 7 copies. Mirrored copies change it in 1 miss,
  mirrored and reversed in 2, reversed alone in 1 hit; turns never.
- **Rhino builds each tube from its curve's start** (reversing the curves turns its walk round: "from" the node becomes
  "to"), but the leftover doesn't follow the build direction: reversed copies keep the triangle in 12 of 12 misses.
- **Listing order changes it in 3 misses** (and, there, Rhino then agrees with the nearer neighbour). Reordering moves
  Rhino's mouth start (vein numbering, Round 14) but not its ring start. Our predicted mouth start holds in the grown
  networks too: 371 of 371 hull mouths and 515 of 515 lunes on curves that start at the node
  (`local/probe/mstart-check.ts`).
- **Ruled out with that start:** a walk round the mouth from it (each point staying or stepping by angle: 164–252 of
  335); a leftover at the start (or next to it) joining a fixed side (278–300); angles round the normal of three mouth
  points counted from the start (219–294); joins within a tolerance of the least total angle settled by place from the
  start, either way round (291–316, never better). In the three that flip, the leftover joins the point before it in
  Rhino's clockwise walk, or the one after when it is the start itself; as a rule for all it gets 164 of 335.
- Engine unchanged. `local/py/greedy-walk.py`, `leftover-walk.py`, `leftover-axis.py`, `tie-order.py`.

## Round 18 (2026-12-04): where Rhino starts a ring, and the pair seen along the tube

Gil: "Keep decoding". Rhino: `local/rh/twist` (two nodes 8 apart on a straight tube along x, the far node's other veins
turned 0–357°: 3-vein to 3-vein, a flat 3-vein node to a 4-vein node's regular 6-point mouth, a bent 3-vein node to it
and to an uneven one; each curve drawn from either end: 960 runs; `make.py`), `twist2` (the same turned off the world
axes, and tilted 0.001 rad: 1,200), `twist56` (two 4-vein nodes, a ring of 5 into a 6-point mouth: 240;
`local/probe/twist56-make.ts`), `vor` (Remesh Studio's Voronoi box lattice, test-fixtures/multipipe-voronoi-box.json,
Veins sizes, no caps: its first Rhino run). Probes `local/probe/ring-ref.ts` (tubes between two nodes: both mouths'
angles and Rhino's ring start against our phase), `ring-all.ts` (every ring: Rhino's start, from the walk of the band
leaving it, against the ring's kind, and the ring point its mouth's start joins), `pair-cmp.ts`, `pair-dbg.ts`,
`twist-rings.ts`, `tree-facediff.ts`; scorers `score-twist.ts`, `score-tree.ts`, `score-segs.ts`.

- **Rhino's ring start follows the ring's kind, not the phase pair.** Of 61,481 rings in the grown networks and the tree:
  a ring at a bend starts opposite the bend (our point m/2: 55,003 of 55,017); a ring carried on with no bend keeps the
  start of the ring before (180 of 180); a tube's first ring toward a tip starts at the ring point its mouth's start
  joins (1,179 of 1,179; a pole node's mouth starts at P, Round 15); a node's loop next to a bend follows nothing tried
  (spread evenly against our point 0, the mouth's start and the bent ring beside it: 657, 705, 610, 741). So Round 15's
  "half a turn from the phase pair's bisector in 96 %" was the bend rule (those tubes' first rings sit at bends), and
  its 4 % the loops.
- **Between two nodes with no bend, one point back from the phase pair's** (our point m − 1): 498 of 498 untied tubes in
  `twist` (rings of 4), turned off the axes the same, and rings of 5 too (below). Where two pairs tie exactly (a flat
  3-vein node's square mouth into a symmetric fork's 6-point mouth, as in every such tube of the tree), Rhino's pick
  between them flips back and forth along the turn sweep and changes when the whole piece is turned, the same for both
  curve directions, and is the pair through the node's start pole about half the time: settled by rounding inside
  Rhino. The tree's band is in such a tube (Rhino's start our point 1, the other pair's), so it stays.
- **The phase pair is the pair nearest each other seen along the tube**, not closest in angle: a pole sits nearer its
  vein than a seam (0.667 against 0.75 here), so two poles a degree farther round can be the nearer pair. Two 3-vein
  nodes turned against each other: closest in angle 148 of 240 (misses at 9–45°, 135–162°, 198–225°, 315–351°),
  nearest seen along the tube 240 of 240. Ties within 1e-6 (the tree's inputs have 5 decimals and its symmetric pairs
  come out 1.7e-7 apart; at 1e-9 the tree loses 1,476 of its 65,256 points), then the closest in angle within 1e-4 rad,
  then in space. The single segment with one loop in its middle keeps its own rule (within 1e-9, then the closest in
  angle): folding it in costs the tree 72 faces.
- **A straight tube's last band** (ring into a node's mouth of more points) measured from point m − 1 where the pair is
  the only one: uneven 6-point mouths 57 → 120 of 120, rings of 5 into 6 149 → 239 of 240. Taking m − 1 at exact ties
  too gets 52 more of the synthetic ties (it is Rhino's start whenever Rhino picks our pair) but 2 more wrong faces in
  the tree's band, so at ties the seam stays at m/2.
- Both in hippo-pipe (`src/multipipe.ts`), fixtures `pair-along` (twist sq 9°), `pair-along2` (sq 150°, drawn from the
  far node), `seam-straight` (hexa 12°), `seam-straight5` (h56-1 6°); each test fails without its fix.
- Scores: random 581, sweep 1,296, grown faces 403,137 of 403,563 (99.894 %), the tree's sweep runs 65,256 points and
  67,896 faces, nudged 358, turned 100, vein orders 607: all unchanged. `twist` 680 → 871 of 960, `twist2` 827 → 1,110
  of 1,200, `twist56` 149 → 239 of 240; the Voronoi lattice 5,644 → 5,654 of 5,667 points, 6,092 → 6,113 of 6,222 faces.
- Still open: the Voronoi lattice's other 13 points and 109 faces (straight struts between 4-vein forks, the case Remesh
  Studio builds), loops next to a bend, and the tree's band (rounding).

## Round 19 (2026-12-05): the Voronoi lattice's last misses

Gil: "Yes, decode them" (the 13 points and 109 faces of Remesh Studio's Voronoi box lattice, `local/rh/vor`, that
hippo-pipe 1.3.0 still gets wrong). The probe copy (`local/mpx/multipipe-src.ts`) now has 1.3.0's rules behind switches
(`PHASE: 'flat2'`, `FTOL: 1e-6`, `SEAM: 'unique'`) and matches the engine face for face on the lattice and the grown
networks with `BAND: 'dist'` (earlier probes ran `BAND: 'abs'`, which only matters for faces). Probes
`local/probe/vor-miss.ts` (each missed point and face, put in its band), `vor-bands.ts` (every unequal band of a set:
Rhino's join against ours; `SET=`, `REACH=`), `vor-sides.ts`, `vor-side-err.ts`, `err-mag.ts`, `f32.ts`, `f32-kind.ts`,
`twistmm-make.ts`, `twistmm-look.ts`; `local/py/mm-*.py`. Rhino: `local/rh/vor1` (the lattice with one size everywhere:
the same errors), `twistmm` (two 4-vein nodes on a strut 1.2–2.7 long with no ring, the far node's other veins turned
0–357° in 3° steps, mouths of 4 and 5 points both ways round: 4 pairs, 480 runs).

- **The 8 ρ cap**: 4 of the points and 18 of the faces are our deliberate cap (Rhino's seams and side points 27 to 41 mm
  out); lifted, the lattice's 0.1 mm seams match too, leaving 9 points and 91 faces.
- **Rhino builds its nodes in single precision.** Every node point Rhino makes (hull corners, poles, seams, side points)
  is a single-precision value in all three coordinates (the lattice's 3,109 of 3,109, bean200's 987 of 987), its ring
  points mostly not. Our points' distance to Rhino's grows with distance from the world origin in every set (about
  1e-7 mm near it, 2e-6 mm past 32 mm: one float step), and rounding our node points to single precision (at the end,
  as node position plus offset, or from rounded veins) makes only 12 % of them Rhino's exactly: Rhino works in single
  precision from the start. A side point far out (4 to 32 ρ, two veins nearly side by side) magnifies that to 0.0001 to
  0.005 mm: the 9 points left. Not reproducible bit for bit; the 1e-4 tolerance stays.
- **A mouth joined straight to a mouth** (a strut too short for a ring, common in a lattice): 265 of 285 (cap lifted),
  the twist runs 414 of 478. In 17 of the lattice's 20 misses a single leftover joins the other neighbour; the matching
  (least total angle) is Rhino's. They are not near-ties (margins up to 47°). In the turn sweeps Rhino's choice switches
  some 15–20° before ours, in stretches. Ruled out: angles round the strut, each node's own axis or the mouths'
  centroids (186–262); distance in 3D or seen along the tube (94–262); whole-band costs over every in-order join
  (2–263); seams at either mouth's Rhino start, either way round, and the last band's seam at the smaller mouth's start
  (207–256); a ring imagined at the phase (165); one mouth turned by the phase pair's twist (220–367); seams at the pair's
  own points (no change); a greedy walk from the phase pair (256–417). Misses are no more frequent where the pair's
  twist is small (17 % against 12 %).
- Engine unchanged (hippo-pipe 1.3.0). Still open: the mouth-to-mouth leftovers, loops next to a bend, the tree's band.

## Round 20 (2026-12-05): the order Rhino lists a band's faces in

Gil: "Keep decoding" (the mouth-to-mouth leftovers of Round 19). `local/probe/vor-bands.ts` now also logs each band's
Rhino face indices (`fi`), the phase pair's twist and its points; `local/py/quad-order.py`, `quad-grow.py`,
`face-cost.py`, `leftover-feat.py`, `fold.py`, `greedy-edges.py`, `mm-walk.py`.

- **Rhino lists an unequal band's triangles first, then its quads in about the order of how well each quad's two
  edges line up**: sorted by the angle round the strut between its P edge's midpoint and its Q edge's midpoint (3D
  midpoints), Rhino's quad order comes out exactly in 346 of the 478 short-strut sweep bands and 204 of the lattice's
  285 (chance: 1 in 24); by the mean of its two rungs' angles 336 and 194, the sum of their sizes 272 and 152. Where it
  doesn't, the costs out of order are 2.5° apart (median, at most 14°). Growing the order outward from the best quad,
  and 3D shapes (planarity, edges parallel, diagonals), do worse (41–319). So Rhino seems to take quads best first by
  an angle cost close to this one; the triangles are placed before.
- **That doesn't give the leftover's side.** Taking quads greedily by those costs, each kept if some in-order join still
  holds all kept so far: 266 of 285 and 404 of 478 (ours 265 and 414). The join with the least total face cost (each
  face's mid-angle against its other side's), least summed or squared, or worst: 262–266, 397–412. Choosing between the
  leftover's two sides by the triangle's mid-angle error, its worst corner, its P edge's span, its area or perimeter,
  the leftover's rung length: never better than nearer in angle (414, 261). A walk from the phase pair: 405–417 and
  256–258. No folded faces either way (every face of both joins faces out in the sweep's misses).
- Engine unchanged. Still open: the mouth-to-mouth leftovers (Rhino's side loses by every local measure tried, by up to
  47°), loops next to a bend, the tree's band.

## Round 21 (2026-12-05): a strut with no ring is a last band from the start mouth

Gil: "continue". Rhino: `local/rh/twistmm2` (the short-strut sweep `twistmm` in three more copies: the curves listed in
reverse order, the strut drawn from the far node, both: 1,440 runs). `local/py/mm-startseam.py`.

- **Listing order changes nothing; the strut's direction does.** Drawn from the other node, 45 of the sweep's 64 misses
  come out as ours and 34 of its 414 hits change; listed in reverse, none. The misses are where the strut starts at
  the smaller mouth (mm45-0: drawn from its 4-point end, long stretches of misses; from its 5-point end, a few).
- **So Rhino joins it as a tube's last band**, the start mouth playing the ring: angles measured from Rhino's own first
  point of the start mouth (Round 14's `rhinoStarts`, now in the engine for hull and lune nodes), which counts as a full
  turn. Where the strut starts at the smaller hull or lune mouth: 115 against our 96 and 115 against 95 (the sweep, both
  pairs drawn from the 4-point end), 228 against 199 (the reversed copies), the lattice 116 against 114. Where it starts
  at the larger mouth the leftover stays nearer in angle (seams at either mouth's start: worse, 204–215 against 223 and
  227), as in a first band. From a pole node's mouth Rhino's first point is set inside Rhino (Round 15): no seam there.
- In hippo-pipe: nodes keep Rhino's first point of each vein's mouth (`starts`); the band takes the point to measure
  from (`seamAt`): the ring's start for a last band from a ring, the start mouth's first point for a strut with no ring
  from the smaller mouth. Fixtures `strut-seam` (twistmm mm45-1 42°), `strut-seam2` (twistmm2 mm54-0 12°, drawn from the
  far node); the test fails without the rule.
- Scores: random 581, sweep 1,296, the tree, the twist sets unchanged; grown faces 403,137 → 403,139; short struts
  (twistmm and twistmm2, 8 ρ cap on) 819 → 854 of 1,920 exact; the lattice 6,113 → 6,117 of 6,222 faces.
- Still open: struts drawn from the larger mouth (about 6 % miss, as first bands do), loops next to a bend, the tree's
  band.
