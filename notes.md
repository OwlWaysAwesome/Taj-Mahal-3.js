# Taj Mahal (Agra) — Pass 1 Visual Audit & Look-Dev Notes

## Architecture & Stageblock Integration Summary

- **Engine & Stack:** Vite 6 + TypeScript + `three@0.187.0` (WebGL2 + custom GLSL shaders + `SRGBColorSpace` + `AgXToneMapping`).
- **Stageblock Usage (`v0.4.0`):**
  - Scaffolded with `npx stageblock init --dir . --install-skill` and `npx stageblock add --all --dir .` (`stageblock.json`, `vite.config.ts` with `resolve.dedupe: ['three']`, `@stageblock/layout`, and copy-in Stage Kit blocks in `src/stageblock/`).
  - Updated copy-in `src/stageblock/stage.ts` (`GTAOPass` visibility hook) and `src/stageblock/water.ts` (`Reflector.getReflectionCamera`) for full `three@0.187.0` compatibility.
  - Built directly on `createStage` (AgX HDR `EffectComposer` with half-res `GTAOPass`, NaN-safe HDR sanitize pass, selective `UnrealBloomPass` above 1.22, `OutputPass`, and multi-pass telemetry), `applySurfaceWeathering` (`macroVariation`, `slopeBlend`, `heightBand` wet marble margins, and `specularAA`), `@stageblock/layout` (`fitShadowFrustum`, `setStageblockMeta`), and `attachDirectorLens` (`?lens=sheet|clay|ortho|bounds|hud` + `window.__stageblock.audit()`).
  - Strictly **zero external assets** (`0.00 / 4.0 MB` payload budget in `stageblock doctor`).

---

## Pass 1 Final Metrics (`?q=3`, `t = 0.72` Warm Golden Dusk, Apple M4 Metal, `1280x720`)

| View | Main Scene Calls | Total Multi-Pass Calls (22 passes) | Triangles | Avg FPS | Frame Time | Planar Reflection |
|---|---|---|---|---|---|---|
| `?cam=wide` (Great Gate Reveal) | 15 | 81 | 1.69M | 60.0 | 16.7 ms | Active (`0.5x` HalfFloat) |
| `?cam=hero` (Hawz Tank 3/4) | 15 | 79 | 1.63M | 60.0 | 16.7 ms | Active (`0.5x` HalfFloat) |
| `?cam=closeup` (Pishtaq & Drum) | 15 | 70 | 1.55M | 60.0 | 16.7 ms | Active when in frustum |
| `?cam=seam` (Waterline & Stairs) | 15 | 72 | 1.59M | 60.0 | 16.7 ms | Active (`0.5x` HalfFloat) |

- **Console / Page Errors:** `0`
- **Stageblock `window.__stageblock.audit()` (`?cam=hero&q=3&t=0.72`):**
  - `pass: true`
  - `exposure`: `p5 = 0.158`, `p50 = 0.517`, `p95 = 0.678`, `clippedWhitePct = 0%`, `crushedBlackPct = 0.01%`
  - `floating`: `[]` (`0` floating entities)
  - `overlaps`: `[]` (`0` unintended overlaps)
  - `perf`: `79` total multi-pass draw calls (`< 100` budget), `60.0 fps` (`1.7 ms` CPU), `budgetWarnings: []`, `warnings: []`

---

## 8-Point Universal Visual Audit (`references/visual-critic-checklist.md`)

1. **Shadow and ambient coherence — PASS**
   - Physical single-scattering Rayleigh + Mie + Ozone Sky LUT (`src/atmosphere/SkyAtmosphere.ts`) drives the primary directional shadow caster, sky-sampled `HemisphereLight`, live `PMREMGenerator` environment probe, Yamuna aerial mist, and water tints from one normalized `t` (`0.0` Dawn -> `0.35` High Sun -> `0.72` Golden Dusk -> `1.0` Silvery Moonlight).
   - Shadowed pishtaq vaults, plinth blind arches, and stair risers pick up cool cobalt/lavender sky bounce against warm golden raking sunlight rather than flat grey or dead black.
2. **Material roughness and breakup — PASS**
   - Makrana white marble (`src/materials/TajMaterials.ts`) combines world-space running-bond ashlar blocks, per-slab ivory/cream/taupe tint shifts, domain-warped translucent veining, recessed mortar joints, analytical micro-normal perturbation, Pietra Dura floral rosettes, bold Thuluth black calligraphy frames, chevron herringbone guldastas, trefoil scroll friezes, and pierced Jali lattice screens.
   - Agra red sandstone walkways and Great Gate masonry show rich sedimentary bedding, geometric inlaid diamond flagstones, matte sandstone grain (`0.46–0.92` roughness), and specular AA.
3. **Contact grounding and seam integrity — PASS**
   - Inspected at native `1280x720` in `.world-check/cam-seam.png` and `.world-check/hud-view.png`.
   - Every pool curb, Hawz inner basin wall, inner wet step shelf, and lotus fountain stem touching `WATER_LEVEL = 0.08 m` exhibits a continuous darkened glossy wet marble band (~42% darker albedo, `0.09` roughness) meeting a dark contact meniscus on the water shader.
   - South ceremonial marble stairs, stepped cheek walls, octagonal newel piers, Hawz benches, and cypress trees sit solidly grounded (`0` floating entities in `window.__stageblock.audit()`).
4. **Scale readability — PASS**
   - Strict real-world meters (`1 unit = 1 m`): `6.7 m` marble plinth (`95 m x 95 m`), `57 m x 57 m` Baghdadi octagon mausoleum, `33 m` pishtaqs, `~76.8 m` total monument height to Kalasha crescent tip, `41.6 m` corner minarets tilted `1.8°` outward.
   - Human-scale sculpted white marble imperial benches (`0.48 m` seat height), `0.24 m` stair risers, `0.86 m` terrace balustrades, and `4.4–6.8 m` Italian cypress avenues make the monumental architecture read cleanly at true Agra scale.
5. **Atmospheric depth and boundaries — PASS**
   - Clear separation across shadowed foreground Great Gate archway, sunlit midground Charbagh gardens / Hawz reflecting pool, hero luminous white Makrana mausoleum, flanking red-sandstone Mosque/Jawab & enclosure walls, and distant Yamuna riverbank enveloped in coupled height + distance exponential mist melting seamlessly into the sky LUT horizon.
6. **Highlight and bloom discipline — PASS**
   - `AgXToneMapping` (`exposure ~1.02–1.08`) with selective `UnrealBloomPass` (`threshold: 1.22`, `strength: 0.18`) keeps white Makrana marble slabs detailed (`0%` clipped whites) while letting gilded brass finials and solar/lunar water glints roll off softly without milky wash.
7. **Draw-call and frame-time health — PASS**
   - Exploits 4-axis Shahjahani `qarina` symmetry, merged vertex-tagged static `BufferGeometry`, and `InstancedMesh` (4 tilted minarets, 4 rooftop chhatris, 4 Hawz benches, cypress avenues, circling Yamuna birds) to hold main-scene draw calls at `15` and total cumulative multi-pass draw calls at `70–81` (`< 100` strictly at `?q=3`), maintaining locked `60.0 fps` on Apple Silicon with `?q=0..3` scaling.
8. **Still-frame composition — PASS**
   - Verified across `.world-check/contact-sheet.png` (`wide`, `hero`, `closeup`, `seam`), `.world-check/tod-sheet.png` (`0.00`, `0.35`, `0.72`, `1.00`), `.world-check/stageblock-lens-sheet.png`, and `.world-check/hud-view.png`.

---

## Iterative Art-Direction Log

### Iteration 1 (Initial Capture)
- **Metrics:** `18` scene calls / `76–96` total calls, `60.0 fps`, `1` console 404 (`/favicon.ico`), Stageblock audit `pass: false` (`1` floating issue on `charbagh_cypress_avenue`, `visibleCornerRatio: 0.5`).
- **Defects Spotted:**
  1. Solid Baghdadi octagon core wall (`cHalf = 24.9 m`) sat in front of the central pishtaq back wall (`z = 23.41 m`), occluding the deep `5.6 m` alcove and both stacked arched Jali doorways.
  2. One foreground cypress sat directly in front of `?cam=hero`, and `IcosahedronGeometry` lobes appeared flat-faceted.
  3. `slopeBlend` on the red sandstone material overwrote upward-facing walkway flagstones with flat grey-brown dust.
  4. Pietra Dura spandrel shader produced stretched vertical streaks instead of curling botanical rosettes; Thuluth calligraphy border was too faint.
  5. Moonlight sanctum point light spilled reddish light inside the occluded arch; Dawn and High Sun skies lacked vibrant ozone-pink and cerulean saturation.
  6. Minor z-fighting on the front face of the south stair cheek dark trim band.

### Iteration 2 (Architectural & Atmospheric Overhaul)
- **Fixes Applied:**
  - Recessed mausoleum structural core to `cHalf = 22.1 m`, opening the full `5.6 m` deep pishtaq alcove, ribbed vault, and stacked arched Jali doors.
  - Upgraded cypress geometry to smooth-normal organically ruffled multi-lobe `SphereGeometry`, instanced Hawz marble benches (`18 -> 15` scene calls, `96 -> 81` max total calls), and added inline SVG favicon (`0` console errors).
  - Enriched physical Sky LUT with deeper Rayleigh cerulean zenith, pink-rose Agra dawn horizon belt, warm apricot dusk scattering, and restrained sanctum Jali lamp glow.
  - Rewrote Pietra Dura spandrels, bold black Thuluth calligraphy borders, trefoil parapet friezes, and inner wet marble pool rim step shelf (`darken: 0.56`, `roughness: 0.09`).

### Iteration 3 & Final Polish
- **Fixes Applied:**
  - Removed flat dust `slopeBlend` from horizontal red-sandstone flagstones so inlaid geometric Mughal walkways render crisply in `WIDE`, `HERO`, and `SEAM`.
  - Fixed stair cheek dark band extrusion (`tLen + 0.08`) and Great Gate inner pier depth (`11.0 m` offset `0.08 m` outboard) to eliminate all coplanar z-fighting.
  - Grounded Charbagh cypresses flush at `y = -0.02 m` and scoped sunken pool bed strictly under water channels -> `window.__stageblock.audit()` passed cleanly (`pass: true`, `0` floating, `0` overlaps, `0` warnings).
  - Tuned `?cam=hero` to `[-3.55, 2.05, 127.2]` looking at `[0.2, 16.5, 0.0]` (`fov: 46`) to frame the entire monument, sculpted marble benches, and crisp planar pool reflection with balanced flanking cypresses.

---

# Pass 2 Visual Audit & Look-Dev Notes (Materials, Ornament, Interior Chamber & 26s Dome Reverb)

## Pass 2 Final Metrics (`?q=3`, `t = 0.72` Warm Golden Dusk, Apple M4 Metal, `1280x720`)

| View | Main Scene Calls | Total Multi-Pass Calls | Triangles | Avg FPS | Exposure | Interior Factor |
|---|---|---|---|---|---|---|
| `?cam=wide` (Great Gate Reveal) | 15 | 81 | 1.50M | 60.0 | 1.04 | 0.00 |
| `?cam=hero` (Hawz Tank 3/4) | 15 | 79 | 1.45M | 60.0 | 1.04 | 0.00 |
| `?cam=closeup` (Pishtaq & Drum) | 15 | 70 | 1.38M | 60.0 | 1.04 | 0.00 |
| `?cam=detail` (Pietra Dura & Calligraphy) | 21 | 71 | 1.14M | 60.0 | 1.04 | 0.00 |
| `?cam=seam` (Waterline & Stairs) | 15 | 72 | 1.42M | 60.0 | 1.04 | 0.00 |
| `?cam=interior` (Hasht-Bihisht Chamber) | 12 | 56 | 569k | 60.0 | 1.16 | 1.00 |

- **Console / Page Errors:** `0`
- **Stageblock `window.__stageblock.audit()` (`?cam=hero&q=3&t=0.72`):**
  - `pass: true`
  - `exposure`: `p5 = 0.158`, `p50 = 0.536`, `p95 = 0.686`, `clippedWhitePct = 0%`, `crushedBlackPct = 0%`
  - `floating`: `[]` (`0`), `overlaps`: `[]` (`0`), `warnings`: `[]`, `budgetWarnings`: `[]`
  - `perf`: `79` total multi-pass draw calls (`< 100` budget), `60.0 fps` (`1.4 ms` CPU)

---

## Pass 2 8-Point Universal Visual Audit (`references/visual-critic-checklist.md`)

1. **Shadow and ambient coherence — PASS**
   - Outdoors: Sky LUT-coupled directional sunlight, sky-sampled `HemisphereLight`, and Yamuna mist maintain cool sky-tinted shadows against golden sunlit marble.
   - Indoors (`cam-interior.png`): Unshadowed exterior sun is smoothly blocked (`96%` attenuation) on crossing the threshold so illumination is strictly motivated by cool `7500K` clerestory sky fill contrasting against the warm `2400K` suspended bronze sanctuary lamp and the angled sun-portal spotlight projecting crisp geometric `Jali` lace shadows across the floor and cenotaphs.
2. **Material roughness and breakup — PASS**
   - Makrana marble (`src/materials/TajMaterials.ts`) strictly clamps base linear albedo to `[0.74, 0.83]` with `1.10 m × 0.65 m` coursed ashlar slabs, analytical beveled joint normals, domain-warped grey-gold calcite veins, height-coupled roughness (`0.22–0.32` lower touch/walkable zones, `0.52–0.65` weathered upper cornices), subtle low-sun subsurface translucency, and rainwater cornice streaking.
   - `2048×2048` zero-asset procedural ornament atlas (`src/materials/OrnamentTextures.ts`) provides synchronized albedo, zero-DC-bias Scharr normal maps, and roughness maps dropping semi-precious carnelian, sage-jade, lapis, jasper, and onyx inlays to glossy `0.14` roughness next to satin carved marble.
   - Agra red sandstone features 3D Worley sedimentary grit normals, chalky weathered block edges, and white marble geometric diamond inlays.
3. **Contact grounding and seam integrity — PASS**
   - Wet marble pool rims (`44%` darker, `0.09` roughness) meet the reflecting pool meniscus seamlessly in `cam-seam.png`.
   - Recessed alcove cheek walls sit cleanly behind spandrel planes with zero coplanar z-fighting across `cam-detail.png`, `cam-closeup.png`, and `cam-interior.png`.
   - Cenotaph plinths, octagonal `Jali` screen posts, marble benches, stairs, and cypresses sit firmly grounded (`0` floating entities in Stageblock audit).
4. **Scale readability — PASS**
   - Human-scale asymmetric cenotaphs (central Mumtaz Mahal flanked immediately west by larger, taller Shah Jahan with royal `qalamdan`), `2.08 m` pierced marble `Jali` enclosure, `2.35 m` carved floral dado panels, and suspended bronze sanctuary lamp immediately anchor the `24.5 m` tall inner vaulted dome ceiling.
5. **Atmospheric depth and boundaries — PASS**
   - Smooth exterior-to-interior exposure adaptation (`1.04 -> 1.16`) and portal visibility culling eliminate exterior GPU waste from inside the tomb chamber while keeping floating golden dust motes and soft volumetric sun shafts cleanly depth-layered indoors.
6. **Highlight and bloom discipline — PASS**
   - `0%` clipped whites and `0%` crushed blacks; the `2400K` sanctuary lamp core glows warmly through its 6 bronze filigree ribs without milky bloom smear, and glossy chevron/inlay bevels glint cleanly under `AgXToneMapping`.
7. **Draw-call and frame-time health — PASS**
   - `56–81` total multi-pass draw calls (`12–21` main scene calls) across ALL 6 views at flagship `?q=3` — strictly `< 100` — holding a locked `60.0 fps` on Apple Silicon (`1.4 ms` CPU).
8. **Still-frame composition — PASS**
   - Verified at native `1280×720` across all 6 panels of `.world-check/contact-sheet.png` (`wide`, `hero`, `closeup`, `detail`, `seam`, `interior`) plus `.world-check/hud-view.png`.

---

## Pass 2 Iterative Polish Log

### Pass 2 Iteration 1
- **Metrics:** `54–81` total calls (`12–21` main), `60.0 fps`, `0` console errors, `Stageblock audit pass: true`.
- **Defects Spotted:**
  1. `1024×1024` atlas (`512×512` per quadrant) read slightly chunky up close in `cam-detail.png`, with overly saturated floral rosettes and ladder-like horizontal bars in the calligraphy panel.
  2. Interior `sunSpotLight` sat too close to the SW `Jali` corner post, creating a bright hotspot flare, while unattenuated exterior `sunLight` washed out interior shadow depth; the solid bronze lamp waist occluded its glowing inner core; `?cam=interior` framed the outer `Jali` screen rather than showing both cenotaphs and the hanging lamp clearly.
  3. Tiny dark bevel artifact inside the pointed arch apex in `cam-detail.png`.

### Pass 2 Iteration 2 & Final Polish
- **Fixes Applied:**
  - Upgraded ornament atlas to `2048×2048` (`1024×1024` per quadrant) with gossamer-fine spiral Mughal arabesques, muted semi-precious carnelian/lapis/jade/ochre palette, and authentic broken flowing `Thuluth` reed-pen calligraphy with diamond `nuqta` diacritics.
  - Attenuated exterior `sunLight` by `96%` inside the tomb chamber, elevated `sunSpotLight` to the high SW clerestory arch, contrasted cool `7500K` sky fill against the opened filigree `2400K` bronze sanctuary lamp, and positioned `?cam=interior` (`[1.45, 8.75, 7.25]`) looking through the open South `Jali` doorway to frame both asymmetric cenotaphs, razor-sharp geometric lace floor shadows, and the glowing hanging lamp.
  - Removed redundant `ExtrudeGeometry` bevel on `createMughalArchSpandrelGeometry` and recessed alcove cheek walls cleanly behind front spandrel planes -> eliminated all coplanar z-fighting in `cam-detail.png` and saved ~`185k` triangles.


---

# Pass 3 Final Visual Critic Sign-Off (Living Charbagh, Photographic Post Stack & 18s Showcase Rail)

## Pass 3 Final Metrics (`?q=3`, Apple M4 Metal, `1280×720`)

### Golden Hour (`?t=0.72` Warm Golden Dusk) — `.world-check/contact-sheet.png`

| View | Main Scene Calls | Total Multi-Pass Calls (23 passes) | Triangles | Avg FPS | Frame Time | Exposure |
|---|---:|---:|---:|---:|---:|---:|
| `?cam=wide` (Great Gate Reveal) | 18 | 90 | 901k | 60.0 | 16.8 ms | 1.04 |
| `?cam=hero` (Hawz Tank 3/4) | 18 | 88 | 845k | 60.0 | 16.7 ms | 1.04 |
| `?cam=closeup` (Pishtaq & Drum) | 18 | 76 | 763k | 60.0 | 16.7 ms | 1.04 |
| `?cam=detail` (Pietra Dura & Calligraphy) | 24 | 74 | 726k | 60.0 | 16.6 ms | 1.04 |
| `?cam=seam` (Waterline, Runnels & Stairs) | 18 | 81 | 816k | 60.0 | 16.7 ms | 1.04 |
| `?cam=interior` (Hasht-Bihisht Chamber) | 12 | 57 | 569k | 60.0 | 16.7 ms | 1.16 |

### Blush-Pink Agra Dawn (`?t=0.06`) — `.world-check/contact-sheet-dawn.png`

| View | Main Scene Calls | Total Multi-Pass Calls (23 passes) | Triangles | Avg FPS | Frame Time | Exposure |
|---|---:|---:|---:|---:|---:|---:|
| `?cam=wide` (Great Gate Reveal) | 18 | 90 | 901k | 60.0 | 16.7 ms | 1.04 |
| `?cam=hero` (Hawz Tank 3/4) | 18 | 88 | 845k | 60.0 | 16.7 ms | 1.04 |
| `?cam=closeup` (Pishtaq & Drum) | 18 | 76 | 763k | 60.0 | 16.7 ms | 1.04 |
| `?cam=detail` (Pietra Dura & Calligraphy) | 24 | 74 | 726k | 60.0 | 16.7 ms | 1.04 |
| `?cam=seam` (Waterline, Runnels & Stairs) | 18 | 81 | 816k | 60.0 | 16.7 ms | 1.04 |
| `?cam=interior` (Hasht-Bihisht Chamber) | 12 | 57 | 569k | 60.0 | 16.6 ms | 1.16 |

### 18-Second Cinematic `?demo` Showcase Rail — `.world-check/demo-rail-sheet.png`

| Beat | Rail `u` | Time of Day (`t`) | Main / Total Calls | Frame Time | Storytelling Beat |
|---|---:|---:|---:|---:|---|
| Act 1 | `0.00` | `0.049` (Agra Dawn) | `18 / 90` | 16.7 ms | Framed inside shadowed Agra red sandstone Great Gate overlooking blush-pink dawn Taj Mahal |
| Act 2 | `0.30` | `0.268` (Rising Gold) | `18 / 87` | 16.7 ms | Low glide across rippling `Al-Kawthar` fountain arcs & raised marble `Hawz` reflections |
| Act 3 | `0.90` | `0.754` (Golden Dusk) | `24 / 94` | 16.6 ms | Sweeping through South carved-dado portal into `Hasht-Bihisht` chamber with eye adaptation & crawling `Jali` lace |

- **Console / Page Errors:** `0`
- **Stageblock `window.__stageblock.audit()` (`?cam=hero&q=3&t=0.72`):**
  - `pass: true`
  - `exposure`: `p5 = 0.250`, `p50 = 0.512`, `p95 = 0.686`, `clippedWhitePct = 0%`, `crushedBlackPct = 0%`
  - `floating`: `[]` (`0` floating entities)
  - `overlaps`: `[]` (`0` unintended overlaps)
  - `perf`: `88` total multi-pass draw calls (`< 100` strict flagship budget!), `60.0 fps` (`p5Fps: 60.0`, `3.2 ms` CPU), `budgetWarnings: []`, `warnings: []`

---

## Pass 3 Final 8-Point Universal Visual Critic Audit (`references/visual-critic-checklist.md`)

1. **Shadow and ambient coherence — PASS**
   - Verified side by side across both Dawn (`?t=0.06`, `.world-check/contact-sheet-dawn.png`) and Golden Hour (`?t=0.72`, `.world-check/contact-sheet.png`).
   - Dawn casts luminous Belt-of-Venus rose-pink horizon scattering and soft lavender-violet sky bounce across pearl-ivory Makrana marble; Golden Hour sweeps honey-amber raking sun against cool cobalt twilight shadows; indoors, `7500K` clerestory sky fill contrasts cleanly against the `2400K` suspended filigree bronze sanctuary lamp and angled geometric `Jali` shadow lace.
2. **Material roughness and breakup — PASS**
   - Layered alphaTest Mediterranean cypress spray cards and tileable clipped Mughal boxwood hedge modules (`src/world/FoliageCards.ts`) replace primitive spheres with canopy-center transferred normals, 12-pass dilated alpha borders (zero mipmap halos), backlit sun translucency, per-instance hue/height variation, and matching wind-swaying shadow depth maps.
   - Makrana marble adds subtle barefoot-burnished stone step wear and step-riser contact AO along the South ceremonial stairway treads (`src/materials/TajMaterials.ts`), sitting alongside coursed beveled ashlar slabs, calcite veins, glossy `0.14` semi-precious Pietra Dura inlays, Worley red sandstone, and cast-bronze slotted water drainage runnels.
3. **Contact grounding and seam integrity — PASS**
   - `GTAOPass` contact ambient occlusion (`blendIntensity: 0.72`, `radius: 0.52`, `14` samples at `?q=3`) grounds every carved marble bench leg, stair riser, arch recess, `Jali` screen post, minaret bracket, and cenotaph plinth cleanly without halos.
   - Recessed cast-bronze drainage runnel grates sit flush across the red-sandstone walkways and south plinth stair apron clear of marble piers; wet marble pool curbs (`0.09` roughness) meet exact noise-broken droplet-landing micro-ripples around all 21 `Al-Kawthar` and `Hawz` fountain nozzles; Stageblock audit confirms `0` floating entities and `0` unintended overlaps.
4. **Scale readability — PASS**
   - Layered botanical foreground scale (feathery Mediterranean cypress avenues behind low clipped Mughal boxwood hedges), carved `0.48 m` white marble `Hawz` benches, recessed `0.24 m` bronze walkway runnels, `0.27 m` barefoot-worn marble steps, continuous parabolic fountain water arcs, and high-altitude circling Yamuna birds anchor the `76.8 m` Shahjahani monument in immediate human proportion.
5. **Atmospheric depth and boundaries — PASS**
   - Continuous depth layering from shadowed Agra red sandstone Great Gate -> sunlit Charbagh botanical gardens & mirror reflecting pool -> luminous Makrana marble mausoleum -> flanking red-sandstone Mosque/Jawab -> Yamuna riverbank mist melting into the coupled Rayleigh+Mie+Ozone Sky LUT horizon, with distant Yamuna birds softly mist-attenuated high against the dawn/dusk sky.
6. **Highlight and bloom discipline — PASS**
   - Selective HDR `UnrealBloomPass` (`luminanceThreshold: 1.08`, `strength: 0.25`, `radius: 0.42`) blooms ONLY the gilded `kalasha` finial sun-glint, peak backlit fountain/water specular sparkles, and the interior `2400K` bronze sanctuary lamp core while holding Makrana marble razor-sharp (`0%` clipped whites, `0%` crushed blacks).
   - Final optical `ShaderPass` adds delicate luma-weighted silver-halide film grain (`0.018`), soft natural lens vignette (`0.21`), and microscopic corner-only lateral chromatic aberration (`0.00085 * r²`), keeping central calligraphy and marble masonry tack-sharp and auto-scaling smoothly across `?q=0..3`.
7. **Draw-call and frame-time health — PASS**
   - Strictly **under 100 total multi-pass draw calls across every view** at flagship `?q=3` (`57–90` across all 6 camera presets at both Dawn and Golden Hour; `87–94` across all 3 acts of `?demo`), with `12–24` main scene calls and locked `60.0 fps` (`16.6–16.8 ms` frame time, `3.2 ms` CPU) on Apple M4 Metal.
8. **Still-frame composition — PASS**
   - Verified across `.world-check/contact-sheet.png` (Golden Hour `3×2`), `.world-check/contact-sheet-dawn.png` (Blush-Pink Dawn `3×2`), `.world-check/demo-rail-sheet.png` (3-Act `18s` rail), `.world-check/hud-view.png`, and full-res `1280×720` inspections of `cam-hero.png`, `cam-dawn-hero.png`, `cam-seam.png`, `cam-detail.png`, and `cam-interior.png`.

---

## Pass 3 Iterative Polish Log

### Pass 3 Iteration 1
- **Metrics:** `57–90` total calls (`12–24` main), `60.0 fps`, `0` console errors, `Stageblock audit pass: true`.
- **Defects Spotted on Full-Res `1280×720` Visual Audit:**
  1. Fountain water-arc particles (`6` droplets per spoke, size `3.3–5.1`) read like discrete floating dots in still frames, and the `sin(atan * 8.0)` radial splash ring in `ReflectingPool.ts` read slightly like a painted 8-spoke daisy star around the nozzle in `cam-seam.png`.
  2. `?cam=hero` slightly grazed the top tip of the gilded `kalasha` finial against the upper viewport edge.
  3. Plinth apron bronze drainage runnel (`lengthX = 15.6 m` at `z = 59.34 m`) passed underneath the bottom marble stair cheek piers in `cam-seam.png`.
  4. Mediterranean cypress foliage read slightly pale sage-olive and slightly narrow compared to the rich dark forest-olive avenues in Reference Photo 1; Dawn (`?t=0.06`) horizon behind the northern facade was slightly understated compared to Golden Hour.

### Pass 3 Iteration 2 (Final Sign-Off)
- **Fixes Applied:**
  - Tripled water-arc droplet density (`18–22` fine beads per spoke, smaller `1.7–3.1` translucent droplets in the same `1` GPU `Points` draw call) and replaced radial splash spokes with organic noise-broken concentric shimmer rings in `src/world/ReflectingPool.ts`.
  - Repositioned `?cam=hero` (`[-3.65, 2.08, 130.5]`, `lookAt [0.2, 18.8, 0.0]`, `fov: 47`) to give the gilded `kalasha` finial crisp sky breathing room while framing the full mirror reflection, marble benches, hedges, cypresses, and bronze runnel grate.
  - Split the south plinth apron bronze runnel cleanly between & flanking the stair piers (`z = 59.78 m`), moved the foreground transverse walkway grate to `z = 65.4 m` (crisp human-scale anchor in `cam-seam.png`), and tagged `charbagh_bronze_runnel_grates` as embedded `terrain` for a clean `0` floating Stageblock audit.
  - Deepened Mediterranean cypress needle cards (`src/world/FoliageCards.ts`), widened columnar canopies by `1.14×`, and enriched Dawn's Belt-of-Venus rose-pink horizon scattering (`src/atmosphere/SkyAtmosphere.ts`) for unmistakable blush-pink dawn vs honey-gold dusk storytelling.


---

# Pass 4: Nano Banana Delit PBR & Botanical Card Upgrade (Stageblock Compiled)

## Asset Pipeline & Budget (`stageblock doctor` — `asset-budget: pass`)

Generated 7 flat, shadowless orthographic plates via Nano Banana (`image-generator`), extracted zero-drift pixel-locked height maps and magenta-despilled RGBA cutouts, and compiled every asset through Stageblock v0.4.0 (`stageblock pack-pbr` zero-DC-bias OpenGL Scharr normals + 4:4:4 `arm.webp`, and `stageblock pack-card` 14px RGB edge dilation):

| Asset Manifest (`public/assets/`) | Type | Resolution | WebP Size | Role |
|---|---|---|---:|---|
| `makrana_marble/makrana_marble.manifest.json` | PBR (`diff/nor/arm`) | `1024px` | `930 kB` | World-space coursed Makrana marble ashlar across monument, plinth, stairs & dome |
| `pietra_dura_spandrel/pietra_dura_spandrel.manifest.json` | PBR (`diff/nor/arm`) | `768px` | `911 kB` | Framed upper-spandrel Shahjahani `parchin kari` floral inlay with `0.14` glossy gemstones |
| `marble_dado_relief/marble_dado_relief.manifest.json` | PBR (`diff/nor/arm`) | `640px` | `813 kB` | Carved white marble floral lily & tulip bas-relief dado panels in corridor & octagonal chamber |
| `thuluth_calligraphy/thuluth_calligraphy.manifest.json` | PBR (`diff/nor/arm`) | `640px` | `631 kB` | Inlaid black-slate `Thuluth` calligraphy jamb bands & friezes with vertical border pinstripes |
| `agra_sandstone/agra_sandstone.manifest.json` | PBR (`diff/nor/arm`) | `512px` | `581 kB` | 4-course running-bond Agra red sandstone for Great Gate, Mosque, Jawab & inlaid walkways |
| `mughal_boxwood_hedge.manifest.json` | Alpha Card (`14px` bleed) | `512px` | `113 kB` | Horizontally tileable clipped Mughal boxwood garden hedge borders |
| `cypress_bough.manifest.json` | Alpha Card (`14px` bleed) | `768px` | `104 kB` | Layered Mediterranean cypress foliage spray cards with canopy-center normals |
| **Total Payload** | **7 Manifests** | — | **3.89 MB** | **`pass` (`< 4.0 MB` Stageblock budget)** |

## Pass 4 Final Performance & Quality (`?q=3`, `1280×720`, Apple M4 Metal)

- **Draw Calls:** `57–90` total multi-pass calls across all 6 presets (`12–24` main scene calls) — **zero added draw calls** vs Pass 3, strictly `< 100`.
- **Frame Rate & CPU:** Locked `60.0 fps` (`16.6–16.7 ms` frame time, **`1.1 ms` CPU render time** — faster than Pass 3 procedural 3D Worley/fBM!).
- **Stageblock Audit (`?cam=hero&q=3&t=0.72`):** `pass: true`, `floating: []`, `overlaps: []`, `warnings: []`, `clippedWhitePct: 0%`, `crushedBlackPct: 0%`.
- **Console / Page Errors:** `0`.
- **Pass 4 Polish Fixes Verified:**
  1. Re-cropped `agra_sandstone` to 4 even running-bond courses and disabled toroidal 50% block-splitting on coursed masonry (`--no-tile`), yielding crisp uniform coursed stone with zero split-block artifacts.
  2. Added negative-UV sentinel marking on extruded arch-opening thickness faces in `src/world/geomUtils.ts` so `Pietra Dura` florals never smear onto inner arch soffit rims.
  3. Confined `Pietra Dura` floral panels strictly inside framed Shahjahani upper spandrel inset boxes (`v in [0.44..0.95]`, `u in [0.05..0.95]`) with inlaid dark-slate hairline borders and serene plain Makrana marble piers below the springline, closely matching Reference Photos 3 & 4.
  4. Tuned `cypress_bough` card scale & rich forest-olive pigment calibration in `src/world/FoliageCards.ts` and mapped `mughal_boxwood_hedge` top horizontal quads strictly inside the solid leaf body (`v in [0.08..0.66]`) while vertical walls show real feathery leafy crowns.


---

# Pass 5: Long-Range Photorealism Overhaul (Eliminating Distant CG/Plastic Look)

## Root Causes Fixed for Wide (`170 m`) & Hero (`130 m`) Realism

1. **Eliminated Milky Foreground Haze Veil (`src/atmosphere/mistShader.ts`, `src/atmosphere/SkyAtmosphere.ts`, `src/main.ts`):**
   - Pushed aerial fog onset cleanly past `108 m` while concentrating height-stratified Yamuna mist strictly behind the northern plinth (`z < -32 m`) and outer garden perimeter (`r > 128 m`).
   - Boosted sun-to-sky contrast ratio (`daySunIntensity: 3.75–4.65`, `hemiIntensity: 0.32–0.44`, `envIntensity: 0.46–0.60`, `exposure: 0.98–1.03`) and tightened the `2048px` primary shadow frustum around the Monument, Stairs, and `Hawz` (`~3.5×` sharper shadow texel density).
   - **Measured Result:** Hero dynamic range `p5` dropped from milky `0.218` -> photographic `0.079` (`0%` clipped whites, rich velvety dark arch shadows!).
2. **Distance-Persistent Macro Stone Weathering & Cavity AO (`src/materials/TajMaterials.ts`):**
   - Extended Makrana marble normal persistence to `175+ m` (`floor 0.28`) and added `3–18 m` scale aged limestone-ochre & cool weathered-grey mottling plus spherical stone-block coursing and monsoon vertical wash on the main bulbous dome (`y > 43.2 m`) so distant curved surfaces never average into smooth plastic clay.
   - Deepened architectural cavity AO inside `pishtaq` / `iwan` vaults (`0.38–0.84`), overhanging cornice/balcony undersides (`0.62`), and recessed plinth blind arches (`0.78`), and kept upper marble matte-satin (`0.48–0.68` roughness).
3. **Sharper Distant Architectural Silhouette & Grounding (`src/world/TajMonument.ts`, `src/materials/TajMaterials.ts`):**
   - Deepened the `95 m` plinth blind-arch recess (`0.68 m`), added taller cornice overhang (`1.02 m`) and dark-inlaid pilaster ribs, added high-contrast chevron + arched arcade drum collars, added shadowed interior vault ceilings inside all 4 rooftop chhatris and 4 minaret chhatris, slimmed minaret mortar rings from thick `0.16 m` charcoal stripes to authentic `0.068 m` weathered Agra slate courses, and softened walkway marble diamonds into worn Agra sandstone trim.
4. **Volumetric Photographic Cypress Pillars, Richer Turf, Stretched Water Plumes & Distant Agra Treeline (`src/world/FoliageCards.ts`, `src/world/CharbaghGardens.ts`, `src/materials/PbrAssetPack.ts`):**
   - Replaced flat billboard-looking cypress cards with tightly-trimmed ruffled columnar conifer meshes and rounded organic neem/banyan horizon domes mapped triplanarly with a Stageblock-compiled photographic `foliage_canopy` PBR set (`diff` + `3.4`-strength Scharr leaf normal + `arm`, total payload **`3.96 MB / 4.0 MB` -> `asset-budget: pass`**).
   - Added micro-blade normal breakup & border contact AO on the Charbagh lawns, converted fountain sprites into shutter-blurred vertical aerated water-plume streaks (`2.6×` aspect), and added a `1`-draw-call hazy neem/banyan Agra treeline wrapping the outer horizon behind the plinth.

## Pass 5 Final Telemetry (`?q=3`, `1280×720`, Apple M4 Metal)

- **Draw Calls:** `57–92` total multi-pass calls across all 6 views (`92` Wide, `90` Hero, `78` Closeup, `75` Detail, `83` Seam, `57` Interior) — strictly **`< 100`**.
- **Performance:** Locked **`60.0 fps`** (`16.6–16.7 ms` frame time, **`1.0 ms` CPU**).
- **Stageblock Audit (`?cam=hero&q=3&t=0.72`):** `pass: true`, `exposure: { p5: 0.079, p50: 0.439, p95: 0.657, clippedWhitePct: 0% }`, `floating: []`, `overlaps: []`, `warnings: []`, `0` console errors.
