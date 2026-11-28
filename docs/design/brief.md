# ZipZapKit design brief (v3)

Owner of this file: the reviewer. Implementers follow it; they do not restyle on their own.

## Idea

The whole site is one box. You drop a file in, a kitten zips around inside, the
result comes out. Nothing else competes for attention. The kitten is the only
decoration and it only moves when the user does something.

## Voice

Written for the person holding the file, not for an engineer.

- Say what the user gets, in their words. "Bank statement to Excel" not
  "This tool reads bank statement PDFs with selectable text…".
- Short. Headlines up to 6 words. Supporting lines up to 12. Buttons 1–3 words, verb first.
- One idea per line. No stacked reassurances.
- Never on the first screen: worker, WebAssembly, WebGPU, OPFS, client-side,
  manifest, artifact, bytes, intake. Technical truth lives in FAQ, About,
  Privacy and the llms files.
- The privacy promise has three fixed places on the home page and no others
  (owner decision, 2026-11-17): the slogan says it ("on your device"), the
  line under it states the fact ("your files are never uploaded"), and the
  foot of the drop box carries the lock line "No upload, no account". Tool
  pages carry only the lock line in the box. Do not add a fourth.
- No exclamation marks. No "simply", "just", "easily", "powerful", "seamless".
- Errors say what happened and the next step, in one sentence each.
- Display lines end without a full stop, in every language (owner decision,
  2026-11-20): headlines, the line under them, menu lines, the drop box title
  and hint, the lock line, home-page lines and the footer line. A display line
  holds one sentence; join two ideas with a comma or a dash instead of a
  second sentence. Sentences in body text, FAQ answers, errors and steps keep
  their full stops. Translations are written the way Apple's site for that
  language would say it, not word for word (see `i18n/README.md`).

### Copy deck (final wording; use exactly)

| Place | Text |
| --- | --- |
| Site name | ZipZapKit |
| Home H1 (slogan) | Zip-zap your files, on your device |
| Home line (explains the slogan) | Convert, merge, compress and more — your files are never uploaded |
| Home dropzone | Drop files here |
| Home dropzone hint | One or many — we'll suggest the next step |
| Dropzone button | Choose files (Choose a file where only one is taken) |
| Dropzone lock line | No upload, no account |
| Tool dropzone hint | The file kind, then the limit from the manifest: "Up to {n} at once" or "One at a time" |
| Home section title | In the box |
| Privacy chip | Stays on your device |
| Bank tool H1 | Bank statement to Excel |
| Bank tool line | Drop the PDF, check the numbers, export |
| Bank dropzone | Drop your statement |
| Bank sample button | Try a sample |
| Bank status: passed | Balances add up |
| Bank status: failed | {n} rows need a look |
| Bank status: totals only | Totals add up |
| Bank status: unavailable | No balances to check |
| Bank export button | Download Excel |
| Image tool H1 | Convert images |
| Image tool line | JPG, PNG or WebP, resized if you like |
| Image dropzone | Drop your images |
| Image run button | Convert |
| Image download all | Download all |
| Working | Zapping… |
| Done | Done in {time} |
| Reset | Start over |
| Unsupported file | Can't open that one yet. |
| Footer line | Made for files you'd rather not upload |

`{time}` is the duration measured for that run on that device, formatted as
"0.4 s" or "38 ms". It is shown only in the done state, never on static pages.

Rewrite every other user-facing string in the product to this voice. FAQ
answers: two sentences at most.

## Look

| Token | Value | Use |
| --- | --- | --- |
| `--paper` | `#FFFFFF` | page, cards |
| `--mist` | `#F8F7FC` | dropzone, table stripes, secondary blocks |
| `--line` | `#E6E3F1` | hairlines, borders |
| `--ink` | `#1F1B4D` | text, outlines, primary button text |
| `--ink-soft` | `#55507A` | secondary text (never lighter than this for text) |
| `--zap` | `#6D4BC3` | primary button fill, kitten bolt, active state |
| `--zap-deep` | `#5A3BB0` | primary button hover, focus ring |
| `--zap-wash` | `#F8F6FF` | dropzone while a file is dragged over |
| `--vault` | `#10B981` | privacy chip dot, lock, success tick |
| `--alert` | `#DC2626` | rows that need a look, errors |
| `--blush` | `#F9A8B4` | inner ears in the small kitten mark only |

- Light only. Remove the dark theme.
- Yellow is never used for text or thin lines on white. Primary button: `--zap`
  fill, `--ink` text. Secondary button: white, `--line` border, `--ink` text.
- Green appears only where privacy or success is being stated.
- Type: headings in Bricolage Grotesque (OFL-1.1, self-hosted, variable,
  latin subset only), weight 700, tight tracking (-0.02em). Body and UI in the
  system UI stack. Numbers in tables use tabular figures. Remove Manrope.
- Scale: H1 clamp(2.5rem, 6vw, 4.5rem); body 1rem/1.5; small 0.875rem.
- Shape: 16px radius on the box and cards, 10px on controls, 2px ink outline
  on the dropzone box (dashed while empty, solid when it holds a file).
- Space: generous. Content column max 1040px; the first screen shows the
  header, H1, one line, and the box, and nothing else.
- Header: 56px. Left: mascot (28px) + wordmark. Right: "Tools" link and the
  privacy chip. No category links; categories with no tools are not shown anywhere.
- Footer: one line plus the three legal links, About, and the support address.

## The kitten

The owner's watercolour and ink drawing is the source of truth:
`docs/design/mascot-source.jpeg` (2048×2048). A white Devon Rex kitten has
large pink ears, blue eyes and a yellow forehead bolt; its paws rest on a kraft
cardboard box with a green padlock. Preserve the drawing; do not redraw it.

- `npm run build:mascot` runs `scripts/build-mascot.mjs`, using pinned,
  development-only `sharp` (Apache-2.0). Flood fill starts at all four image
  edges and removes only connected near-white paper, tolerating JPEG noise.
  Enclosed fur, paws and eye highlights remain opaque. The outer edge is
  decontaminated and feathered about one output pixel, then cropped with a
  24-source-pixel margin. Generated files are kept in the repository; normal
  builds use them without running this pipeline.
- Deliver PNG and WebP at 256, 512 and 768px wide in
  `apps/web/public/assets/`. Use a decorative `<picture>` with WebP first,
  PNG fallback, explicit dimensions and 256/512px 1×/2× source sets. Preload
  only that responsive WebP selection on pages showing the illustration.
- The picture is 168px tall on desktop and 128px on phones. It sits centred
  on the dropzone's top border, with the border at the paws and the cardboard
  box overlapping into the dropzone. The hero-to-box gap is 128px on desktop
  and 104px on phones to accommodate the larger drawing.
- States move the whole picture (CSS transforms only, no animation library):
  - **idle**: still; no pointer or eye tracking.
  - **drag over**: rises 6px; dropzone background becomes `--zap-wash`.
  - **working**: gently wiggles ±2° while work runs.
  - **done**: one small 8px hop, returning to rest.
  - **error**: tilts 4°, then settles back to rest.
- `prefers-reduced-motion`: no movement, state shown by colour and text only.
- The kitten is decorative: `aria-hidden` in the dropzone; state is announced
  through the existing live regions.
- Header and favicon use `apps/web/src/brand/mascot-mark.svg`: a flat ink
  outline, large ears with `--blush` inner ears, two dark eyes and a yellow
  bolt inside the forehead. It must be legible at 16px. Generate 16/32/180/512
  PNG icons and the web manifest from this mark.
- The sharing image is 1200×630: kitten on white, right of centre, product
  name on the left, using the site's Bricolage Grotesque font. Read the name
  from `site.config.ts`. Reference it in Open Graph and Twitter metadata;
  it is not preloaded or displayed on the page.

## Page shapes

- **Home**: header, H1, line, the box. Under the fold: "In the box", one row
  per tool with its name and a five-word description, then the footer.
- **Tool page**: header, H1, line, the box. When a file is in, the box grows
  into the workspace in place. Under the fold, in this order: "Good to know"
  (three short points), FAQ, the static facts for search and AI engines
  (answer paragraph, comparison table) under a quiet heading "The details",
  footer. The answer paragraph no longer sits under the H1.
- **Workspace**: status first, big and plain. Controls in one bar. Help text
  behind a "?" button instead of paragraphs above the table.
- **About**: reading column 680px, illustration at 240px tall above the title.
- **Legal**: reading column 680px, no kitten except the header mark.

---

# v3 — The box is the dropzone (supersedes "Page shapes" and "The kitten" above where they conflict)

## Delight thesis

Dropping a file here should feel like handing it to a small, capable creature
who takes it into its box and hands it back done. The feeling belongs to this
product because the box is the promise: what goes in stays in.

## What changes

The dashed rectangle is gone. The drop target **is** a large open cardboard
box, drawn in the same ink-and-watercolour hand as the owner's kitten
illustration. The kitten lives in it, paws on the front rim, and talks to the
visitor in a small hand-drawn speech bubble. There is one scene, not a
mascot placed on top of a widget.

## The scene (home and every tool page, before a file is in)

- **Box**: open top, seen from the front and slightly above. Front face is a
  wide kraft panel; behind the rim the darker inside back wall is visible;
  two flaps fold outward at the sides. Desktop about 720×380, phones full
  width at roughly 1:1. Soft contact shadow under it. No dashed border anywhere.
- **Kitten**: head and ears from `docs/design/mascot-source.jpeg`, rising from
  inside the box so its chin is hidden by the front rim; two paws drawn in the
  same style rest over the rim in front. About 45% of the box width.
- **Speech bubble**: to the upper right of the kitten, tail pointing at it,
  white with an ink outline, hand-lettered feel (Bricolage Grotesque 700 is
  fine). It carries the prompt, so the scene explains itself:
  idle "Drop it in." · drag over "Right here." · working "Zapping…" ·
  done "All yours." · problem "Hmm. Try another." On tool pages the idle line
  names the thing: "Drop your statement.", "Drop your images."
- **Label on the box**: a white paper shipping label "taped" to the front
  face, slightly rotated (about -1.5°), holding the only controls: the yellow
  "Choose a file" button, and on the bank tool the secondary "Try a sample".
  One short hint line under the button where needed. Nothing else is on the box.
- **Lock**: the green padlock from the illustration hangs on the front face,
  lower right, with a small tag reading "Stays on your device". This replaces
  the privacy chip in the header (remove it there).
- The whole box is the drop target and also opens the file picker on click
  outside the label's controls. The page itself also accepts a drop.

## The one authored moment

- **Drag over**: flaps open wider, kitten leans up a few pixels, bubble
  changes, the inside of the box glows `--zap-wash`.
- **Drop / working**: the kitten ducks down into the box (slides behind the
  front rim until only ear tips show), flaps half close, the box gives small
  uneven shakes, one or two little bolts flick out of the top. This runs for
  as long as the work actually takes; nothing is delayed to show it.
- **Done**: flaps open, kitten pops back up, bubble says "All yours.", and the
  result slides up out of the box as a white sheet that becomes the workspace.
- **Problem**: kitten stays up, ears tilt, bubble says what to do next.
- Easing: exponential ease-out; durations 180–420ms; reduced motion shows the
  end states with no movement.

## After a file is in

The scene shrinks to a strip at the top of the workspace: a small box (about
120px wide) with the kitten in it on the left, the status headline and
"Done in {time}" beside it, "Start over" as a text link. The result (table,
image list) sits below on a white sheet with a 16px radius and a soft shadow,
as if lifted out of the box. No kraft colour inside the workspace.

## Materials

| Token | Value | Use |
| --- | --- | --- |
| `--kraft` | sample from the illustration's box front | box front |
| `--kraft-deep` | sample from the box's shaded side | rim, flaps underside |
| `--kraft-shade` | sample from the inside of the box | inner back wall |
| `--blush` | `#F9A8B4` | inner ears in the mark only |

Ink lines are `--ink`, about 3px at desktop size, with slight wobble and
uneven weight so they sit with the illustration. Fills have a subtle
watercolour unevenness (a quiet noise texture), never a flat vector look and
never a gradient that reads as glossy.

## Craft rules adopted (from the design references the owner pointed to)

- One offer, one primary action on the first screen. No competing buttons.
- No eyebrow labels above headings. No numbered sections unless order matters.
- No same-size icon-heading-text card grids as page structure.
- Shadows have an offset and a soft blur; no hard block shadows, no glows.
- More space above a heading than below it; tight groups, generous separation.
- Body measure 65–75 characters; headings balanced; display size capped.
- One authored motion moment (above). No identical fade-in on every section.
- Every state designed: hover, focus, disabled, loading, error, empty.
- The browser's own surfaces follow the palette: text selection (`--zap`
  background, `--ink` text), caret, focus ring, scrollbars in the table,
  underline offset, tabular numerals.
- Copy in the product's words; controls name their action; errors name the
  problem and the recovery.

## v3.1 — Final artwork from the owner (supersedes the watercolour source and the "Materials" texture notes)

The owner supplied the parts as clean artwork: `docs/design/mascot-parts-source.jpg`
(kitten head with paws on the left, empty open box with padlock on the
right). The style is flat colour with a confident navy ink outline and one
soft shade per shape. That is now the site's illustration style everywhere.

- No watercolour texture, no wobble filter. Flat fills, one darker shade per
  surface, rounded ink outlines of even weight.
- **Kitten**: cut the head (ears to chin) and the two paws out of the source
  as separate transparent layers. The short chest lines between head and paws
  are discarded.
- **Box**: redrawn in SVG in exactly this style so it can be as wide as the
  layout needs: front face, lighter top band under the rim, darker inside back
  wall, two outward flaps, soft grey contact shadow. Colours sampled from the
  source box. Ink colour sampled from the source outline and stored as
  `--ink-art` (used only for illustration outlines).
- **Padlock**: redrawn in SVG from the source (green body, darker keyhole,
  lighter highlight), placed lower right on the front face with its tag. It
  is not centred, because the label sits in the centre.
- The earlier watercolour image is retired from the site (About, social
  image, header mark are regenerated from the new artwork: the kitten sitting
  in the box).

## v3.2 — Owner feedback: a regular, larger box and a proper logo

**Box.** No perspective, no trapezoid, no irregular outline. The box is a
plain, generous rectangle seen straight on:

- Front face: a true rectangle with 20px rounded corners, vertical sides,
  horizontal top rim and base. Desktop: as wide as the content column (up to
  1040px) and about 440px tall; tablets scale down; phones full width, about
  1.05:1.
- Rim: a straight band across the top of the front face (lighter kraft).
- Inside: a straight darker strip visible above the rim, same width as the
  front face, about 40px tall, where the kitten rises from.
- Flaps: two identical simple flaps folded outward at the left and right top
  corners, mirrored, modest in size (they must not make the silhouette read
  as irregular). On phones the flaps are omitted.
- One ink outline weight throughout, round joins. Soft grey contact shadow.
- The label, lock and tag sit on a tidy grid inside the front face: label
  centred, generous (min 420px wide on desktop) with larger controls
  (primary button 52px tall); lock and tag bottom right with 24px margins.
  Label rotation is removed: everything is square to the box.
- Kitten scales with the box (head about 300px wide on desktop).

**Logo.** A real lockup, drawn once and used everywhere:

- Mark: a rounded-square tile. Inside it, the kitten's head (large ears,
  coral inner ears, two eyes, yellow bolt on the forehead) rising from behind
  a straight kraft band at the bottom of the tile (the box rim), so the mark
  is the product in miniature: kitten in a box. Ink outline, flat fills.
  Simplified detail tiers: at 48px and up, full mark; at 24–32px, no whiskers
  or eye highlights; at 16px, head silhouette with ears, eyes and bolt only,
  no box band.
- Wordmark: "ZipZapKit" in Bricolage Grotesque 800, tracking -0.03em, `--ink`,
  optically aligned to the mark's vertical centre; clear space around the
  lockup equal to the height of the "Z".
- Lockups: horizontal (header, 32px mark), stacked (About, social image), mark
  only (favicon, app icons, small screens under 360px).
- One source SVG per tier, generated PNG/ICO icons, maskable app icon with
  safe-zone padding, monochrome variant for single-colour contexts.


## v4 — Owner decision (2026-11-17): calm drop box, small kitten, bolt logo

This section supersedes v3–v3.2 wherever they conflict. The owner found the
large kitten and kraft box less trustworthy for a file tool and approved this
direction from mock-ups.

- **Drop box.** A plain, regular rectangle: white, 2px dashed `--line-strong`
  (`#CFCAE3`), 20px radius, as wide as the content column (up to 1040px), at
  least 392px tall on desktop and 320px on phones. No kraft, flaps, tape,
  rotation or perspective. Centre stack: yellow bolt, "Drop a file here", "or",
  primary button (ink fill `--ink`, hover `--ink-hover` `#2B2777`, white text,
  52px tall), a row of file-type chips. Bottom-left: green lock and
  "Processed on this device. Nothing is uploaded."
- **States on the box edge.** Drag over: solid `--zap-deep` edge and
  `--zap-wash` fill. Done: solid `--vault` edge. Problem: solid `--alert` edge.
- **Kitten.** Secondary. Head only, no paws, no forehead bolt, at most 112px
  wide (84px on phones), top-right, peeking over the box edge down to the
  mouth; the chin stays hidden. It ducks while working and pops up when done.
- **Bubble.** One short line beside the kitten. Idle lines rotate slowly on
  the home page (never with reduced motion); other lines follow the state.
- **Logo.** The bolt alone on an ink rounded tile, plus the wordmark
  (Bricolage 800, tracking -0.03em). The kitten is not part of the logo or the
  icons.
- **Hero.** Left-aligned heading and line above the box.
- **Workflow.** Interface changes are made by the reviewer, who shows the owner
  mock-up images first.

## v4.1 — Owner decision (2026-11-17): no mascot in the box, owner's logo in the header

Supersedes the kitten, bubble and logo points of v4.

- **Drop box.** No kitten and no speech bubble. The title line inside the box
  says what the bubble used to say: the tool's idle line ("Drop a file here" on
  the home page), then "Drop it here.", "Zapping…", "All yours.",
  "Hmm. Try another." or "What shall I do?" as the state changes.
- **Workspace.** The small scene beside a result heading is a bolt only.
- **Header logo.** The owner's artwork, `docs/design/logo-source.jpg` (kitten
  with a forehead bolt, paws on a line, lowercase wordmark with a green lock),
  cut out by `node scripts/build-logo.mjs`. The ® in the artwork is removed
  until the name is registered; the ™ stays. Header height 64px, logo 44px.
- **Icons and Tools menu mark.** Still the bolt tile. Not yet decided.

## v4.2 — Owner decision (2026-11-17): new logo artwork and kitten icon

- **Header logo.** New owner artwork in `docs/design/logo-source.jpg`: the
  kitten in a round indigo badge, then the lowercase wordmark with a green
  lock and ™. `node scripts/build-logo.mjs` removes the tinted paper and writes
  the header images and `apps/web/src/brand/icon-badge.png`.
- **Icons.** Browser tab icons, the home-screen icon and the web manifest
  icons are the kitten badge. The bolt tile and `favicon.svg` are retired.
- **Menus and actions.** The Tools menu lists every action under its tool with
  a type badge and a one-line hint (`actionHint.<id>` in manifest content).
  After a drop the box shows the file, the question, and one card per action
  with the same hint.

---

## Tool workspace layout (owner decision, 2026-11-17)

Reference picture: `docs/design/tool-layout-mock.html` (open it in a browser). It applies to tools that take files and
give files back, once files are in. The statement tool keeps its table view.

**Parts**

- **Files area** (left on desktop, top on phone; `--mist` background). A heading with the count ("3 files") and, where
  order matters, the hint "Drag to reorder". One card per file: a picture (first page of a PDF, the picture itself for
  an image, the type badge for anything else), the name on one line, and a meta line ("4 pages · 312 KB",
  "Picture · 1.4 MB"). Where order matters the card shows its position number. Each card has a remove control. The last
  cell is an "Add files" tile with a dashed edge. Under the cards: "Sort by name" where order matters.
- **Side panel** (right on desktop, 340px; below the files on phone). The action name as its heading. Each choice with a
  fixed set of values is a group of option cards: a radio mark, the value's name, and one sentence saying what it does.
  A choice that needs text or a number (page ranges, watermark text, a password) is a labelled field in the panel.
  Nothing opens a second screen.
- **Panel foot**, always in the same place: one sentence saying what you will get, the single primary button at full
  width, then the lock line "No upload, no account". On phone the foot sticks to the bottom of the screen.
- **When the work is done**, the top of the panel shows the status (bolt, "All yours.", the measured time) and, where
  the tool has one, a headline result in large type (for example "76% smaller" with the sizes under it). The button
  becomes Download in the same place. Changing a choice runs the work again.
- The "Do more with this file" cards sit under the two columns at full width.

**Rules**

- One primary button per screen, never two. Secondary controls are text buttons or small bordered buttons.
- Every option card's sentence is true of what the engine does and comes from the manifest. No measured figure unless
  that run measured it.
- No new colours, no shadows, no gradients in the interface. The yellow bolt appears only as the status mark.
- At 375px wide nothing scrolls sideways and every control is at least 40px tall.

---

## Logo and palette (owner decision, 2026-11-17)

This section replaces what earlier sections say about the kitten logo, the yellow bolt and the green lock.

- **Logo.** The owner's artwork in `docs/design/logo-source-v2.webp`: a dark file with a band, a pink Z and a shield
  with a lock, beside the name "ZipZapKit". It is used as drawn. `scripts/build-logo.mjs` cuts the mark and the name
  out of it for the header and cuts the mark alone for the icons; nothing is redrawn. The line under the name in the
  artwork is not used as a picture: the site sets "Files stay with you." as real text beside the logo on screens wider
  than 640px.
- **Palette.** White first. The page is paper; text and the primary button are `--ink` (a deep indigo). One accent,
  `--zap` (purple, the token keeps its old name), marks what is chosen, the focus ring, the status bolt and the lock
  line. `--zap-wash` is the tint behind a chosen option and a file being dragged over. Pink appears only inside the
  logo. Green (`--vault`) means done or correct and nothing else. Red (`--alert`) means a row or file needs a look.
- Text on the accent is paper, never ink. No gradients or shadows in the interface; the logo's own shading is part of
  the artwork.
- The earlier kitten artwork stays in the repository (`docs/design/logo-source.jpg`, `docs/design/mascot-source.jpeg`)
  and is not shown on the site.

## Brand is frozen (owner decision, 2026-11-17)

The logo above and the purple palette above are final. A green theme with a redrawn mark was explored on the same day
and rejected. Do not reopen the name, logo, tagline or palette unless usage counts or user research give a reason;
design effort goes to the tool flow (states, settings, results) instead.

---

## One workspace for every tool; home and Tools menu by kind (owner decision, 2026-11-28)

Reference pictures (open in a browser; the text in them is Chinese, the structure is what counts):
`docs/design/workspace-unified-mock.html` (frames 1–5) and `docs/design/home-menu-mock.html` (frames 6–8). The owner
looked at three sparer style variants and chose this one: bordered cards, option cards, 12px-radius buttons, the
existing palette. Nothing in "Look", "Logo and palette" or "Voice" changes.

### Workspace (extends "Tool workspace layout" to every tool that takes files and gives files back)

- **One skeleton.** Image, table, document-to-text, audio/video, ZIP and checksum tools use the same two areas as the
  PDF tools: content on the left (`--mist`), choices on the right (340px), and the panel foot (what you will get, the
  single primary button, the lock line). The statement tool keeps its table view.
- **The left area follows the content.** Several files: file cards with a picture, name, meta line, remove control and
  an "Add files" tile. A tool that works on one file at a time: a file strip (type badge, name, meta line, "Change
  file") above a preview pane: the table preview, the player with its range, or the text. Rows a table action will
  remove are marked in the preview where the engine already reports them.
- **The right area has three parts**, top to bottom: the status when work is done (bolt, the done line, the measured
  time, and a headline result only where that run measured one), the choices, the foot. After the work the same button
  becomes Download; changing a choice runs the work again. The image tools' toolbar row, their
  file / original / new table and the separate Generate and Download buttons go away. Per-file results are written on
  the file cards ("2.4 MB → 610 KB"); the before/after pair for the selected card sits under the cards.
- **Choices.** A choice with a few named values is a row of option cards (name, plus one true sentence where the name
  alone is not enough); a number is a labelled field or slider; an on/off choice is an option card with a check mark.
  Every existing option of every tool stays; none is added.
- **No second question on a page that names its action.** A preset page (for example `/png-to-jpg/`) goes straight to
  that action once files are in. The action drop-down in the panel is replaced by one small text link, "Change action",
  in the heading row; it opens the same choice the kit page shows. Only the home page and the kit pages
  (`/pdf-kit/`, `/image-convert/`, …) ask "What shall I do?". The action list never shows lines about actions the
  person did not pick ("… works on one file at a time"); an action that cannot take the current files is simply not
  offered, or is offered disabled with its reason on the card.
- **Help.** The bare "?" disclosure in the panel goes away; what it said moves into the option sentences or a
  labelled "Help" text button.
- **Phone.** Content first, then choices; the foot sticks to the bottom of the screen. At 375px nothing scrolls
  sideways and every control is at least 40px tall.

### Home page

- Hero and drop box unchanged.
- Directly under the box: the tool search field (full width), then one row of starting points ("Start here": a fixed,
  hand-picked list of existing actions, not a popularity claim).
- "All tools": one card per tool kind (ten kinds). A card shows the type badge, the kind's name and line, up to four
  of its actions, and "All N" linking to the kind's page. Small kinds may share a card. Every action link stays in the
  HTML (a closed `<details>` or equivalent holds the rest), so search engines still find them all.
- A quiet strip at the end: processed on this device, works offline after opening, no account, and a link "How to
  check this yourself" to the guide of that name.
- Phone: the kinds are an accordion, the first one open.

### Tools menu

- Two panes: the kinds on the left with a search field and each kind's action count; the chosen kind's actions on the
  right (name and one line that tells it apart from its neighbours; no repeated boilerplate line). It never grows
  taller than the viewport; the right pane scrolls if it must. Keyboard, Escape, outside click and focus behaviour
  stay as they are. Phone: the same accordion as the home page.
