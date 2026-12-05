# Changelog

## 1.4.0 2026-12-05

- **A strut too short for a ring is joined as Rhino joins it.** Where two nodes are so close that the strut between them
  gets no ring, its two mouths are joined directly. Drawn from the node with the smaller mouth, Rhino joins them as a
  tube's last band: angles measured from its own first point of the start mouth, which counts as a full turn, so a
  mouth point just past it joins the next. Before, the point left over always joined the nearer of its neighbours.
  Struts too short for a ring, the far node turned in 3° steps and drawn either way: 819 → 854 of 1,920 exactly (most
  of the rest are our 8 ρ reach cap); a Voronoi lattice from Remesh Studio: 6,113 → 6,117 of Rhino's 6,222 faces; grown
  networks 2 more faces; random forks, the sweep and the tree unchanged.

## 1.3.0 2026-12-05

- **Rings between two nodes turn as Rhino turns them.** A tube's rings take their turn from a pair of mouth points,
  one at each end; that was the pair closest in angle round the tube. Rhino takes the pair nearest each other seen
  along the tube: a node's pole sits nearer its vein than a seam, so two poles a degree farther round can be the nearer
  pair. Two 3-vein nodes turned against each other in 3° steps: 148 → 240 of 240 exactly as Rhino's; a Voronoi lattice
  from Remesh Studio: 5,644 → 5,654 of Rhino's 5,667 points. Grown networks, random forks and the sweep are unchanged.

- **A straight tube's last band is joined as Rhino joins it.** In a tube's last band (a ring into a node's mouth of
  more points) Rhino measures angles from its ring's first point. After a bend that is our point m/2, as before; on a
  straight tube between two nodes Rhino starts one point back from the phase pair's, and now so do we. Straight tubes
  into an uneven 6-point mouth: 57 → 120 of 120; rings of 5 into 6: 149 → 239 of 240; the Voronoi lattice's faces
  6,092 → 6,113 of 6,222. Where two pairs tie exactly (a symmetric node), Rhino's pick between them is settled by
  rounding, and the seam stays where it was.

## 1.2.0 2026-12-04

- **Rings of the same count are joined at the turn Rhino takes.** A band joins two rings (or a mouth and a ring) point
  to point; its turn was the one with the least total angle round the tube, which Rhino's agrees with almost everywhere
  but not where a ring sits about 45° off a node's mouth, as some do on tubes between two nodes. Now the turn with the
  least total distance between the points it joins: in the 49 grown networks every one of Rhino's 90,893 such bands,
  where 168 were one step round before. Grown networks exact to the face: 4 → 22.

- **A mouth meets a ring of fewer points as Rhino joins them.** The ring's points are matched to as many of the mouth's,
  in order round the tube, at the least total angle; a mouth point left over joins the nearer of its two neighbours'
  matches. In a tube's last band (into a node) Rhino measures those angles from the ring's point m/2 without wrapping
  round, so a point just past it always joins the next ring point. Before, each mouth point joined its nearest ring
  point, and where that skipped one the triangles were spread evenly. Grown networks' faces 99.878 → 99.894 %, exact
  networks 22 → 24; random forks, the sweep and the nudged, turned and reordered forks are unchanged.

## 1.1.0 2026-12-03

- **Close corners stay apart where a pipe would be left too few sides.** A node's hull corners closer than ρ are fused,
  each fusion taking a corner from the mouths of both veins along its edge. Rhino keeps the two apart, however close,
  when either mouth would be left with fewer than 4 points (its corners and the side points its sides take): "pipes
  with similar numbers of sides". Before, every pair closer than ρ fused, and forks of 4 to 8 veins came out exactly as
  Rhino's 439 times in 500; now 474. Forks nudged or turned near the hardest of them: 455 of 466 (was 209), and in 24
  vein orders 607 of 720 (was 363). One grown network (bean200) loses 2 of its points, where Rhino makes a first fusion
  that leaves a mouth 3 points.

- **A tube's first ring is joined to its mouth at the right turn.** A mouth and the ring after it with the same number
  of points are joined point to point; the turn was set by the ring point nearest the mouth's first point, which misjoins
  a mouth whose points are unevenly spread (a side point far out), one step round from Rhino's. Now the turn that puts
  all the points nearest in angle together: random forks 574 → 581 of 600, none worse.

## 1.0.0 2026-12-03

- The first release: Rhino's MultiPipe (the Grasshopper component) as a TypeScript engine, taken out of Vessel Studio 3D
  so other apps can use it. MultiPipe's nodes, tubes, sizes and curves, the SubD core and a STEP writer; 61 tests on
  Rhino's own nets.
