# Gallerify

A gallery layout builder with interactive 2D and 3D previews. Built with React,
TypeScript, Vite, Zustand, Pixi.js, and React Three Fiber. Better Auth provides
Google and email/password accounts through a Node.js backend and SQLite.
See [user accounts](docs/accounts.md) for Google setup and production hosting.

## Local development

Use Node.js 24 (`.node-version`) and Yarn Classic 1.22.22 (`packageManager` in
`package.json`). Activate Node with your version manager and ensure both `node`
and `yarn` are on `PATH`. If Yarn is missing, run `npm install --global yarn@1.22.22`.
The worktree scripts can also find an already-installed mise Node 24 when an
agent shell has no `node` on `PATH`.

On Linux/WSL, from a development worktree:

```bash
scripts/worktree-dev/bootstrap-worktree.sh
scripts/worktree-dev/gallerify-worktree-dev up
scripts/worktree-dev/gallerify-worktree-dev status
```

Bootstrap installs the locked dependencies, creates `.env.local` from
`.env.example` if missing, and assigns a local port. It does not start the app.
`up` starts Vite and the auth backend in one process and prints this worktree's
URL. Accounts persist locally; Google sign-in needs OAuth client credentials.

```bash
yarn dev:logs    # Last 80 log lines
yarn dev:down    # Stop only this worktree's managed server
yarn dev:up      # Start again at the same URL
```

`yarn dev:setup` is an alias for bootstrap. `yarn dev:status` prints the managed
server status and URL. Read [the worktree guide](scripts/worktree-dev/README.md)
for isolation, env handling, troubleshooting, and cleanup, and
[AGENTS.md](AGENTS.md) for agent instructions.

For a simple foreground server on any platform, run `yarn install --frozen-lockfile`
then `yarn dev`. This uses Vite's default port and is stopped with Ctrl+C; it is
independent of the worktree launcher and does not load `.env.worktree`.

## Validation

```bash
yarn lint
yarn build
yarn test:auth      # Accounts, sessions, OAuth setup, and security checks
yarn test:worktree  # Linux/WSL lifecycle integration checks
```

For UI changes, also check layout generation, 2D/3D switching, wall selection,
texture changes, and responsive layouts in a browser. The 3D preview requires
WebGL. The app loads fonts from Google Fonts and wall/floor textures from the
public Cloudflare R2 bucket, so those assets require network access.

## Your artwork

Open a saved gallery and choose **Art** to upload JPEG, PNG, or WebP images.
Uploads are private to your account and can be reused across your galleries.
Each image can be up to 20 MB and 40 megapixels; the library allows 500 MB,
including the original and generated display images. A gallery can contain
up to 200 wall placements, plus artwork mounted on display furniture.

Click an artwork thumbnail, then click a wall face to hang it. On desktop you
can also drag the thumbnail onto a wall. The **Wall** and **Wall face** selectors
provide an alternative to aiming in 3D. Select a placed artwork to adjust its
physical size, position along the wall, and center height. Proportions stay fixed;
adjacent wall segments form one hanging surface, and joining walls block positions
that would clip through them.

Use **Save artwork details** for the library title, description, medium, year,
and optional original dimensions. These library details are saved separately
from the gallery arrangement. The gallery's **Save** button and minute autosave
preserve its placements. Removing a placement keeps its image in the library;
deleting an image requires removing and saving every gallery that uses it first.
Changing presets or generating a new layout asks before returning placed works
to the library.

In **Play**, click a painting or choose it from **Inspect artwork** to open a
neutral, zoomable image with its details. Walking pauses during inspection.
Escape closes the artwork and leaves the walk open.

See [artwork storage and API](docs/artwork.md) for private storage setup,
document coordinates, media versions, and tests.

## Gallery presets

The canvas opens with **The Salon**, one of 20 hand-authored layouts. Browse Small,
Medium, Large, or Grand to choose plans from 6 × 6 m to 30 × 24 m. Each card shows
the actual floor plan, dimensions, area, and a short description. Selecting a plan
loads it immediately in either preview mode and resets wall selections and finishes.

The random generator remains available beside the canvas. Dimension sliders set up
the next generated layout; the current plan stays intact until **Generate a layout**
is clicked. Choose any preset again to restore its original walls and finishes.

Preset definitions live in `src/presets/galleryPresets.ts`. Their wall coordinates
use grid modules of `stepSize` meters. Thumbnails and previews share the same layout
builder, including the centered entrance. Run `yarn test:presets` to check all 20
plans for distinct geometry, bounds, entrances, reachability, and fresh copies.

## Walk through your gallery

Click **Play** beside the preview title in either 2D or 3D. The gallery opens in a
full-window view at eye level, starting just inside the entrance and facing inward.
The current layout and wall/floor finishes carry into the walk.

- **WASD / arrow keys** move; **Q / E** turn. Drag the view to look around, or choose
  **Enable mouse look** for free mouse movement. **Esc** releases the captured mouse;
  outside mouse capture, **Esc** or **Exit** returns to the editor.
- On touch screens, hold the direction buttons to move and drag the scene to look.
- Walls block movement, and the floor boundary keeps you inside the gallery.
- **Back to entrance** resets your position and view. Each new Play starts there too.

Generated layouts start at the front of the gallery, using a clear spot beside any
central partition. Walking does not edit the layout or change wall selections.
Run `yarn test:walking` for entrance and collision checks.

## Project layout

| Area                             | Location                              |
| -------------------------------- | ------------------------------------- |
| App shell and styling            | `src/App.tsx`, `src/theme-config.css` |
| UI and renderers                 | `src/components/`                     |
| Gallery state and actions        | `src/store/store.ts`                  |
| Layout generation                | `src/compute/`                        |
| Geometry, textures, shared types | `src/utils/`                          |
| Artwork, branding, textures      | `src/assets/`                         |
| Local development tooling        | `scripts/worktree-dev/`               |
| Authentication backend           | `server/`                             |
| Account UI and auth client       | `src/components/Account/`, `src/lib/auth-client.ts` |

Original palette reference: [Realtime Colors](https://www.realtimecolors.com/?colors=081609-f8fcf8-302c77-d6f0d7-b64943&fonts=Poppins-Poppins).

## Asset storage

The app loads all 16 wall and floor textures from the `gallerify` Cloudflare R2
bucket. Texture images are excluded from Git; generation provenance remains in
`src/assets/textures/`. Set the optional `VITE_ASSET_BASE_URL` at build time to use
a custom asset domain. See [asset storage](docs/storage.md) for URLs, browser
access, upload conventions, and production delivery setup.

## Build an exhibition

Open a saved gallery. Upload images in **Art** or bring a sculpture into **Studio tools → Decor → My models**.

- **Generate** lets you select up to 200 works and preview a Minimalist, Classical
  salon or Contemporary exhibition. It scores existing floor plans by size and
  tries larger plans when works do not fit. It respects artwork dimensions and
  reports skipped works. Applying the preview replaces the draft as one undoable
  edit. It creates a five-second stop per work and puts a landscape-friendly
  image first as the default cover. Use **Export** to capture your own cover.
- **Story** sets the artist credit, signature, entrance text, typography and initial
  label visibility. Apply the exhibition text, then select a room on the map and
  save a name, description and quotation. Room chapters use a point inside the
  room, like floor finishes. Check them after moving partitions. Plaques, text
  and landscape panels adapt to available wall space. Long text can be abbreviated
  on the wall. The visitor guide and artwork inspection retain the full text.
- **Interiors** lets you preview [room finishes, rugs and glazed roof openings](#interiors)
  before applying them. Each change supports Undo and Redo.
- **Decor** offers 23 built-in models across Essentials, Lounge, Display, Fireside and Garden & art.
  Choose a model, drag to orbit its preview, then tap the map or enter coordinates
  from the top left. **In gallery** shows the draft in the selected room. Set a
  finish, rotate to any degree and adjust lift or glow. Scale most pieces from
  20% to 400% where space permits. Columns and lamps keep their original size.
  Use **Place** to add it. Select a saved piece on the plan or in the menu,
  then **Apply changes** to edit it or **Add another** to start a separate copy.
  The gallery can hold 80 objects and 64 chapters. The ceiling, landscape panels,
  doorway trim and soundscape apply across the exhibition. Skylights appear on
  the top floor. Add door openings in **Floor plan** for frames or arches.
  Visitors start the locally synthesized sound themselves.
- **Decor → Display** offers an easel, display panel and glass case. The pedestal
  is under **Essentials**. Choose **Display artwork** to mount a library image
  with its proportions intact. Visitors can inspect these works and share direct
  links just like wall art. Use **Tour** to include display artwork in a guided
  visit. Cases and pedestals can also show a 3D model.
- **Decor → My models** imports a static GLB or glTF 2.0 model into your private
  account library. For glTF, select the JSON document, buffers and PNG or JPEG
  textures together. Use embedded resources for GLB. The limit is 20 MiB after
  bundling and 500 MiB per library. The longest side starts at 1 m for standalone
  pieces and 52 cm for mounted pieces. Publishing shares the complete model files
  used in that exhibition, including their embedded metadata.
- **Arrange** selects multiple objects on the map or in the list. Align edges or
  centers, space objects evenly, or move, rotate and scale a set. Tap empty plan
  space to move the selection. Green guides indicate a center match. **Group**
  keeps the pieces together for later moves. **Duplicate** makes independent
  copies that reuse the same media. Apply or undo a whole arrangement in one step.

Use **Share** to publish a gallery containing wall art, display art or imported
models. For a sculpture-only show, use **Export** to set a custom cover. In Play, click a clear floor spot or the map to walk
there. Green areas mark visited rooms for the current walk. Orange dots lead to
artworks. Choose **Inspect artwork** and **Take me there** to face a work. A
published artwork's **Copy artwork link** opens that placement directly, including
upstairs. If the placement is removed on republish, the link opens the collection
with a notice. Unpublishing also disables artwork links.

Draft schema version 5 adds optional exhibition settings and gold frames. Existing
drafts migrate on read. Published snapshots keep their original data until the
artist republishes. Run `yarn test:auth` for the document and navigation checks
and `yarn test:experience:browser` for generation, editing and a logged-out visit.

## Light, curate and arrange

- **Studio tools → Lamps** adds tripod lamps, arc lamps, garden lanterns, uplights,
  globe pendants, halo chandeliers, linear pendants and track spots. Use the same
  placement and copy controls as Decor. Each lamp has a switch, finish, light
  color, brightness and range. The floor switch changes all its lamps in one
  undoable edit. Choose **In gallery** to see how the lamps work together.
  For track spots and uplights, adjust the beam angle, direction and tilt or use
  **Aim on plan** and tap a target at the typical artwork center height of 1.5 m.
  A dotted line indicates that the target is beyond the current range.
  Place up to 12 lamps across the gallery, included in the 80 objects. Ceiling
  fixtures can hang above seating. Keep them clear of walls, other fixtures,
  tall objects, stairwells and courtyards. Open galleries use the same mounting
  height as enclosed rooms. Adjust **Drop** to lengthen a hanging fixture while
  keeping 1.95 m of headroom. **Cast shadows** lets solid walls and objects block
  the lamp's direct light. Turn it off per lamp to reduce graphics load.
- **Studio tools → Lighting** previews a floor in 3D. Choose Day or Night, adjust the
  direction, elevation and strength of the sun or moon, and toggle soft shadows.
  Choose a room on the map or in the list to adjust brightness and color temperature.
  Choose a work in that room to set its spotlight power and beam angle. Zero power
  removes the spotlight. Standard quality renders the first four artwork spots and High
  renders the first eight. **Apply lighting** saves the preview as one undoable edit.
  **Save preset** stores the current lighting, lamp settings and artwork spots.
  Each gallery can keep 12 named presets. Select one, choose **Preview preset**,
  then apply it. Visitors see the applied lights and have no access to the presets.
  Apply before changing floors or tabs. The existing Floor plan mood controls
  still set ambient light across the whole exhibition.
- **Studio tools → Generate** offers selection order, color or theme. Color analyzes
  thumbnail pixels locally. Theme looks for English subject words in the title,
  description and medium, then falls back to the medium. Color and theme create
  up to nine connected rooms with chapters, accent walls and room lighting.
  Choose **Furnish rooms** and set **Room style**. Classic uses benches, plants
  and sculpture. Try Lounge for seating under a chandelier, Reading room for
  chairs and arc lamps, or Sculpture hall for art with track spots. The generator
  checks the entrance, circulation and a centered view of each frame as it places
  objects. The preview lists works that cannot fit at their current dimensions.
  Review the proposal before replacing a draft.
- In a saved gallery, choose **Edit in 3D**. Drag an artwork onto a wall or drag
  furniture across the floor. Choose a work in the list for a front view, or
  click it and choose **Face artwork**. Drag a blue corner to resize the frame
  and picture together. Snap uses a 5 cm grid, nearby centers and frame edges.
  Hold Shift for fine adjustments or turn off Snap on touch screens. Escape cancels
  a drag. A successful drop creates one undo step and updates linked tour stops.
  The point you grab stays under the pointer as you turn a corner. Overlapping
  frames are allowed in 3D and the wall editor. The moved work sits on top.
  Use **Pick underneath** in the art inspector or **Pick artwork** in Wall view
  to edit a covered work. **Focus artwork** brings it forward in 3D.
  A drop beyond the wall keeps the last supported position. Furniture slides
  along obstacles and still needs a clear visitor route.
- Double-click an artwork or object to approach it. Drag the background to
  orbit the selection in perspective, scroll to zoom toward the cursor, or
  pause near the edge during a drag to pan. Move inward to stop panning.
- **Alt-drag** a piece to copy it in 3D, including any grouped furniture.
  This also works for artwork in **Wall view**. In 3D, **Actions** lets you
  copy or paste a frame and mount, replace a model in place, or repeat a
  decorating edit. Try **Shift+R** after copying to make a row with equal gaps.
  Repeat also works on compatible selections in Wall view and Arrange. Each
  application is undoable. Frame and repeat settings last for the editing session.
- **Floor plan** keeps artwork on a moving wall and preserves its fractional
  position along a resized wall. Height and frame size stay the same where
  space permits. Confirm before reducing a work to fit or returning a work
  without support to the library. Splitting or merging walls keeps the works
  in place and updates tour links.
- Open **Studio tools → Health check** or **Share → Check gallery health**.
  Select a finding to jump to the piece, floor, layer, panorama or tour stop.
  The check uses visitor routes and sightlines and checks availability of
  image variants and model files. Use **Check again** after a connection problem.
  Off-center views and overlaps are suggestions. The check never edits the layout.
- **Play → Cinema** hides idle controls by default. Move the mouse, tap the
  three dots or press H to bring them back. Turn off Cinema to pin the controls.
  Tours show captions during stops. Reduced motion skips the eased transitions.
  Fullscreen appears in browsers that support it.

Run `yarn test:advanced:browser` with Chromium available to exercise both new
generation modes, lighting, dragging, saving and desktop and mobile visits in an
isolated test gallery.

Run `yarn test:lamps:browser` to check model previews, independent lamp controls,
placement, saving, the published snapshot and lighting in Play. Run
`yarn test:design:browser` for model imports, display artwork, group editing,
lighting presets, shadow maps and a signed-out visit.

## Custom architecture

Open **Studio tools → Architecture** and choose a floor. The orange outline
previews your edit. Coordinates are in meters from the upper left of the plan.
Tap the map to position a feature and use the fields for precise measurements.

- **Curved wall** creates a freestanding circular divider. Set the center, radius,
  height, thickness and finish. The start angle runs clockwise from the right
  and sweep controls the length of the arc. Use straight solid walls for artwork.
- **Window** cuts an opening into a straight wall. Pick the wall and measure
  from the white dot. Set the offset, width, sill and height. Leave at least
  10 cm of solid wall around the window. The glass blocks walking. The older
  **Decor → Landscape panels** option adds a decorative image to a free wall.
- **Courtyard** cuts the ceiling above a walkable lawn or limestone terrace.
  The surrounding roof uses plaster when the ceiling setting is Open.
  Courtyards require the top floor. Remove them before adding another story.
- **Rooflights** opens the Interiors editor on the same floor. Use **Edit top floor**
  to go straight to the roof if there are rooms above you.
- **Glass partition** adds a straight divider when you tap open floor. Select
  an existing wall to convert it to glass or restore its solid finish.
  Doorways stay open. Adjust endpoints and doorways in **Floor plan**.

The numbers on the tools show how many of each feature are on this floor.
Select an existing feature and choose **Add another** to start a separate
preview. Adjust the position and dimensions, then press **Add** to save it.
For multiple windows on one wall, Studio suggests a gap and narrows the new
window if needed. Tap a specific window on the plan or use the picker to
edit or remove it. Check the result in **Play**. Run `yarn test:architecture:browser` with Chromium available to
exercise editing, saving, publishing and the 3D geometry in a temporary gallery.

## Interiors

Open **Studio tools → Interiors**. Switch between **Inside**, **Above** and
**Ceiling**, or drag to orbit. **Compare** shows the current gallery from the
same angle. Use **Show preview** to return to the proposed changes.

- **Room finishes** lets you pick a room on the plan or from the list. Try Sage
  salon, Clay atelier, Midnight or Nordic oak. Adjust paint, trim, inlay and rail
  height, then choose oak parquet, marble checkerboard, terrazzo, travertine or
  the room's existing flooring. Apply to one room or every room on this floor.
  Reset removes the scheme. Straight solid walls take the finish on each side.
  Accent faces keep their surface, and **Keep original wall surfaces** lets you
  add trim over existing textures. Choosing a room texture in Layout replaces
  its floor pattern and keeps the wall treatment.
- **Rugs** can sit under furniture and visitors can walk across them. Tap the
  plan to place the center, then choose the size, angle, weave and two colors.
  Use **Add another** for a matching piece. Place up to 64 rugs per gallery,
  clear of walls, stairs, courtyards and other rugs.
- **Rooflights** cuts glazed openings in the top floor ceiling. Pick Flat grid,
  Pitched lantern or Barrel vault. Tap to center the opening or enter the left
  and top edges in meters. Set the size, frame color and number of bays. Leave
  16 cm between openings and at the building edge. Keep clear of walls, stairs,
  full-height objects and hanging fixtures. Add up to 24 rooflights. The roof
  closes around the glass even when the ceiling is set to Open. Use **Lighting**
  to change the sun and shadows. Remove rooflights before adding another story.

Run `yarn test:interiors:browser` with Chromium available to check the editor,
mobile layout and signed-out visitor view using a temporary gallery.

## Atmosphere and sound

Open **Studio tools → Atmosphere** and switch between the outdoor view and
the view from a room. Drag to look around. **Compare** shows the last applied
settings. Choose **Apply atmosphere** to save changes to the draft.

- Set clear weather, rain or snow. Adjust precipitation and fog independently.
  Rain and snow fall outdoors and through open courtyards. Windows and roof
  glazing keep the room dry.
- Turn on **Day and night cycle** and set the starting hour and the length of
  a whole day, from 30 seconds to two hours. Each visit starts at that hour.
  Turn off the cycle to return to the sun settings in **Lighting**.
- Upload a panoramic image in **Art**, choose it under **Outdoor panorama**
  and rotate it to line up the view. A 2:1 equirectangular image works best.
  Publishing shares the selected panorama with visitors. It appears in the
  collection only if you also exhibit it as an artwork.
- **Room audio** lets you select a room on the map, combine a melody with
  waves, rain, wind or a fire, set the volume and audition the mix. Apply it
  to the room, or choose **Use gallery sound** to clear the override.
- **Decor → Fireside** has animated fireplaces and candles. The first four
  visible pieces cast flickering light. Open **Spatial audio** on any piece
  or lamp to set its sound, volume and audible radius. Fireplaces start with
  crackling enabled. Visitors opt in with **Play sound** and can mute at any
  time. Object sounds follow the visitor's distance and direction on that floor.
  The browser synthesizes the music and sounds locally.

## Studio editing

- In **Decor** or **Lamps**, search for a model and drag its thumbnail onto
  the plan. On touchscreens choose a model, tap the plan and press **Place**.
  Models imported in **My models** have their own draggable previews.
- In **Layers**, select objects on the map or in the list. Enter a new or
  existing layer name and choose **Move to layer**. The eye and lock controls
  apply to one object or a whole layer. Locks prevent object edits. Hidden
  pieces reserve placement space in the draft and disappear from walks and
  published exhibitions. A tour skips hidden displays when published.
- Choose **Copy**, open another gallery in the same tab and choose
  **Layers → Paste**. Tap the map to position the selection together before
  pressing **Place copies**. The copies retain grouping, media, lamp and
  sound settings. Ctrl or Cmd with C and V also works in **Layers**.
- **First person** supports WASD, touch arrows and click-to-walk. Drag to
  look around. Select a piece and click the floor to move it. You can also
  place a new model, rotate a piece, change a finish, switch a lamp, adjust
  artwork placement or paint the side of a wall facing you. **Done** returns
  to walking. Use **Undo** to reverse an edit.
- **Floor plan → Import image** accepts PNG, JPEG or WebP plans up to 20 MB.
  Crop the image to the footprint and set the floor dimensions first. Review
  the horizontal and vertical centerlines, tune the ink threshold and minimum
  length and click false matches to omit them. Import adds walls by default.
  Replacing the walls on the active floor is optional. For complex plans,
  choose **Use as tracing guide** and draw walls over the image. The guide
  lasts until you leave the floor editor. Only the walls are saved.
- **Versions** keeps 16 recent previous saves and 12 named revisions.
  Select a plan thumbnail to explore a snapshot in 3D. **Restore version**
  saves pending edits and restores all floors as a single undoable change.
  Publishing remains separate. Snapshots refer to library images and models.
  Deleting required media leaves the old snapshot available for preview only.

Run `yarn test:creative:browser` for the atmosphere, editing, version history,
cross-gallery paste and signed-out visitor checks.

## Workshop shortcuts and room tools

Open **Studio tools → Editor guide** for a five-step walkthrough. You can skip
it or restart it at any time. Press **?** for shortcuts or **Ctrl/Cmd + K** to
find a tool, change views or undo an edit. Single-key commands pause while you
type in a field.

- In **Rooms**, click a room or choose it from the list. Its name is shared
  with **Story**. Dimensions show the full span in each direction and area
  counts the floor plan cells in that room. **Isolate room** focuses the plan
  and 3D preview. **Show entire floor** restores the surrounding space.
- Select the destination room first. Choose a style or pick a room to copy
  from on the same floor. **Preview settings** copies room finishes, lighting
  and sound. **Preview furnishings** adds visible pieces, lamps and rugs
  around the destination center. Compare the preview, then apply once to
  keep the whole operation in one undo step.
- In **Arrange**, select pieces and use **G** to move, **R** to rotate or
  **S** to scale. Adjust with the arrow keys and hold **Shift** for larger
  steps. **Enter** applies the preview, **Esc** cancels, **V** switches to
  selection and **F** frames the selection. **Ctrl/Cmd + G** groups,
  **Ctrl/Cmd + D** previews duplicates and **Delete** removes the selection.
- In **Decor** and **Lamps**, drag numeric fields horizontally or type a value.
  Confirm the draft with **Apply changes**. The red dashed outline marks a
  placement problem. Pick a recent color or use the screen eyedropper when
  your browser supports it. **Finishes** remembers recent wall and floor materials.
- In **Layers**, select one unlocked piece to rename it. Clear its name to
  use the model label again. Search by object, model or layer name. Custom
  object names are private to the editor.
- **Versions → Session history** lets you jump through up to 50 edits. Making
  a new edit after going back discards the redo steps. Save a named version
  to return to a design after reloading.

In 3D, hold **Space** and drag to pan. After clicking the preview, press **Tab**
to hide the panels and again to restore them. Use **Shift** while selecting
multiple walls. In **Edit in 3D**, **F** faces the selected artwork and
**Delete** takes it off the wall.

Use **Camera** to switch between top, front, side and perspective views,
focus new pieces or save up to six camera positions per gallery floor in this
browser. **Dollhouse** hides outer walls on the camera side as you orbit.
**Split view** shows the plan alongside 3D when the canvas is at least 600 px
wide. The theme button, camera preferences and cutaways only affect the editor.

Run `yarn test:ux:browser` to check the desktop and mobile editor workflow.
Run `yarn test:drag:browser` for direct manipulation, camera controls, model
replacement, wall changes and health check navigation.
