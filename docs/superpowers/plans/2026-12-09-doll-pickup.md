# Doll pickup

Implement David's seven-step request in this chat: replace the rendered crystal
with his Gemini-generated doll, keeping the crystal fallback, glint and burst.

1. Inspect and privately stage `geometry_0` (28,162 source triangles). Register
   `doll` in both kit lists, bake at 0.45 m **height**, 980 target triangles,
   256 px texture, whole-mesh simplification and SOFT styling. Credit David.
   `length` measures horizontal size, so use the existing `height` option.
   David reviewed the initial 800-triangle preview: size good, more polygons
   requested. The revised bake has 978 triangles and the same dimensions.
2. Test loading success, rejection, missing item, disposal before resolution,
   collection and per-frame movement using real Babylon thin instances with
   only the asynchronous loader mocked. Implement with `loadKit` and
   `InstanceSet`, whose poser writes `instanceMatrix` each frame. Include the
   doll's triangles in stats. Preserve existing sparkle shaders.
3. Verify the baked size and triangle tables, the total pickup budget below
   160,000 bytes, every item below 1,000 triangles, and interior budget tests.
   Run ci:fast during development, then ci before pushing. Start the viewer at
   localhost:5173/?kit=doll and notify David. Review the diff, push a branch,
   open a ready PR, wait for ci and visual, then merge.

Review focus: late asynchronous completion must not resurrect disposed views;
missing models must retain crystals; collection must hide dolls; matrices must
animate without changing pickup identity; budget statistics must count models.
