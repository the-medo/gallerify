# Artwork uploads and placement

Artwork is reusable account-owned media. A gallery stores placements referencing
artwork IDs, with its own display dimensions and wall coordinates. Uploaded
image originals are private. Only derivatives used in the live exhibition are
available through its visitor routes.

## Storage

By default, private media lives in `artworks/` beside the authentication database
(`.gallerify/artworks/` in development). Set `ARTWORK_STORAGE_PATH` to a persistent
directory outside the checkout for production. Within a checkout, only locations
under `.gallerify/` are accepted; Vite denies access to that directory, including
raw imports. Back up the database and media together. Never put uploads in `public/`,
`src/assets/`, `dist/`, or the existing public texture bucket.

To use a **private** S3-compatible bucket instead, set `ARTWORK_S3_BUCKET`,
`ARTWORK_S3_ACCESS_KEY_ID`, and `ARTWORK_S3_SECRET_ACCESS_KEY`. Set
`ARTWORK_S3_ENDPOINT` to the HTTPS service endpoint for R2 or another compatible
provider, and set `ARTWORK_S3_REGION` as needed (`auto` for R2). Credentials stay on
the server. Bucket configuration must deny anonymous reads; the application does
not change bucket permissions. Changing storage configuration does not migrate
existing objects: move the stored keys before switching a populated installation.

Object keys use `ownerId/artworkId/mediaVersion/variant`, never upload filenames.
Each upload gets an immutable media version. Variants are the original and
thumbnail/scene/inspection WebP derivatives with maximum dimensions of 320, 1600,
and 3200 pixels respectively. Processing applies EXIF orientation, converts display
images to sRGB, preserves transparency and aspect ratio, and strips incidental
metadata. Only the three derivatives can be read through the API.

Limits are 20 MiB per input, 40 million decoded pixels, 500 MiB stored per account,
and 200 placements per gallery. Animated and unsupported images are rejected. Each
server processes one upload at a time to bound image-processing memory; callers
receiving a busy response can retry. Quota checks and final record insertion are
transactional. Failed uploads attempt to remove incomplete objects; unexpected
process termination can leave unreferenced objects for operational cleanup.

## API and ownership

All routes below require the owner's session. Mutations also require the configured
application Origin. Responses and media use no-store caching.

| Route                                           | Purpose                                                                         |
| ----------------------------------------------- | ------------------------------------------------------------------------------- |
| `GET /api/artworks`                             | List the owner's reusable artwork                                               |
| `PUT /api/artworks/:id/content`                 | Upload image bytes with an image MIME type and URL-encoded `X-Artwork-Filename` |
| `PATCH /api/artworks/:id`                       | Save title, description, medium, year, and optional physical dimensions         |
| `DELETE /api/artworks/:id`                      | Delete an artwork only when no saved gallery references it                      |
| `GET /api/artworks/:id/media/:version/:variant` | Read an owned thumbnail, scene image, or inspection image                       |

The client generates the upload UUID once and reuses it for retries. Replaying
identical bytes returns the existing artwork, including when the first response
was lost. Another owner or different bytes cannot overwrite that ID. A record is
visible only after all media has been written. Deleting an unsaved placement does
not remove the reference in the saved gallery; save that gallery before deleting
the library image.

## Private 3D model library

The authenticated `/api/models` route lists the owner's files on GET. POST accepts
a GLB or a self-contained glTF 2.0 document with a URL-encoded `X-Model-Name`
header. The browser embeds local companion files before uploading JSON. The
server validates the model and its default scene and rejects remote resources.
Use static triangle meshes with PNG or JPEG textures. The limits are 20 MiB per
bundled file, 500 MiB of models per owner, 300,000 triangles, 600,000 vertices,
512 mesh parts, 4,096 pixels per texture dimension and 24 megapixels combined.

The `galleryModel` table stores ownership and metadata. Files use the same private
storage provider as artwork and the key `ownerId/modelId/modelId/model`. GET and
DELETE on `/api/models/:id` require ownership. Gallery saves verify ownership of
every referenced model and image. Saved drafts and live exhibitions block deletion.
A published model is available as a complete file, including its metadata, through
`/api/exhibitions/:slug/models/:id` only while the live scene references its ID.
Use an exhibition-specific export of any model containing private data.

## Gallery documents

Gallery drafts migrate to `schemaVersion: 11` when read. Missing placements
default to an empty array. The gallery revision remains the optimistic save
counter and is independent of the document version.

Version 11 adds `experience.atmosphere` and `experience.roomAudio`. The
optional panorama references an owned artwork. Publication includes its
media without creating an artwork placement. Each room mix is anchored by
floor and plan coordinates. Furnishings can store an audio source, volume
and range in meters, a layer name, lock state and visibility. Fireplaces and
candles use the same placement rules as other decor. Publication excludes
hidden objects, their tour stops and editor-only layer and lock settings.

The private `galleryVersion` table stores a copy of the preceding setup in the
same transaction as a successful revision change. Named snapshots use the
current saved revision. Each gallery retains 16 automatic versions and 12
named versions. The authenticated `/api/galleries/{id}/versions` endpoint lists
snapshot previews and accepts a revision and label by POST. GET on a specific
revision checks that referenced media still exists in the owner's library
before returning a restorable document. Restoring goes through the normal
draft save process. Version history, the model clipboard and floor plan
source images stay out of public snapshots.

Version 10 adds three optional collections. Published snapshots include all
three. A save from an older tab returns a conflict if it could erase these edits.

- `experience.interiors` associates each finish with a floor and a point inside
  a room. It stores paint, panel and accent colors, trim, rail height in meters,
  floor pattern and an optional `keepWalls` flag. Each side of a straight wall
  follows the adjacent room without splitting wall IDs or moving placements.
- `experience.rugs` holds up to 64 rugs. Each has a UUID, floor, center point,
  dimensions in meters, angle in degrees, pattern and two colors. The rotated
  footprint affects placement checks. Walking paths remain unchanged.
- `architecture.rooflights` holds up to 24 top-floor rectangles measured from
  their upper left corners. Each has a UUID, glazing profile, frame color and
  one to twelve bays. These rectangles cut only the ceiling.

Version 9 adds optional `angle` in degrees (overriding legacy turns), `lift` in
meters, `glow` and `groupId` to objects. Resizable pieces support a scale of
0.2 to 4. A display panel, easel, glass case or pedestal can reference an
`artworkId`. A standalone custom piece requires a `modelId`, and a glass case or
pedestal may hold one model in place of an image. The object ID doubles as the
display placement ID for inspection and deep links. Lamp settings add `shadows`
and a hanging `drop` in meters. The draft's `experience.presets` stores up to
12 lighting configurations. Publishing omits this list and retains applied values.

Version 8 expands `experience.objects` to 20 decor models and eight types of
lamp. Each object has its own UUID and floor. The optional `finish` is a hex RGB
color. Most decor supports a `scale` of 0.7 to 1.25. The `rotated` and `flipped`
flags add a quarter turn and a half turn respectively. A lamp requires a `lamp`
record containing its switch state, RGB color, power, range in meters, beam
half-angle, yaw and tilt in degrees. Direction starts toward the top of the plan
and increases clockwise relative to the fixture. The gallery holds up to 12
lamps within the 80-object limit. Ceiling lights use a separate placement check
and leave the walking surface clear. Saving from an older tab returns a conflict
when these model or lighting fields would be lost.

Version 7 adds optional `architecture.curves` and `architecture.courtyards`
in plan coordinates, and optional `glass` and `windows` on straight walls.
Window intervals measure from the directed wall start. The sill and top use
heights above the current floor. Only doorways split a walking barrier.
Glazing and framed art cannot overlap. Curved walls use a center, radius,
clockwise start and sweep in degrees. The map and walking bounds sample the
arc at intervals up to 10 cm. A top-floor courtyard replaces a floor rectangle
and cuts the same rectangle out of the ceiling. Snapshot publication includes
all four features. Older clients cannot overwrite a draft using these fields.

Version 6 adds optional `lighting.sun` and `lighting.rooms`. Each room override
has a floor index and an X/Z point in floor plan meters. The room containing
that point receives the override. Removing the top floor drops its overrides.
Replacing the layout clears room overrides. Published snapshots keep their
own version and settings until the owner republishes. Older clients cannot
overwrite a draft that already uses the new lighting fields.

A placement contains `id`, `artworkId`, `wallId`, `side`, `u`, `elevation`, `width`,
and `height`. Positions and sizes use meters. `u` follows the anchor wall from its
line start toward its line end; it may extend onto contiguous collinear segments.
For tangent `(tx, tz)`, side `1` faces normal `(-tz, tx)` and side `-1` faces the
opposite direction. Artwork image orientation follows its face and is not mirrored.
`elevation` measures the artwork's center above the floor.

Placement validation accounts for wall ends, visible wall height, and perpendicular
walls projecting into the chosen face. Editor and server use the same geometry
utilities. The API additionally verifies artwork ownership and image proportions.
The editor and Play render the same explicit gallery document through `GalleryScene`.
Changing layouts clears placements as one store update after confirmation, while
retaining every artwork in the library. Future stable wall IDs must migrate these
references alongside geometry; clients do not parse the current wall IDs.

## Verification

Run `yarn lint`, `yarn build`, `yarn test:auth`, `yarn test:presets`, and
`yarn test:walking`. Artwork tests are included in `test:auth`: processing and
orientation, upload limits, private reads, idempotent retries, metadata validation,
reference protection, legacy document migration, and placement geometry.

Run `yarn playwright install chromium` once, then `yarn test:artwork:browser`.
`PLAYWRIGHT_CHROMIUM_EXECUTABLE` can select an existing compatible Chromium binary.
The browser check starts its own temporary Vite listener, database, and media store;
it does not use the preview's accounts. Screenshots are saved under ignored `logs/`.
It uses real WebGL rendering and public texture downloads, so network access is
needed for the existing gallery textures.

The private local storage path is exercised by the integration tests. A deployment
using S3 must additionally verify credentials, private bucket access, and persistence
against that actual service before relying on it.
