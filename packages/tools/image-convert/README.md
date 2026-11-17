# Image converter

Free, local JPEG, PNG and WebP conversion. AVIF and GIF inputs depend on the
running browser decoder; animated inputs use the first frame. HEIC/HEIF are
unsupported. The worker probes actual files and encoder MIME types before
advertising support. Original EXIF, GPS and other source metadata are discarded
by decoding to RGBA and encoding a new image.

`convert` processes one file at a time, emits file progress and returns successful
outputs plus warnings keyed by input artifact ID. A bad file does not stop the
batch. Cancellation removes outputs created by that run. The workspace uses
`host.reset()` to cancel and clear the batch, following the existing contract.
Resize can fit proportionally or constrain dimensions independently; neither
mode enlarges either dimension. JPEG alpha is composited over the chosen colour.
`bundle` uses fflate with unique, sanitised archive entry names. JPEG/WebP quality
and image sizes depend on the browser encoder; output size is never guaranteed.

Limits: 50 source files, 40 MiB each, 40 million decoded pixels each. The pixel
limit bounds later canvas allocations; the browser may reject an image earlier
while decoding. No model, remote asset or network request is used for processing.

The core Node codec is intentionally a small test port: 8 bit, noninterlaced RGB
and RGBA PNG with all PNG row filters. Its nearest pixel resize verifies engine
dimension rules, rather than matching browser resampling. The fixture is a
synthetic PNG with synthetic EXIF metadata and uniform RGBA pixels.

The home dropzone reads local headers, matches only manifest MIME types, and
groups ambiguous or mixed drops. A chosen group enters the existing page session
store and mounts the tool lazily while updating the URL. No reload or new store
is needed, so the same handoff works with OPFS or memory fallback. Returning,
unmounting, or hiding the page uses existing cleanup; forward navigation reopens
an empty workspace after the previous files have been cleared. No artifact IDs,
file names or bytes enter URLs, history state, persistent browser storage outside
the session file store, telemetry or the network.

Reviewer browser checks (not run by the coding agent): actual JPEG/WebP quality,
AVIF/GIF decoding and first frame selection, image orientation and colour,
OffscreenCanvas resampling, transparency preview, downloads and ZIP download,
offline processing after workspace readiness, OPFS handoff and page lifecycle.

## Wave 3 actions

Crop and rotation use the same portable RGBA operations for final PNGs and live previews. Crop controls specify a percentage rectangle, optionally constrained to square, 4:3, 16:9 or a custom ratio. Rotation supports quarter turns and either flip. The worker serialises preview requests; the UI releases stale preview artifacts and object URLs. Preview images are capped at one million pixels. Source decoding and final output retain the existing 40-million-pixel bound.

SVG to PNG parses strict XML through saxes 5.0.1 (ISC), rejects DTDs, and reconstructs an allowlist of vector elements and attributes. Scripts, handlers, styles, foreign content, external images and non-fragment hrefs are removed before the platform image codec sees the source. Input XML is capped at 2 MB with depth and element limits. This is a supported vector subset; removed SVG features do not render. Browser SVG decoding is probed before it is advertised and still needs actual-browser review.

Favicon generation fits the image inside a transparent square, creates PNGs at 16/32/48/180/192/512, and writes the ICO header and directory directly. Its 16/32/48 entries contain PNG payloads, supported by modern icon readers. The ZIP includes the ICO, PNGs and a link snippet. Generate the hostile SVG fixture with `node packages/tools/image-convert/fixtures/generate-wave3.mjs`.
