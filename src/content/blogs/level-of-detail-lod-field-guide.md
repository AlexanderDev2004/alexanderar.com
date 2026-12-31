---
title: "Level of Detail (LOD): A Practical Field Guide"
date: 2026-12-31
description: "How LOD works: mesh simplification, view-dependent selection, meshlets, real engines, and a 2025 Vulkan thesis."
tags: ["game-development", "computer-graphics", "lod", "vulkan", "optimization", "mesh-simplification"]
---

![Level of Detail (LOD) field guide overview](./media/lod-level-of-detail-map.svg)

Take two screenshots of the same hero asset. In the first, the camera is close and the model fills the frame, so every bevel, wrinkle, and seam matters. In the second, the model is fifty meters away and covers barely a hundred pixels. Rendering all eight million triangles is waste: the GPU does roughly the same work to produce an image that looks identical with a few thousand triangles.

That is the problem **Level of Detail (LOD)** solves: spend geometry where it changes pixels, and skip it where it cannot.

This post is a field guide to the ideas and trade-offs behind LOD. Three groups of sources anchor it:

- **A 2025 master's thesis**, *GPU-Driven LOD Rendering in Vulkan* by Bc. Richard Smělý at Czech Technical University in Prague, which builds a view-dependent meshlet hierarchy and measures it on 20 meshes ranging from 80 thousand to 23 million triangles. Its headline result: frame time roughly halved on average, without major visual artifacts.
- **A survey and its foundational papers.** David P. Luebke's *A Developer's Survey of Polygonal Simplification Algorithms* maps the whole algorithm space, and papers by Hoppe, Luebke and Erikson, and Garland and Heckbert supply the key techniques.
- **What real engines ship.** Unity's Mesh LOD and LOD Group, Unreal's automatic LOD and Nanite, Godot's mesh LOD and visibility ranges, plus practical geometry guidance from Android Developers and Arm.

I will explain what LOD is, the main flavors, how simplification works, how the Vulkan thesis turns theory into GPU-driven rendering, what its benchmarks actually showed, and a checklist you can apply in your own project. Sources and links are at the end.

## Why LOD exists: the pixel budget

Your display has a fixed number of pixels. Once an object occupies a certain patch of them, adding triangles beyond that point does not add visible detail. Yet a dense mesh still costs vertex processing, primitive setup, rasterization, memory bandwidth, and VRAM no matter how small it appears on screen. Far away, triangles become **micro-triangles** that cover less than a pixel; the hardware spends time on primitives that contribute almost nothing to the final image.

Luebke's survey describes polygon simplification as reducing the geometry of "small, distant, or otherwise unimportant portions of the model" without a significant loss in visual content. Smělý frames the ideal just as directly: the rendered mesh should contain only enough detail that every rendered pixel matches what the original, most detailed mesh would have produced. In practice there is a direct trade-off between performance and quality — but a trade-off that can be pushed surprisingly far in the direction of performance.

LOD is not only about triangles:

- **Textures** use mipmaps and mip bias so distant surfaces sample smaller, prefiltered images.
- **Shaders and materials** can switch to cheaper variants at distance (Unity's ShaderLab `LOD` directive, Godot's visibility ranges, or custom shader keywords).
- **Animation** can update distant characters less often or with fewer bones.
- **Physics, audio, and networking** have their own relevance/LOD schemes.
- **Scene-level LOD** can replace groups of distant objects with a single proxy, cutting draw calls as well as triangles.

This post focuses on geometry, but the same principle applies everywhere: match work to how much of the output it can actually affect.

One important caveat before going further: triangle count is a proxy, not the scoreboard. If your frame is dominated by draw calls, overdraw, expensive pixel shaders, or simulation, cutting triangles may barely move the needle. Unity's docs say this plainly for Mesh LOD: it reduces polygons with a small memory footprint and overhead, but it **does not optimize materials or draw calls**. For that you need LOD Group-style authoring (dropping submeshes and materials at distance), HLOD, or renderer-level fixes.

> Typically, there are two distinct tasks for the LOD system: (1) generate the different LODs, and (2) choose which LOD to render. Precomputation handles the first; rendering decides the second.

That split from Smělý's thesis is the right mental model for everything that follows.

## The two jobs (and the four ways LOD goes wrong)

### Generate offline, select every frame

**Generation** turns a detailed mesh into simpler representations. It can be automatic (edge collapse, clustering, meshoptimizer, engine importers), manual (an artist authors LOD0–LOD3), or a mix. It is usually done once in a preprocess or import step and saved to disk, because it is expensive and the result does not change... unless the object deforms.

**Selection** chooses which representation to draw for the current camera. It happens every frame, often for thousands of objects, and is where popping, flicker, and runtime overhead are born.

Luebke's survey starts by telling you to define the problem before picking an algorithm:

- **Why do you need to simplify?** Remove redundant geometry, reduce file/model size, improve runtime performance?
- **What are your models like?** Curved organic forms, mechanical objects, large assemblies of many small objects, meshes with precomputed lighting or colors?
- **What matters most?** Geometric accuracy, visual fidelity, preprocessing time, drastic simplification, full automation, or simple code?
- **When is LOD chosen?** Offline static levels, a dynamic runtime data structure, or per-pixel/per-vertex view-dependent selection?

Those questions still separate good decisions from buzzword-driven ones.

### Four failure modes

Smělý lists four common problems every LOD system has to answer. They are worth memorizing because every technique in the next section is a different trade-off against them:

1. **Too coarse.** The simplified mesh looks wrong: silhouettes flatten, small silhouettes and creases vanish, and lighting changes because normals shift. Shiny surfaces are especially unforgiving — the thesis's own example shows a specular highlight exposing simplification that a matte view hid.
2. **Popping.** The selection criterion crosses a threshold and a chunk of geometry visibly snaps from one shape to another. Whole-model discrete LODs pop hardest; small clusters and smooth transitions reduce it.
3. **Cracks.** Adjacent patches are simplified differently, so their shared boundary no longer matches and tiny gaps or overlaps open up. Any per-region or view-dependent system must lock borders, stitch, or morph.
4. **Memory and preprocessing cost.** Every extra LOD costs VRAM, disk space, build time, and management code. Keeping only the levels near the current selection is manageable, but it is still a system with real complexity.

And a fifth practical failure sits beside those: **selection overhead**. LOD is only a win when the work saved by drawing fewer triangles exceeds the work spent deciding what to draw. Smělý's measurements make this concrete: with the error threshold set to zero — so the system always draws full-detail meshlets — the traditional vertex-shader pipeline beat the LOD hierarchy on 11 of 20 meshes, because the task-shader selection still ran even though no simplification was allowed. In real use the threshold would not be zero, but the lesson is general: a clever LOD system that costs more to schedule than it saves is just a slower renderer.

## The LOD toolbox

LOD techniques are often presented as a list of competing algorithms. They are better understood as different answers to two questions: **how much is precomputed**, and **how finely can detail vary across the model**?

### Discrete LOD

The classic approach: prebuild a handful of complete versions of an object at decreasing resolution, then draw one based on distance or screen size. Artists have hand-authored these since the earliest flight simulators; Luebke traces the idea of multiresolution scene objects back to James Clark in 1976. Today engines generate them automatically too.

- **Strengths:** simplest to understand, fast to select, easy to render with a plain vertex pipeline, and cache-friendly. Each LOD can be tuned or swapped by hand.
- **Weaknesses:** switching changes the whole model at once, which causes popping; every level costs memory; an object spanning near and far cameras (a long wall, a terrain patch, a bridge) is either too detailed far away or too coarse close up.
- **Memory trick:** only keep the LODs around the currently selected one loaded, assuming the camera moves continuously. This works for discrete LODs and for many other schemes.

"LOD0" conventionally means the most detailed mesh, with LOD1, LOD2, and so on getting coarser.

### Discrete LOD with smooth transitions

You can keep the simplicity of discrete levels and soften the switch:

- **Cross-fading (alpha blending)** renders both the current and next level during a transition and blends the pixels. Unity's LOD Group and Mesh LOD support cross-fading; Unity notes that it renders both LODs and blends them. The cost is rendering the object twice while fading, plus transparency/overdraw considerations.
- **Vertex morphing / geomorphing** interpolates vertex positions between levels before rasterization so triangles grow or shrink into place. Hoppe's view-dependent work constructs geomorphs between selectively refined meshes; Unity's SpeedTree fade mode interpolates positions for SpeedTree models. It avoids double-drawing, but requires a mapping between the two meshes' vertices and extra per-vertex data.

Smooth transitions remove popping but not the other weakness of discrete LOD: the whole object still switches, so spatial detail remains coarse. Smělý's summary table lists "no popping" as the strength of smooth discrete LODs, with the quality/performance trade-off still present.

### Nested, continuous, and view-dependent LOD

Instead of several complete objects, build one recursive hierarchy — a tree or graph of clusters — and choose detail per region. Near parts can use dense clusters while distant or hidden parts use coarse clusters, all in the same frame.

Smělý describes the nested-model idea as recursive subdivision and simplification of the initial mesh, so the renderer decides which parts get coarser or finer detail. That avoids the whole-model compromise, but immediately creates the crack problem: neighboring regions chosen at different levels do not necessarily share boundary vertices.

The three standard fixes from the literature, as summarized in the thesis:

1. **Read-only boundary vertices.** Lock boundary vertices so simplification cannot move them. Straightforward and robust, but those locked edges stay dense — the simplifier can never touch them.
2. **Stitching.** After simplification, connect mismatched boundaries with extra triangles. Precomputing every combination of neighboring LODs is impractical, and computing stitches at runtime costs performance.
3. **Geomorphing.** Interpolate boundary/attribute data between levels so the seam stays closed and transitions smoothly. It needs vertex correspondence between levels.

**Batched multi-triangulation**, described by Federico Ponchio and used as the basis for Smělý's renderer, takes a smarter approach to border locking. It groups meshlets into small patches, marks only the borders of each patch as read-only, simplifies patch interiors, then unmarks the borders, regroups the now-simplified meshlets, and repeats. Because a simplified region can be reached through different parent groups at different levels, the result is a directed acyclic graph (DAG) rather than a tree. That is more complex to preprocess, but it allows mixed resolutions across the model with no cracks at patch boundaries — and if patches are small and error thresholds are strict, LOD changes can be subpixel and effectively invisible.

**Hierarchical Dynamic Simplification (HDS)**, from Luebke's dissertation and the 1997 Luebke–Erikson paper, takes a different route: cluster vertices into a hierarchy, then dynamically retessellate the scene around the current viewpoint based on screen-space extent, silhouette preservation, and a triangle budget. **Progressive meshes**, from Hoppe, store a sequence of edge collapses and selectively reverse them with vertex splits based on view-frustum, surface-orientation, and screen-space-error criteria. Both are discussed in more detail below.

View-dependent systems offer the best distribution of a fixed triangle budget, but they also have the highest runtime cost. Luebke's survey notes that if the rendering system is already CPU-bound, the extra cost of choosing and extracting the right detail can eat the speedup it creates. That is exactly the problem modern GPU-driven designs try to solve.

### Impostors

An impostor replaces a real mesh with a textured quad — usually a billboard — rendered earlier from some viewpoint. Precompute it for several angles, or render it dynamically when the camera crosses a threshold angle.

- **Great for:** far trees, distant props, skyline silhouettes, crowds, and anything that covers only a small patch of screen.
- **Limits:** only convincing from a range of angles and distances. Up close, parallax and lighting break down, and tiny view changes would require re-rendering the texture. Even when it works, the object must still be rendered at full resolution into the impostor texture at least once.
- **In practice:** combine impostors with coarser mesh LODs — switch to a low-poly mesh first, then to a billboard at long range. Unity's LOD Group has a `lastLODBillboard` option for exactly this.

### Hierarchical LOD (HLOD)

Discrete and view-dependent LOD reduce the cost of one object. **HLOD** reduces the cost of many objects: bake a cluster of distant buildings, props, or rooms into a single proxy mesh (often with an atlas of textures) and draw that instead of hundreds of renderers.

- **Strengths:** cuts draw calls, material switches, and triangles at once; ideal for open worlds and dense cities.
- **Weaknesses:** authoring or baking pipeline, texture atlas seams, popping when whole clusters switch, large storage, updates when source geometry changes, and a temptation to make the proxy load too rarely.
- **Where you see it:** Godot's visibility ranges are a manual way to build HLOD; Unreal's World Partition uses HLOD for distant cells; any large-world engine needs scene-level proxies in addition to per-object LOD.

### Comparing the options

| Technique | Detail varies by | Smooth transitions | Main cost | Good fit |
| --- | --- | --- | --- | --- |
| Discrete LOD | Whole object | Optional cross-fade/morph | Popping, memory | Props, characters, engines' default |
| Nested / view-dependent | Region or meshlet | With geomorphing or fine clusters | Preprocessing, runtime selection | Huge meshes, terrain, scans, hero assets |
| Impostors | Whole object, angle/distance | Cross-fade | Angle limits, re-baking | Foliage, crowds, far props |
| HLOD | Groups of objects | Cell transition / cross-fade | Bake pipeline, atlases | Open worlds, cities, interiors |
| GPU-driven virtualized | Clusters | Cluster swap / stitching | Advanced renderer, platform requirements | Extreme static geometry (e.g., Nanite) |

These categories overlap. A modern open world might use discrete LODs for props, impostors for trees, HLOD for distant city cells, and Nanite or a clustered hierarchy for hero architecture — all in the same frame.

## Under the hood: how meshes get simpler

Every LOD tool hides a mesh simplification algorithm. Luebke's survey organizes them along three useful axes: the underlying **mechanism**, how they treat **topology**, and whether they are **static, dynamic, or view-dependent**.

### Four basic mechanisms

Luebke says nearly every technique combines some of four polygon-elision mechanisms:

| Mechanism | How it works | Trade-offs |
| --- | --- | --- |
| **Sampling** | Points or voxels, then rebuild the surface | Organic shapes; complex; blurs sharp features |
| **Adaptive subdivision** | Subdivide a simple base mesh recursively | Keeps topology, suits terrain; base mesh is hard |
| **Decimation** | Remove vertices or faces, retriangulate the hole | Fast on flat redundancy; limited by topology |
| **Vertex merging** | Merge two or more vertices into one | Simple, general, drastic; placement decides quality |

In short: sampling and subdivision construct new geometry, while decimation and vertex merging remove existing geometry. The trade-off is how much topology and feature fidelity you are willing to give up.

The survey notes that researchers broadly converged on **vertex merging** as the underlying mechanism for many simplification systems, including progressive meshes, HDS, and quadric error metrics. In game production, **edge collapse** — a restricted, local form of vertex merging — is the workhorse. Unreal's automatic LOD documentation explicitly describes quadratic mesh simplification as merging two vertices of an edge, choosing the edge with the least visual impact and the best new vertex position, and repeating until the target triangle count is reached. The thesis uses meshoptimizer's edge-collapse simplifier.

### Topology: preserve it or change it?

A topology-preserving simplifier keeps the mesh's connectivity structure intact: a manifold mesh stays manifold, holes stay open, and separate parts stay separate. A topology-modifying algorithm allows non-manifold results — vertices from different surfaces can merge, holes can close, and separate objects can fuse.

- **Preserving topology** protects visual fidelity and is required when connectivity matters (for example, some simulation or modeling workflows). It also limits how far a model can be reduced: a high-genus object cannot collapse into a simple silhouette without changing topology.
- **Modifying topology** unlocks drastic simplification, handles messy real-world meshes that are not clean manifolds, and lets assemblies condense into single proxies. The cost is that features can vanish or pop unpredictably.
- **Topology-tolerant** algorithms ignore invalid regions instead of requiring a perfect mesh, which is practical for CAD and scanned data.

Luebke's advice is blunt: unless you are certain your models will always be valid manifolds, pick a topology-tolerant algorithm. His summary recommendations suggest simplification envelopes for geometrically accurate manifold work, QEM when you want speed and fidelity without manifold assumptions, and automatic vertex-merging schemes like HDS when drastic simplification of complex assemblies is the goal. The "best" choice depends on which column matters most.

The thesis shows what happens when connectivity assumptions meet real assets. Its simplifier only considers edge-connected neighbors when grouping and simplifying. On clean single-object scans like Suzanne or Buddha that works well. On `powerplant` and `sodahall`, which contain many disconnected components, separate parts cannot merge, simplification stalls, and the hierarchy ends up with many coarse root nodes — exactly the opposite of what you want in the distance. This is not a bug in one thesis; it is the classic limitation of connectivity-bound simplification, and a good reason to inspect auto-LOD output on architectural and mechanical assets.

### Static, dynamic, and view-dependent

Luebke separates these three by when geometry is extracted and how much view information it uses:

- **Static simplification** precomputes complete LODs offline. Decoupled from rendering, easiest to implement, and friendly to hardware. That is discrete LOD.
- **Dynamic simplification** builds a runtime data structure from which any desired level can be extracted — finer granularity than a few prebuilt levels, since each object can get exactly the detail its budget allows. It also supports progressive transmission (send a base mesh, then refinements).
- **View-dependent simplification** extends dynamic simplification with view criteria. A single object can span multiple levels: nearby parts denser than distant parts, silhouettes denser than interiors. This is the only workable option for very large or terrain-like objects where the camera is simultaneously close to one region and far from another. The price is runtime selection and extraction cost.

### Progressive meshes and Hoppe's refinement criteria

Hoppe's **progressive mesh** represents a mesh as a base mesh plus a sequence of **vertex splits** (the inverse of edge collapses). To refine for a view, the renderer decides which splits to apply based on three criteria:

1. **View frustum** — regions outside the view can stay coarse or be omitted.
2. **Surface orientation** — back-facing regions can be simplified more aggressively.
3. **Screen-space geometric error** — the estimated deviation projected onto the image plane must stay acceptable.

The 1997 paper emphasizes incremental refinement and coarsening that exploits **view coherence**: when the camera moves a little, only a small number of splits need to change. It supports frame-rate regulation (add more detail when there is time, less when there is not) and constructs **geomorphs** between any two selectively refined meshes to smooth transitions. On the graphics workstation of the time, Hoppe reported the refinement algorithm took **less than 15% of total frame time** for continuous motion. The survey also notes the limitation that progressive meshes assume manifold topology and therefore cannot close holes or merge disconnected objects.

### HDS: dynamic view-dependent simplification

Luebke's **Hierarchical Dynamic Simplification** takes a scene-wide approach. Vertices are clustered into a hierarchy; at runtime it maintains an **active list** of visible polygons and updates it incrementally as the camera moves, exploiting temporal coherence so only a few polygons change each frame. Clusters collapse when their volume occupies a small enough region of the screen, with silhouette preservation (normal cones) and a triangle budget controlling quality/performance.

The survey calls HDS among the simplest view-dependent algorithms to implement and notes that it is topology-tolerant, works automatically on large assemblies, and can merge objects without manual grouping. Its trade-off is lower fidelity than careful edge-collapse methods: aggressive vertex clustering can lose sharp features. That is the classic view-dependent deal — excellent spatial distribution of polygons, at the cost of runtime work and some geometric precision.

### Edge collapse and quadric error metrics

Edge collapse is simple to state: pick an edge, merge its two vertices into one, and remove the triangles that degenerate. The interesting part is **which edge to collapse** and **where to put the new vertex**.

The most influential answer is Garland and Heckbert's **Quadric Error Metric (QEM)**. Each vertex carries a symmetric 4×4 matrix (10 floats) representing the sum of squared distances to the planes of its neighboring triangles:

> For a vertex `v = [x, y, z, 1]ᵀ`, its quadric error is `Δ(v) = vᵀ Q v`. When collapsing an edge `(v1, v2)` into `v̄`, the merged quadric is simply `Q̄ = Q(v1) + Q(v2)`. Minimize `v̄ᵀ Q̄ v̄` to place the new vertex. If the matrix cannot be inverted, test `v1`, `v2`, and `(v1 + v2) / 2` and keep the cheapest.

The algorithm sorts candidate vertex pairs (edges, plus any vertices within a threshold distance `t`) in a priority queue by merge error, collapses the cheapest, updates neighboring quadrics, and repeats. Luebke's survey reports it was extraordinarily fast for its time — simplifying the 70,000-triangle Stanford Bunny to 100 triangles in 15 seconds — with high visual fidelity, and without requiring manifold topology. That last property lets it close holes and merge components for drastic simplification.

Its costs: the number of candidate pairs approaches O(n²) as `t` grows toward the size of the model, and choosing a good `t` is model-specific and hard to automate. Even with those caveats, the survey's 2001 verdict was that QEM offered "the best combination of efficiency, fidelity, and generality currently available" for traditional view-independent LODs, and its modern descendants (including meshoptimizer's simplifier, which the thesis says is QEM-based) power many engines today.

### Seams, attributes, and the limits of geometry-only simplification

Simplification collapses vertices, but a game mesh is more than positions. UV coordinates, normals, tangents, vertex colors, skin weights, blend shapes, and material boundaries all constrain what can merge without visible damage. Locking UV seams and chunk borders is usually necessary; otherwise textures stretch across collapsed regions and neighboring patches crack apart.

The thesis is honest about what its prototype skips: textures and UV interpolation are not implemented, and it notes that because `meshopt_simplify` here does not create new vertices, texture coordinates would degrade on coarser nodes even if textures were added. It also only supports OBJ, uses Blinn-Phong shading, and simplifies groups without knowledge of the original mesh or child nodes. Production LOD pipelines handle these details with attribute-aware simplification, carefully authored UVs, normal maps that carry fine detail, and validation on real materials. Smělý lists textures, a more aggressive simplification fallback (using an existing kd-tree to find nearby disconnected parts), node streaming, and an error threshold that adapts to resolution and field of view as future work.

### A simple runtime selector

If your engine only offers discrete LODs and you want error-driven selection, the mapping from world-space error to screen-space pixels is:

> `projectedErrorPixels ≈ worldError × screenHeight / (2 × distance × tan(fovY / 2))`

Pick the coarsest level whose projected error fits a pixel budget. Add **hysteresis** — a small deadband around each threshold — so tiny camera movements do not make the object flicker between levels.

```csharp
// Errors for LOD 0 (finest) .. LOD n (coarsest), in world units.
// worldError[0] is 0, and errors increase with the LOD index.
public static int SelectLod(
    float[] worldError, float distance, float fovYDegrees,
    int screenHeight, int currentLod, float budgetPixels = 2f, float hysteresis = 0.15f)
{
    float pixelsPerUnit = screenHeight /
        (2f * Mathf.Max(distance, 0.001f) * Mathf.Tan(0.5f * fovYDegrees * Mathf.Deg2Rad));

    // Walk from coarsest to finest and take the first level that fits.
    for (int lod = worldError.Length - 1; lod >= 0; lod--)
    {
        float errorPixels = worldError[lod] * pixelsPerUnit;

        // Require more evidence to go coarser; allow slightly earlier recovery.
        float limit = budgetPixels;
        if (lod > currentLod) limit *= 1f - hysteresis;
        else if (lod < currentLod) limit *= 1f + hysteresis;

        if (errorPixels <= limit)
            return lod;
    }
    return 0;
}
```

This is a teaching sketch: it ignores bounding-sphere extents (use the nearest point for conservative culling), orthographic cameras, and artists' deliberate silhouette choices. Most engine LOD systems use screen-height percentages or tuned per-level distances instead of explicit world-space error because hand-authored LODs do not ship with an error value.

The Vulkan thesis uses a related but simpler normalized test: `finalError = error / distanceToCamera²` against a global threshold. Squared distance approximates perspective scaling cheaply; it is not a strict pixel bound, and the thesis explicitly suggests scaling the threshold with viewport resolution and field of view as future work.

## View-dependent LOD on the GPU: meshlets and a Vulkan case study

Hoppe and Luebke were doing view-dependent selection on CPUs in the late 1990s. What changed is that GPUs can now evaluate thousands of tiny selection decisions in parallel **and** emit geometry from compute-like shaders. That is the idea behind modern meshlet pipelines, including Smělý's thesis.

### Meshlets: the unit of GPU-driven detail

A **meshlet** is a small cluster of triangles, typically dozens to a little over a hundred, stored so a GPU thread group can process it with good cache locality and little index bandwidth. Smělý cites NVIDIA's recommendation of up to **64 vertices and 126 triangles** per meshlet for mesh shaders. Within each meshlet, local vertex indices fit in one byte, while the shared vertex buffer keeps full 32-bit indices. This is the same direction as meshoptimizer's meshlet pipeline, which clusters meshes, optimizes layout, quantizes attributes, and compresses meshlet data.

Instead of one draw call per object or per LOD level, a renderer can treat the mesh as a hierarchy of meshlets, pick a frontier of meshlets per frame on the GPU, and let a task shader (or compute shader, depending on hardware and API) schedule mesh shader work.

### The thesis pipeline, step by step

Smělý's application, Lod-o-Matic, preprocesses an OBJ mesh into a serialized meshlet DAG and renders it with a Vulkan task-shader → mesh-shader → fragment-shader pipeline.

**Preprocessing — build a DAG of meshlets:**

1. **Normalize and cluster.** The mesh is uniformly rescaled into `[-1, 1]` so error thresholds are comparable across assets (and the configuration notes normalization must stay on for thresholds to be consistent). Triangles are grouped into meshlets by growing greedily from edge-adjacent neighbors, preferring triangles that add fewer vertices, already lie inside the node's bounding sphere, or enlarge that sphere the least. Growth stops at the triangle/vertex cap.
2. **Group and simplify.** Meshlets are grouped into small patches (by default a target of four nodes per group; at least eight nodes must remain to keep building). Neighboring nodes are ranked by shared boundary vertices divided by the neighbor's triangle count, which encourages tight, low-cost groups. Each group is simplified with meshoptimizer's edge-collapse simplifier while `meshopt_SimplifyLockBorder` prevents border vertices from moving.
3. **Regroup simplified output.** The simplified group is re-clustered into new meshlets. Because simplification can move work across group boundaries at the next level, children can depend on multiple parents — a DAG, not a tree. This is the batched multi-triangulation idea: locked edges keep each level crack-free, and borders are re-marked at each level.
4. **Record monotone errors.** The original meshlets have simplification error 0. A parent's error is the maximum of its children's errors plus the simplification error of the group, and its center is the group's average center. Error therefore increases monotonically toward the roots; roots get an infinite parent error so their nonexistent parent is never selected. Nodes need only their own center/error and their parent's center/error — no stored child pointers or traversal at runtime.
5. **Compress and cache.** Nodes are packed into a runtime struct with offsets, counts, bounding sphere, group center/error, and parent center/error. The whole hierarchy is serialized to disk so preprocessing happens once.

The grouping is greedy and bounded to keep node count reasonable: if simplification does not reduce a group's vertices enough (the thesis uses a factor of 0.7), no new node is created. That decision, plus edge-connectivity-only grouping, explains most of the prototype's later performance quirks.

**Runtime — the GPU picks and draws meshlets:**

1. The CPU frustum-culls each whole model by its bounding sphere, uploads per-model transforms, skips models whose hierarchy is not resident, binds the hierarchy descriptor set, and records a single `drawMeshTasksEXT` dispatch sized to the node count.
2. The **task shader** evaluates every node. Error culling uses the view-scaled error described above; frustum culling uses each node's bounding sphere to discard meshlets outside the camera frustum even when the model is visible. Because errors are monotone, no DAG traversal is needed: each node independently decides whether it belongs to the selected frontier.
3. Selected node indices go into the payload for the **mesh shader**, which reconstructs vertex positions and local triangle indices from the compressed buffers, transforms them, optionally backface-culls primitives, and emits geometry to the rasterizer.
4. The **fragment shader** shades with a simple Blinn–Phong model. (Debug coloring can show meshlets, which is how the thesis visualizes what the hierarchy is doing.)

The core selection logic is small enough to show directly. This is adapted from Listing 3.5 in the thesis, with names clarified:

```glsl
// Adapted from Smělý (2025), Listing 3.5. Returns true to cull the node.
float viewScaledError(vec3 center, float error)
{
    if (error == 0.0) return 0.0;
    vec3 centerInView = (VIEW_MATRIX * vec4(center, 1.0)).xyz;
    float d = length(centerInView);
    return error / (d * d);
}

bool cullByError(Node node)
{
    float parentError = viewScaledError(node.parentGroupCenter, node.parentGroupError);
    float error = viewScaledError(node.groupCenter, node.groupError);

    // If the parent is already good enough, draw the cheaper parent instead.
    // If this node is too coarse, a finer child will represent the region.
    return parentError <= THRESHOLD || error > THRESHOLD;
}
```

Equivalently: a node survives when its own view-scaled error is at or below the threshold but its parent's is above it. That is the chosen LOD frontier for that branch. At threshold 0 only original, zero-error meshlets survive. Increasing the single global threshold shifts the frontier coarser.

One subtlety worth noting: `finalError = error / d²` uses each node's own group center, not the distance to the nearest point on the meshlet. The thesis calls it an approximation and lists resolution/FOV-aware metrics and tighter error models as future work. Still, it is cheap, monotone-ish in practice, and good enough to halve frame time on average.

## What the Vulkan thesis actually measured

The thesis is valuable not just for its design but for its measurements and their caveats. Here is the setup and what came out of it.

### Setup

- **20 public meshes**, from `sibenik` at 80,125 triangles to `helicopter` at 23,454,800 triangles, including `massive-suzanne` (16,121,900), `ggm11` (15,373,900), `powerplant` (12,759,000), `crown` (4,868,920), `buddha` (1,087,300), and other scans and architectural scenes.
- **Hardware:** NVIDIA GeForce RTX 3070 Laptop, Intel Core i7-10870H at 2.20 GHz, 16 GB RAM, Windows 11, 1920×1080 fullscreen, release build with optimizations. A mobile workstation GPU, not exotic desktop hardware.
- **First measurement:** each mesh instanced in a 10×10 grid (100 copies), random camera positions in `[-20, 20]` per axis, 1000 frames per configuration. For `helicopter`, that grid contains roughly 2.3 billion triangles. Configurations included the plain vertex-shader pipeline, then the meshlet hierarchy with error thresholds 0, 0.000001, 0.00001, 0.0001, 0.001, 0.01, 0.1, and 1.
- **Second measurement:** single meshes, random cameras in `[-25, 25]`, 12 finer thresholds between 0 and 0.01, and per-node frustum culling disabled, isolating LOD selection behavior.
- **Quality metrics:** SSIM and FLIP compare rendered frames against both the full-detail vertex-shader baseline and the previous threshold (to approximate popping).

### Results

- **Zero threshold is overhead, not a win.** With `ErrorThreshold = 0`, every meshlet is drawn at maximum resolution, but task-shader selection still runs. The traditional vertex pipeline was faster on 11 of 20 meshes. On the meshes where the mesh-shader path won, per-meshlet culling (frustum and/or backface) was the likely reason it could skip work the vertex pipeline could not.
- **Raising the threshold reduces frame time until detail runs out.** Time drops as distant copies select coarser nodes, then flattens once even the coarsest root nodes satisfy the threshold. Past that point, more error threshold only adds distortion. The thesis notes the node build stops simplifying when reductions become too small, so root nodes are not as cheap as they ideally could be.
- **The sweet spot is around `0.000005`–`0.00001` for this setup.** In the finer second sweep, thresholds of `0.000005` and `0.00001` produced the largest spread of rendered node counts across camera distances — meaning LOD selection was actually adapting strongly to view — and the frame-time curve from the first sweep indicates roughly **half the frame time on average** at that setting, without major visual artifacts.
- **The visual cost grows with aggressiveness, and shiny surfaces reveal it first.** In the `massive-suzanne` example, an error threshold of `0.00001` approximately halved frame time with "practically nonexistent" difference in smooth shading. At `0.001`, frame time dropped to about one fifth, but on the very shiny part of the head a slight visual difference appeared. The colored-meshlet debug view showed large structural changes at both thresholds; smooth shading and specular highlights hid or exposed them differently.
- **SSIM and FLIP agreed surprisingly closely.** The thesis notes the two metrics produced symmetrical results and neither gave clearly additional information in these tests; absolute errors stayed very small on the plotted scales (reported around the `10⁻⁵` level in the error plots).
- **Disconnected meshes break the locality assumptions.** `powerplant` and `sodahall` were the clear underperformers. Because simplification only merges edge-connected neighbors, separate parts cannot condense into a few coarse roots, leaving too many root nodes in the distance. `powerplant` also had poor baseline performance at max detail, likely because simplified node packing was poor and processing near-empty nodes cost more than the mesh-shader path saved; coarser LODs recovered some of that.
- **Greedy clustering occasionally lowers node count in surprising ways.** At low thresholds, some meshes (for example `crown`) rendered *more* nodes than the zero-threshold baseline, because simplified meshlets sometimes packed fewer triangles per node, producing more nodes overall even though each was coarser. Number of nodes selected is tightly correlated with frame time in the plots.
- **Preprocessing time tracks vertex count with outliers.** Build time rose roughly with mesh size, with spikes on `helicopter` and `powerplant` where groups repeatedly failed to simplify and stayed open for retries. This is offline cost and was cached to disk, but it matters for content pipelines.

A compact reading of the thresholds:

| Error threshold | What happens | Trade-off observed |
| --- | --- | --- |
| `0` | Always max-detail meshlets; selection still runs | Slower than plain vertex pipeline on 11 of 20 meshes |
| `0.000005`–`0.00001` | Frontier adapts strongly to camera distance | Average frame time roughly halved; no major artifacts |
| Around `0.001` | Aggressive simplification; many views hit coarse roots | `massive-suzanne` example about 1/5 frame time; slight shine artifact |
| Higher, up to `1` | Threshold exceeds usable range; roots dominate | No meaningful further speedup; more visual error for nothing |

### What the study does not cover

The thesis is candid about its prototype's scope, which is important when translating conclusions into production:

- **Rendering fidelity:** OBJ only; no textures, UV interpolation, alpha testing, or PBR materials; Blinn–Phong only; no animated or skinned meshes. The author notes texture coordinates would degrade without vertex creation/re-interpolation.
- **Hardware and platform:** requires Vulkan task/mesh shaders; no fallback pipeline for GPUs without them; measured only on one Windows laptop.
- **Memory and streaming:** hierarchies serialize to disk but load whole; there is no runtime node streaming/unloading, no occlusion culling, and the CPU side is single-threaded. The author's future-work section sketches async node loading with coarse fallbacks.
- **Scene scope:** static meshes only, one global error threshold for the whole scene, no per-object importance, no runtime editing, and no scene-level HLOD.
- **Evaluation methodology:** random camera jumps and still-frame metrics (SSIM/FLIP); no capture of continuous motion popping in a real gameplay sequence, no comparison against engine LOD systems, no tests on low-end or mobile hardware.

### Why the thesis still matters

Because it shows both the ceiling and the floor of the idea. The ceiling: a relatively simple meshlet DAG, a GPU task shader, and one threshold cut average frame time by roughly half on a laptop GPU across a wide range of mesh sizes, even with a research-grade renderer. The floor: zero-threshold overhead, disconnected components, greedy early stopping, and the cost of building the hierarchy all show up clearly in the numbers. Those are the same issues production systems wrestle with, and the thesis's future-work list — per-object thresholds, shiny-object heuristics, resolution/FOV scaling, target-framerate feedback, aggressive topology-changing fallback simplification, async streaming, and a compute-shader fallback — reads like a to-do list for turning a research prototype into a shipping renderer.

It also sits cleanly in the lineage Luebke described: view-dependent simplification was known to give the best distribution of triangles, but earlier systems struggled with runtime cost and cracks. Moving selection onto the GPU with meshlets is the modern answer to that cost. Unreal's Nanite is the commercial-scale expression of the same broad idea: many small clusters, hierarchical LOD, streaming, and view-dependent selection — though Nanite uses its own compressed virtualized format and is not the same algorithm as the thesis prototype.

## LOD in real engines

Most teams should not implement a Vulkan task/mesh renderer to get LOD. Engines ship useful built-ins, and using them well is mostly about knowing which knob does what. Here is the practical map based on current official docs; check exact version details for your project.

### Unity 6.6: Mesh LOD vs. LOD Group

Unity offers two related systems with different trade-offs:

- **Mesh LOD** auto-generates LODs when a model is imported, stores every LOD in the original mesh's index buffer, and adds no extra GameObjects, components, or separate meshes. It has a smaller memory footprint and lower rendering overhead than LOD Group, and exposes parameters for implicit LOD transitions. It targets polygon reduction; Unity's docs explicitly say it does **not** optimize materials or draw calls. Smooth transitions use LOD cross-fading (configured through URP's LOD Cross Fade; for Mesh LOD the docs also enable GPU Resident Drawer).
- **LOD Group** is manually authored: each level is one or a set of renderers, and you assign a transition threshold as a **percentage of screen height**. It costs more memory and overhead, but gives explicit control and lets you reduce materials, submeshes, and renderers per level — which cuts draw calls too. `Fade Mode` supports `None`, `Cross Fade` (renders both LODs and blends), and `SpeedTree` vertex morphing; the last level can be a billboard.

**Rule of thumb:** Mesh LOD for cheap automatic triangle reduction with minimal setup; LOD Group when you need material/submesh reduction, hand-tuned silhouettes, billboards, or explicit per-level control. Remember that cross-fading renders both levels during the overlap.

### Unreal Engine 5: automatic LOD and LOD groups

Unreal's automatic LOD generation simplifies static meshes using **quadratic mesh simplification** via edge collapse. It evaluates candidate edges by visual impact, collapses the cheapest, chooses the best position for the merged vertex, and repeats until it reaches the requested triangle percentage. The docs walk through LOD Group presets for asset categories such as `LevelArchitecture`, `SmallProp`, `LargeProp`, `Deco`, `Vista`, `Foliage`, and `HighDetail`, with settings like `LODPercentTriangles` (the walkthrough's default example uses four LODs and 50% triangles per step), screen-size thresholds, and automatic LOD distance computation from error.

This is a strong default for large libraries of static props. As with any auto-simplifier, inspect important assets: thin geometry, disconnected parts, hard-surface details, and shiny materials are where automatic collapse shows its seams. It is an offline authoring/build step, not a per-frame runtime system.

### Godot 4: mesh LOD and manual HLOD

Godot's mesh LOD is generated automatically on import for glTF, `.blend`, Collada, and FBX scenes using **meshoptimizer**. OBJ files need to be imported as scenes (choose *Import As → Scene*) before mesh LOD applies.

- The project setting `mesh_lod_threshold` is the allowed screen-space error in **pixels**, defaulting to `1` pixel as a perceptually lossless starting point. The metric accounts for camera field of view and viewport resolution, so thresholds need less manual retuning per camera. The per-viewport **LOD Bias** lets you favor detail (>1) or performance (<1).
- LOD selection uses the point on the node's AABB closest to the camera. For nodes that draw many meshes at once — MultiMesh, CPUParticles, GPUParticles — all instances are drawn at the same LOD level, so a large MultiMesh field may need to be split into separate nodes or supplemented with impostors.
- HLOD is manual: use **visibility ranges** to switch between detailed objects and a baked parent proxy, turn the proxy off when near, and so on. Godot's docs note automatic mesh LOD can cause issues, especially with skinned meshes, so per-asset overrides and testing matter.

### Nanite: virtualized geometry, not magic

Unreal's **Nanite** is the most visible production example of GPU-driven, view-dependent LOD. It stores meshes in an internal compressed format as hierarchical clusters of triangle groups, swaps clusters at varying LOD based on the camera view, stitches clusters so the same object stays crack-free, and streams geometry on demand. Static Nanite meshes need no explicit LOD setup: detail scales with screen resolution, and the system can render film-quality source geometry and very large triangle counts without traditional per-object draw calls.

Its constraints are just as important:

- **Platform and pipeline:** supported on DirectX 12 with Shader Model 6 on supported desktop/console hardware; not available everywhere.
- **Materials:** opaque and masked materials; translucency, complex material effects, and certain deformation/world-position-offset use cases are restricted. Morph targets are not supported.
- **Rendering features:** limitations around MSAA, forward rendering, and VR; and like any geometry system it is still bounded by instance counts, triangles per mesh, material complexity, and output resolution.
- **Not a world-LOD replacement:** trees and foliage (masked, animated, wind), crowds, huge open-world streaming, and fallback platforms still need impostors, HLOD, and conventional LODs. Nanite reduces the pain of dense static meshes; it does not delete the concept of LOD from your project.

## Choosing a strategy

Match the technique to the shape of the problem. A starting map:

| Scenario | First thing to try | Why / what to watch |
| --- | --- | --- |
| Hand-authored hero prop, close camera range | LOD Group / discrete LODs with screen-height thresholds; cross-fade only where needed | Art control over silhouettes and materials; watch popping and cross-fade double cost |
| Large organic scan, statue, single huge mesh | Engine mesh LOD at first; then continuous/view-dependent clusters or Nanite where supported | Whole-object switching wastes detail; auto-LOD may need seam/silhouette checks |
| Open world, city, many buildings and props | HLOD baked cells + per-object LODs + streaming + occlusion culling | Draw calls and CPU matter as much as triangles; watch cluster transitions |
| Foliage, trees, crowds, particles | Impostors/billboards + coarse mesh LODs + cross-fade; multi-mesh/instancing | Alpha-test overdraw and animation cost dominate; angle limits of impostors |
| Mobile / low-end GPUs | Two or three discrete LODs, roughly halving triangles per step, silhouette-first, normal maps carry fine detail | Avoid micro-triangles and excess memory; test on device; auto-LOD may need manual cleanup |
| Skinned characters | Engine character LODs, fewer bones/blendshapes, lower update rates at distance; test auto-generated LODs carefully | Simplification can wreck skin weights, hands, face; animation LOD matters more than geometry alone |
| Terrain | Chunked view-dependent LOD (quadtree/clipmaps) with skirts, stitching, or geomorphing | Near and far regions share one object; cracks are the classic failure |
| Simple props or fixed-camera static scene | Maybe none — culling, batching, instancing, lightmap/static batching first | LOD adds memory, authoring, and build cost for little gain |

Two practical notes from mobile/console guidance (Android Developers' geometry guide, incorporating Arm's material):

- **Roughly 50% triangle reduction per LOD** with consistent ratios is a reasonable starting point, but prioritize silhouette and remove flat/interior triangles first. Micro-triangles smaller than about 1–10 pixels are the main geometry waste; textures and normal maps should carry fine surface detail.
- **LOD has costs too:** CPU for selection, memory/VRAM for extra levels, larger files, and authoring/verification time. The Android guide explicitly says not to bother for very simple objects, or when the camera and objects never move.

And remember the non-geometry knobs: mipmaps and texture LOD bias, shader LOD/variants, animation update rates, simplified collision/physics proxies, audio attenuation/LOD, and HLOD. A frame saved by a cheaper shader is just as real as one saved by fewer triangles.

## A practical LOD checklist

If you take one page from this post, make it this one.

### Profile before choosing

- **Find the bottleneck.** Is the frame limited by vertices, rasterization/overdraw, draw calls, pixel shading, or CPU simulation? Mesh LOD mostly targets vertex/primitive/memory cost; it will not fix a draw-call or fragment-bound frame by itself.
- **Prefer engine tools before custom renderers.** Try Mesh LOD/LOD Group, automatic static-mesh LOD, Godot's mesh LOD, or Nanite where appropriate. Build a custom task/mesh-shader pipeline only when the built-ins demonstrably cannot meet the requirement.
- **Use inclusive timings.** Compare vertex-shader and LOD paths including task-shader selection overhead, like the thesis did. A zero-threshold LOD system can be slower than no LOD at all.

### Author and generate

- **Choose screen-space thresholds, not only meters.** Resolution, field of view, and aspect ratio change how large an object appears. Prefer engine thresholds based on screen size/pixels where available, and scale custom error thresholds for resolution/FOV.
- **Protect seams and borders.** Lock chunk boundaries (as batched multi-triangulation does) or use engine stitching; respect UV seams, hard-normal splits, material boundaries, and skin-weight discontinuities. Check coarser levels under high-contrast lighting and specular highlights — the thesis's shiny head is the classic tell.
- **Test disconnected and multi-part assets.** Edge-connectivity simplifiers cannot merge separate components. For architectural kits, vehicles, and modular props, split/merge components deliberately or author/HLOD the far proxy yourself.
- **Decide what can disappear.** Small silhouette details, interior geometry, hidden faces, and back-facing shells go first; characters may need hands, hair cards, or accessories handled with separate meshes or rules. Do not rely on auto-generated LODs for gameplay-critical shapes without review.
- **Budget the memory and preprocessing.** Extra LODs, compressed meshlets, and baked proxies cost VRAM/disk and build time. Cache preprocessing; load/unload by distance or cell; do not rebuild hierarchies at runtime unless the object deforms.
- **Use around 50% triangle steps as a starting point for discrete LODs**, then stop where silhouette breaks. More levels are not automatically better if memory or draw-call overhead grows faster than the savings.

### Select at runtime

- **Add hysteresis.** Put a deadband or transition width around thresholds so micro camera movement does not flicker between levels. Unity's fade transition width and custom deadbands both address this.
- **Cross-fade sparingly.** Blending looks good but renders both levels; reserve it for important transitions or assets where popping is noticeable. Geomorphing/vertex animation avoids double rendering when supported.
- **Prefer finer granularity when whole-object popping is visible.** Smaller clusters, staged LODs, or view-dependent meshlet selection can make changes subpixel; evenly coarse jumps are easier to see than many small ones.
- **Scale quality by importance and frame budget.** Hero objects, gameplay targets, and very shiny surfaces can use stricter thresholds; background props can use looser ones. If your renderer supports it, trade error threshold against a target frame time, as the thesis proposes in future work. Keep collision, hitboxes, sockets, and navmesh on full-fidelity logic.
- **Watch shadows, reflections, and secondary passes.** Shadow casters and reflection captures may need their own LOD policy; missing shadow detail or shimmering reflections can reveal a cheap geometry path even when the main view looks fine. Check occlusion culling interactions too — coarse clusters should not pop when occluders change.

### Validate

- **Review in motion at target resolution and FOV.** Compare fly-arounds, close-ups, fast turns, and representative gameplay angles. Threshold sweeps are easier to judge if you log which LOD/cluster frontier is active.
- **Use image metrics as regression aids, not truth.** SSIM and FLIP were nearly redundant in the thesis, and both are aggregate measures that can miss localized specular or silhouette pops. Pair them with human review and frame-time captures (average and 1% lows).
- **Test the minimum spec and fallback path.** If you use task/mesh shaders, verify behavior when unsupported (or provide compute/indirect or classic LOD fallback). On mobile, watch tile-GPU sensitivity to micro-triangles and overdraw.
- **Know when to do nothing.** If an object is already cheap, the scene is static, or the frame is bottlenecked elsewhere, skip LOD and spend the effort on the real bottleneck.

## Common myths

- **"LOD is just distance."** It is about screen-space contribution and importance. A huge object far away can still cover many pixels; a tiny object nearby may cover few. Resolution, FOV, occlusion, and material cost all shift the right threshold.
- **"Automatic LOD is set-and-forget."** Automatic generation saves enormous time, but it does not know your silhouette priorities, UV seams, or disconnected parts. Review hero assets; use your eyes and a debug view.
- **"Nanite solves LOD."** Nanite solves dense static opaque/masked geometry on supported hardware. It does not replace HLOD, impostors, animation LOD, platform fallbacks, or material-diversity budgets.
- **"Half the triangles means half the frame time."** Only when geometry processing was the bottleneck. The thesis shows selection overhead at zero threshold, saturation once roots dominate, and outlier meshes where poor node packing erased the expected win.

## Final thoughts

LOD is an exercise in spending attention: geometry goes where it changes the image. Luebke's 2001 survey mapped the algorithm space and noted that researchers were converging on vertex merging and hierarchical, view-dependent structures as a general framework. Hoppe and Luebke showed that view-dependent selection could work in real time, with care for coherence and transition quality. Smělý's 2025 thesis carries that lineage onto modern GPUs: a meshlet DAG built offline, a task shader selecting a crack-free frontier with a view-scaled error metric, and mesh shaders drawing only what survived. The reward was roughly half the frame time on average across 20 meshes up to 23 million triangles — and the bookkeeping was just as instructive: disconnected assets, greedy stopping, zero-threshold overhead, and missing textures/streaming are exactly where a prototype meets production.

Most of us will never need to write that renderer. We will use an engine's Mesh LOD, LOD Group, visibility ranges, automatic LOD, or Nanite; tune a handful of thresholds; fix a few seams; and test in motion. That is fine. The principles are the same at every scale: generate offline if you can, select by screen-space impact, protect boundaries, hide transitions only when needed, budget memory, and measure the real bottleneck.

Render the triangles that change pixels. Skip the ones that do not.

---

*Sources and further reading*

1. **Richard Smělý — [GPU-Driven LOD Rendering in Vulkan](https://dcgi.fel.cvut.cz/wp-content/wpallimport-dist/theses/pdf/theses-2025-smelyric-thesis.pdf)** (Master's thesis, Czech Technical University in Prague, May 2025). The primary source for this post: LOD taxonomy, meshlet hierarchy construction, Vulkan task/mesh shader implementation, benchmarks, limitations, and future work. The implementation is published as [Lod-o-Matic](https://gitlab.fel.cvut.cz/smelyric/lod-o-matic).
2. **David P. Luebke — [A Developer's Survey of Polygonal Simplification Algorithms](http://mesh.brown.edu/en193s08-2003/refs/luebke-uv99.pdf)** (IEEE Computer Graphics and Applications, 2001; [DOI](https://doi.org/10.1109/38.920624)). The primary survey: categories, trade-offs, QEM, HDS, progressive meshes, and practical recommendations.
3. **David P. Luebke — [View-Dependent Simplification of Arbitrary Polygonal Environments](http://www.luebke.us/publications/pdf/dissertation.pdf)** (PhD dissertation, University of North Carolina at Chapel Hill, 1998). The full treatment of Hierarchical Dynamic Simplification (HDS).
4. **Hugues Hoppe — [View-Dependent Refinement of Progressive Meshes](https://hhoppe.com/vdrpm.pdf)** (SIGGRAPH 1997; [DOI](https://doi.org/10.1145/258734.258843)). Progressive meshes, screen-space/error refinement criteria, view coherence, frame-rate regulation, and geomorphs.
5. **Michael Garland and Paul S. Heckbert — [Surface Simplification Using Quadric Error Metrics](https://www.cs.cmu.edu/~garland/Papers/quadrics.pdf)** (SIGGRAPH 1997; [DOI](https://doi.org/10.1145/258734.258849)). The original QEM paper.
6. **David P. Luebke and Carl Erikson — [View-Dependent Simplification of Arbitrary Polygonal Environments](https://doi.org/10.1145/258734.258847)** (SIGGRAPH 1997). The original HDS paper.
7. **Unity Technologies — [Introduction to level of detail (LOD)](https://docs.unity.com/en-us/engine/6000.6/manual/analysis/graphics-performance-profiling/lod/level-of-detail)**, **[LOD Group](https://docs.unity.com/en-us/engine/6000.6/manual/analysis/graphics-performance-profiling/lod/lod-group)**, and **[Introduction to Mesh LOD](https://docs.unity.com/en-us/engine/6000.6/manual/analysis/graphics-performance-profiling/lod/mesh-lod/mesh-lod-introduction)** (Unity 6.6 Manual). Comparison of Mesh LOD vs. LOD Group, screen-height thresholds, and cross-fading.
8. **Epic Games — [Static Mesh Automatic LOD Generation in Unreal Engine](https://dev.epicgames.com/documentation/en-us/unreal-engine/static-mesh-automatic-lod-generation-in-unreal-engine)** (Unreal Engine 5 documentation). Quadratic edge-collapse simplification, LOD presets, and distance/triangle settings.
9. **Epic Games — [Nanite Virtualized Geometry in Unreal Engine](https://dev.epicgames.com/documentation/en-us/unreal-engine/nanite-virtualized-geometry-in-unreal-engine)** (Unreal Engine 5 documentation). Cluster hierarchy, virtualized geometry, supported features, and limitations.
10. **Godot Engine documentation — [Mesh level of detail (LOD)](https://docs.godotengine.org/en/stable/tutorials/3d/mesh_lod.html)** and **[Visibility ranges (HLOD)](https://docs.godotengine.org/en/stable/tutorials/3d/visibility_ranges.html)**. Import-time mesh LOD via meshoptimizer, pixel error thresholds, LOD bias, MultiMesh behavior, and manual HLOD.
11. **Android Developers — [Optimize geometry for 3D games](https://developer.android.com/games/optimize/geometry)**. Geometry guidance for mobile, including LOD step sizes, micro-triangles, and when LOD is not worth it (portions based on Arm Limited's work).
12. **Arseny Kapoulkine — [meshoptimizer](https://meshoptimizer.org/)** ([source code on GitHub](https://github.com/zeux/meshoptimizer)). Open-source mesh optimization, meshlet clustering, simplification, and compression library used by Smělý's renderer and Godot's import pipeline.
13. **Christoph Kubisch — [Introduction to Turing Mesh Shaders](https://developer.nvidia.com/blog/introduction-turing-mesh-shaders/)** (NVIDIA Developer Blog). Background on the mesh-shader pipeline and meshlet sizing guidance cited in the thesis.
14. **Khronos Group — [Mesh Shading for Vulkan](https://www.khronos.org/blog/mesh-shading-for-vulkan)**. Overview of the Vulkan task/mesh shader pipeline used by the thesis application.
