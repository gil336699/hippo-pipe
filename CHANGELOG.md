# Changelog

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
