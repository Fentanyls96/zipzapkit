import type { ToolManifest } from '@repo/core/contract';
import { extraModes, extraOptions, imageOutputTypes, type ExtraMode } from './extra-options.js';

const deviceFonts = { q: 'Can I use Chinese or Japanese text?', a: 'Watermarks use your device’s fonts. Some devices lack Chinese or Japanese fonts, so check the preview.' };
const visibleMark = { q: 'Does a watermark protect the copy?', a: 'A visible watermark marks the copy. Someone can still edit or share it.' };
const jpeg = { q: 'What happens to JPEG files?', a: 'JPEG output is re-encoded. Choose PNG to save the edited pixels without another round of JPEG compression.' };
const downloads = { q: 'Can I edit several images at once?', a: 'The same settings apply to each image. Download the results separately or in a ZIP.' };

export function addImageActions(manifest: ToolManifest, input: string[]) {
  const preview = manifest.operations.find(op => op.id === 'preview')!;
  preview.params = { ...preview.params };
  for (const operation of manifest.operations) {
    const mode = operation.params.mode;
    if (mode?.type === 'enum') mode.values = [...new Set([...mode.values, ...extraModes])];
  }
  for (const mode of extraModes) {
    manifest.operations.push({
      id: mode, input, output: mode === 'split' ? [...imageOutputTypes, 'application/zip'] : imageOutputTypes,
      params: extraOptions[mode],
    });
    Object.assign(preview.params, extraOptions[mode]);
  }
  preview.input = [...manifest.accepts.types];

  const action = (id: string, operation: ExtraMode, presetId: string, rank: number, minFiles: number, maxFiles: number, params = {}) =>
    manifest.actions.push({ id, operation, presetId, rank, minFiles, maxFiles, accepts: input, params: { mode: operation, ...params } });
  action('watermark', 'watermark', 'add-watermark-to-image', 45, 1, 50);
  action('grayscale', 'grayscale', 'black-and-white-image', 46, 1, 50);
  action('pad', 'pad', 'pad-image-to-square', 47, 1, 50, { padMode: 'ratio' });
  action('border', 'pad', 'add-border-to-image', 48, 1, 50, { padMode: 'border' });
  action('stitch', 'stitch', 'combine-images-vertically', 49, 2, 30);
  action('split', 'split', 'split-image-grid', 50, 1, 1);

  const page = (slug: string, params: ToolManifest['presets'][number]['params'], content: NonNullable<ToolManifest['presets'][number]['content']['en']>) =>
    manifest.presets.push({ id: slug, slug, params, content: { en: content } });

  page('add-watermark-to-image', { mode: 'watermark' }, {
    title: 'Add a watermark to an image', h1: 'Add a watermark', tagline: 'Put your text on a picture',
    description: 'Add a text watermark to an image. Pick a corner or repeat the mark across the picture, then check the preview and download.',
    answer: 'Put a name, date or note on a picture with a text watermark. Pick the size, colour and position, or repeat the mark across the picture. Preview the text before saving each picture or a ZIP. A visible watermark marks a copy that someone can still edit or share.',
    steps: ['Choose the images to mark.', 'Enter your text and check its placement in the preview.', 'Apply the watermark and download the images.'],
    faq: [deviceFonts, visibleMark, jpeg, downloads],
  });
  page('watermark-id-copy', { mode: 'watermark', markPosition: 'tiled', markOpacity: 0.3, markAngle: '-30', markText: '' }, {
    title: 'Watermark an ID copy', h1: 'Watermark an ID copy', tagline: 'Mark your copy with its purpose',
    description: 'Add your own note across an ID copy. Check that the document stays readable before you download it.',
    answer: 'Put a note on an ID copy to show who it is for or why it was made. The tool starts with a light, angled mark across the picture. You supply the text and can check the document’s readability in the preview before you download the marked copy.',
    steps: ['Choose a picture of your ID copy.', 'Enter its purpose and check that the copy stays readable.', 'Apply the watermark and download the marked copy.'],
    faq: [visibleMark, deviceFonts, jpeg, { q: 'What could the note say?', a: 'Use the name of the recipient, the date or what the copy is for. Leave personal numbers out of the note.' }],
  });
  page('black-and-white-image', { mode: 'grayscale' }, {
    title: 'Make an image black and white', h1: 'Make images black and white', tagline: 'Turn colours into shades of grey',
    description: 'Make a photo or screenshot black and white. Check the grey tones in the preview and save as JPG, PNG or WebP.',
    answer: 'Black and white converts the colours in a picture to shades of grey. The picture keeps its dimensions, and PNG and WebP can keep clear areas. Use it on a single picture or on a batch, then download each image or collect them in a ZIP.',
    steps: ['Choose the pictures to turn black and white.', 'Check the preview and choose an output format.', 'Make the grey copies and download them.'],
    faq: [jpeg, downloads, { q: 'Will clear areas stay clear?', a: 'PNG and WebP keep clear areas. JPEG fills them with white.' }],
  });
  page('pad-image-to-square', { mode: 'pad', padMode: 'ratio', padRatio: '1:1' }, {
    title: 'Pad an image to a square', h1: 'Fit images to a square', tagline: 'Keep the whole picture inside a square',
    description: 'Make an image square by adding space around it. Choose a colour or clear padding and preview the whole picture.',
    answer: 'Make an image square by adding space to its shorter side. The picture is centred and keeps its original size and pixels before encoding. You can pick another ratio or enter your own. Fill the extra space with any colour or leave it clear for use on another background.',
    steps: ['Choose the images to fit.', 'Pick a shape and choose what fills the extra space.', 'Apply the padding and download.'],
    faq: [jpeg, downloads, { q: 'Can the added space be transparent?', a: 'Choose Clear with PNG, WebP or Auto. Auto uses PNG for a JPEG source when the padding is clear.' }],
  });
  page('add-border-to-image', { mode: 'pad', padMode: 'border' }, {
    title: 'Add a border to an image', h1: 'Add an image border', tagline: 'Put the same border on every side',
    description: 'Add an even border around a photo or screenshot. Choose its thickness and colour, then preview and download.',
    answer: 'Add an even border outside every edge of a picture. The thickness is a percentage of the shorter side. The picture inside the border keeps its original dimensions. Set the colour and preview the result, then download one picture or a ZIP of the batch.',
    steps: ['Choose the images to frame.', 'Set the border thickness and fill.', 'Preview and download the framed images.'],
    faq: [jpeg, downloads, { q: 'Does the border cover the picture?', a: 'The border adds space outside your picture. Each side gets the same thickness.' }],
  });
  page('combine-images-vertically', { mode: 'stitch', stitchDirection: 'vertical' }, {
    title: 'Combine images vertically', h1: 'Combine images vertically', tagline: 'Stack your pictures into one long image',
    description: 'Stack photos or screenshots into one long picture. Reorder them, set a gap and choose how to fit their widths.',
    answer: 'Combine two or more images in the order you set. Stack them vertically for a long screenshot, or lay them side by side. You can match their widths or heights, or keep each image at its own size. Add a gap to give each picture room.',
    steps: ['Choose the pictures to combine.', 'Put them in order and set the fit and spacing.', 'Combine and download one image.'],
    faq: [jpeg, { q: 'Can I keep each picture at its own size?', a: 'Choose Original sizes to centre each picture on the background. A combined picture beyond the size limit is scaled down.' },
      { q: 'Can I join screenshots side by side?', a: 'Choose Side by side. The fit options then match heights instead of widths.' }],
  });
  page('split-image-grid', { mode: 'split', grid: '3x3' }, {
    title: 'Split an image into a grid', h1: 'Split an image into tiles', tagline: 'Get numbered tiles and one ZIP',
    description: 'Cut an image into a grid of numbered tiles. Choose rows and columns or make square tiles, then download a ZIP.',
    answer: 'Split one picture into a grid and get numbered files in reading order. Download the tiles individually or together in a ZIP. Square tiles crop the picture around its centre before splitting. For a social grid, start with the last tile and post the rest in reverse order.',
    steps: ['Choose the picture to split.', 'Pick the grid or enter rows and columns.', 'Split the picture and download the ZIP.'],
    faq: [jpeg, { q: 'Which tile should I post first?', a: 'Social grids show the newest post first. Post the last numbered tile first and work backwards.' },
      { q: 'Where do uneven pixels go?', a: 'Any extra pixels go to the first rows and columns. Choose Square tiles for equal squares cut from the centre.' }],
  });

  Object.assign(manifest.content.en.paramLabels, {
    watermark: 'Add watermark', grayscale: 'Black and white', pad: 'Fit to shape', stitch: 'Combine images', split: 'Split image',
    outputFormat: 'Output format', outputQuality: 'Quality', auto: 'Auto',
    markText: 'Watermark text', markPosition: 'Position', markSize: 'Size (%)', markOpacity: 'Opacity',
    markColor: 'Text colour', markOutline: 'Outline text', markAngle: 'Angle', markSpacing: 'Spacing',
    'top-left': 'Top left', top: 'Top', 'top-right': 'Top right', left: 'Left', centre: 'Centre', right: 'Right',
    'bottom-left': 'Bottom left', bottom: 'Bottom', 'bottom-right': 'Bottom right', tiled: 'Tiled',
    '-30': '30° left', '-45': '45° left', sparse: 'Sparse', normal: 'Normal', dense: 'Dense',
    padMode: 'Padding', padRatio: 'Shape', padFill: 'Fill', padColor: 'Fill colour', borderSize: 'Thickness (%)',
    ratio: 'Fit to shape', border: 'Even border', colour: 'Solid colour', transparent: 'Clear',
    '4:5': '4:5', '3:4': '3:4', '2:3': '2:3', '9:16': '9:16', '3:2': '3:2',
    stitchDirection: 'Direction', stitchFit: 'Image fit', gap: 'Gap (px)', vertical: 'Vertical', horizontal: 'Side by side',
    smallest: 'Match smallest', largest: 'Match largest', none: 'Original sizes',
    grid: 'Grid', gridRows: 'Rows', gridCols: 'Columns', squareTiles: 'Make square tiles',
    '1x2': '1 × 2', '2x1': '2 × 1', '1x3': '1 × 3', '3x1': '3 × 1', '2x2': '2 × 2', '3x3': '3 × 3',
  });

  Object.assign(manifest.content.en.ui, {
    'action.watermark': 'Add watermark', 'actionHint.watermark': 'Put text on your pictures',
    'action.grayscale': 'Black and white', 'actionHint.grayscale': 'Turn colours into shades of grey',
    'action.pad': 'Fit to shape', 'actionHint.pad': 'Add space to fit a shape',
    'action.border': 'Add border', 'actionHint.border': 'Frame the whole picture',
    'action.stitch': 'Combine images', 'actionHint.stitch': 'Join pictures into one',
    'action.split': 'Split image', 'actionHint.split': 'Cut a picture into numbered tiles',
    'buttonPlain.watermark': 'Apply watermark', 'outcomePlain.watermark': 'Get a marked copy of each picture.',
    'buttonPlain.grayscale': 'Make grey copies', 'outcomePlain.grayscale': 'Get a grey copy of each picture.',
    'buttonPlain.pad': 'Apply padding', 'outcomePlain.pad': 'Get copies with space to fit the shape.',
    'buttonPlain.border': 'Apply border', 'outcomePlain.border': 'Get a framed copy of each picture.',
    'buttonPlain.stitch': 'Combine images', 'outcomePlain.stitch': 'Get one picture in the order shown.',
    'buttonPlain.split': 'Split image', 'outcomePlain.split': 'Get numbered tiles and one ZIP.',
    'extra.lock': 'No upload, no account',
    'extra.placeholder': 'For verification only',
    'extra.hex': 'Hex colour',
    'extra.background': 'Background colour',
    'extra.gridCustom': 'Custom grid',
    'extra.downloadZip': 'Download ZIP',
    'extra.add': 'Add files',
    'extra.removeSymbol': '×',
    'extra.remove': 'Remove {name}',
    'extra.earlier': 'Move up',
    'extra.later': 'Move down',
    'extra.reorder': 'Drag to reorder',
    'extra.sort': 'Sort by name',
    'extra.needTwo': 'Add another image to combine.',
    'extra.tiles': 'Tiles',
    'extra.result': 'Result',
    'extra.edited': 'Your edited images are ready.',
    'extra.batchSummary': '{converted} ready, {skipped} skipped.',
    'extra.previewFailed': 'Couldn’t show the preview. Check the image and settings.',
    'extra.scaled': 'The combined image was scaled down to fit.',
    'extra.jpegClear': 'Choose Auto, PNG or WebP for clear padding.',
    'option.outputFormat.auto': 'Keep the source format when possible.',
    'option.outputFormat.image/jpeg': 'Save JPEG with a white background.',
    'option.outputFormat.image/png': 'Keep clear areas and save without quality loss.',
    'option.outputFormat.image/webp': 'Keep clear areas and set the quality.',
    'option.markPosition.top-left': 'Place the text in the upper left corner.',
    'option.markPosition.top': 'Centre the text along the top.',
    'option.markPosition.top-right': 'Place the text in the upper right corner.',
    'option.markPosition.left': 'Centre the text along the left edge.',
    'option.markPosition.centre': 'Put the text in the middle.',
    'option.markPosition.right': 'Centre the text along the right edge.',
    'option.markPosition.bottom-left': 'Place the text in the lower left corner.',
    'option.markPosition.bottom': 'Centre the text along the bottom.',
    'option.markPosition.bottom-right': 'Place the text in the lower right corner.',
    'option.markPosition.tiled': 'Repeat the text across the picture.',
    'option.markAngle.0': 'Keep the repeated text level.',
    'option.markAngle.-30': 'Tilt the repeated text slightly.',
    'option.markAngle.-45': 'Tilt the repeated text further.',
    'option.markSpacing.sparse': 'Leave more space between marks.',
    'option.markSpacing.normal': 'Leave a moderate gap between marks.',
    'option.markSpacing.dense': 'Put the marks closer together.',
    'option.padMode.ratio': 'Add space to reach the chosen shape.',
    'option.padMode.border': 'Add the same thickness to each edge.',
    'option.padRatio.1:1': 'Make the width and height equal.',
    'option.padRatio.4:5': 'Make a slightly tall picture.',
    'option.padRatio.3:4': 'Use a classic portrait shape.',
    'option.padRatio.2:3': 'Use a tall photo shape.',
    'option.padRatio.9:16': 'Use a tall phone screen shape.',
    'option.padRatio.16:9': 'Use a widescreen shape.',
    'option.padRatio.4:3': 'Use a classic landscape shape.',
    'option.padRatio.3:2': 'Use a wide photo shape.',
    'option.padRatio.custom': 'Enter your own width and height ratio.',
    'option.padFill.colour': 'Fill the new space with a colour.',
    'option.padFill.transparent': 'Leave the new space clear.',
    'option.stitchDirection.vertical': 'Stack the pictures from top to bottom.',
    'option.stitchDirection.horizontal': 'Lay the pictures from left to right.',
    'option.stitchFit.smallest': 'Match the narrowest width or shortest height.',
    'option.stitchFit.largest': 'Match the widest width or tallest height.',
    'option.stitchFit.none': 'Centre each picture at its own size.',
    'option.grid.1x2': 'Cut one row of two tiles.',
    'option.grid.2x1': 'Cut two rows of one tile.',
    'option.grid.1x3': 'Cut one row of three tiles.',
    'option.grid.3x1': 'Cut three rows of one tile.',
    'option.grid.2x2': 'Cut four tiles in two rows.',
    'option.grid.3x3': 'Cut nine tiles in three rows.',
    'option.grid.custom': 'Enter your own row and column counts.',
  });
}
