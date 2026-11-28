import { addImageActions } from './extra-content.js';
import type { ToolManifest } from '@repo/core/contract';

export const engineErrorCodes = ['codec-unavailable','decode-unsupported','encode-unsupported','image-invalid','image-too-large','invalid-options','intake-invalid','cancelled','file-unavailable','file-not-found','internal-error','unknown-operation','svg-invalid'] as const;
const inputTypes = ['image/jpeg','image/png','image/webp','image/avif','image/gif'];
const outputTypes = ['image/jpeg','image/png','image/webp'];
export const manifest: ToolManifest = {
  id: 'image-convert', version: '0.1.0', category: 'images', status: 'beta',
  related: [],
  accepts: { types: inputTypes.slice(), extensions: ['.jpg','.jpeg','.png','.webp','.avif','.gif'], maxFiles: 50, maxBytes: 40 * 1048576 },
  actions: [{ id: 'convert', operation: 'convert', params: {}, accepts: inputTypes, minFiles: 1, maxFiles: 50, rank: 20 }],
  operations: [
    { id: 'convert', input: inputTypes, output: outputTypes, params: {
      format: { type: 'enum', values: outputTypes, default: 'image/jpeg' },
      quality: { type: 'number', min: 0, max: 1, step: 0.01, default: 0.85 },
      resize: { type: 'boolean', default: false },
      maxWidth: { type: 'number', min: 1, max: 20000, step: 1, default: 1920 },
      maxHeight: { type: 'number', min: 1, max: 20000, step: 1, default: 1080 },
      keepAspect: { type: 'boolean', default: true },
      background: { type: 'string', maxLength: 7, default: '#ffffff' },
    } },
    { id: 'bundle', input: outputTypes, output: ['application/zip'], params: {} },
    { id: 'capabilities', input: [], output: [], params: {} },
  ],
  features: [], freeLimits: { maxPixels: 40_000_000 }, requires: [], assets: [], network: 'none', samples: [], benchmarks: [],
  presets: [
  {
    "id": "png-to-jpg",
    "slug": "png-to-jpg",
    "params": {
      "format": "image/jpeg"
    },
    "content": {
      "en": {
        "title": "PNG to JPG",
        "h1": "PNG to JPG",
        "tagline": "Drop in PNGs, get JPGs",
        "description": "Convert PNG images to JPEG on your device. Choose a background for transparent areas and adjust JPEG quality before downloading."
      }
    }
  },
  {
    "id": "jpg-to-png",
    "slug": "jpg-to-png",
    "params": {
      "format": "image/png"
    },
    "content": {
      "en": {
        "title": "JPG to PNG",
        "h1": "JPG to PNG",
        "tagline": "Drop in JPGs, get PNGs",
        "description": "Create a PNG from a JPEG locally. PNG preserves the decoded pixels, but cannot recover detail already removed by JPEG compression."
      }
    }
  },
  {
    "id": "webp-to-jpg",
    "slug": "webp-to-jpg",
    "params": {
      "format": "image/jpeg"
    },
    "content": {
      "en": {
        "title": "WebP to JPG",
        "h1": "WebP to JPG",
        "tagline": "Drop in WebPs, get JPGs",
        "description": "Open WebP images with your browser decoder and save JPEG copies for apps that need them. Transparent pixels use your chosen background."
      }
    }
  },
  {
    "id": "jpg-to-webp",
    "slug": "jpg-to-webp",
    "params": {
      "format": "image/webp"
    },
    "content": {
      "en": {
        "title": "JPG to WebP",
        "h1": "JPG to WebP",
        "tagline": "Drop in JPGs, get WebPs",
        "description": "Convert JPEG photos to WebP with adjustable quality and optional resizing. WebP output is available only when your browser can encode it."
      }
    }
  },
  {
    "id": "png-to-webp",
    "slug": "png-to-webp",
    "params": {
      "format": "image/webp"
    },
    "content": {
      "en": {
        "title": "PNG to WebP",
        "h1": "PNG to WebP",
        "tagline": "Drop in PNGs, get WebPs",
        "description": "Convert PNG artwork to WebP while keeping transparency. WebP uses the selected quality setting; compare the result before downloading."
      }
    }
  },
  {
    "id": "compress-jpg",
    "slug": "compress-jpg",
    "params": {
      "format": "image/jpeg",
      "quality": 0.7
    },
    "content": {
      "en": {
        "title": "Compress JPG",
        "h1": "Compress JPG",
        "tagline": "Drop your JPGs and choose their quality",
        "description": "Reencode JPEG photos at your chosen quality. Compare the output size and preview; the result may be larger than the original."
      }
    }
  },
  {
    "id": "resize-image",
    "slug": "resize-image",
    "params": {
      "format": "image/png",
      "resize": true
    },
    "content": {
      "en": {
        "title": "Resize image",
        "h1": "Resize images",
        "tagline": "Drop your images and choose their size",
        "description": "Resize images to fit within your chosen dimensions, preserving aspect ratio and never enlarging the original. Set your limits before converting."
      }
    }
  }
],
  dependencies: [
    { name: '@fontsource-variable/bricolage-grotesque', spdx: 'OFL-1.1', url: 'https://fontsource.org/fonts/bricolage-grotesque', use: 'font' },
    { name: 'fflate', spdx: 'MIT', url: 'https://www.npmjs.com/package/fflate', use: 'runtime' },
    { name: 'react', spdx: 'MIT', url: 'https://github.com/facebook/react', use: 'runtime' },
  ],
  content: {
  "en": {
    "title": "Image converter",
    "h1": "Convert images",
    "tagline": "JPG, PNG or WebP, resized if you like",
    "description": "Convert images to JPG, PNG or WebP. Resize, compare previews and download images or a ZIP.",
    "answer": "This tool converts images to JPEG, PNG or WebP and optionally resizes them in a worker on the device without uploading files. Inputs include JPEG, PNG, WebP, AVIF and GIF when supported by the browser. Animated inputs use the first frame. HEIC and HEIF are not supported. Outputs omit source metadata and may lose detail.",
    "featureList": [
      "All features free",
      "No file uploads",
      "EXIF and GPS metadata removed"
    ],
    "steps": [
      "Open JPG, PNG or WebP; other formats depend on your browser.",
      "Choose a format and size, then convert.",
      "Compare the preview before downloading. Files may grow or lose detail."
    ],
    "faq": [
      {
        "q": "Which images can I open?",
        "a": "Open JPG, PNG and WebP, plus AVIF and GIF when your browser supports them. Animated images use the first frame; HEIC and HEIF are not supported."
      },
      {
        "q": "Do my images leave this device?",
        "a": "Images are processed in your browser. File names and contents are not uploaded or logged."
      },
      {
        "q": "What happens to EXIF and GPS?",
        "a": "Outputs use the image pixels without copying source metadata. Your browser may add basic format information."
      },
      {
        "q": "Can JPG keep transparency?",
        "a": "JPG fills transparent areas with your chosen background. PNG and WebP can keep them clear."
      },
      {
        "q": "Will resizing enlarge my image?",
        "a": "Resizing never makes an image wider or taller than the original. Keep proportions fits both limits; turning it off can stretch the image."
      },
      {
        "q": "Will the file get smaller?",
        "a": "Size depends on the image, format, quality and browser; a result may be larger. JPG and WebP can lose detail, so compare the preview."
      },
      {
        "q": "What if one image fails?",
        "a": "The other images keep going. Start over cancels the batch and clears its results."
      },
      {
        "q": "How large can an image be?",
        "a": "The limit is 40 million pixels, though browser memory may run out sooner. Resize larger images in another app first."
      },
      {
        "q": "Can I work offline?",
        "a": "Once the tool is ready, converting and making a ZIP need no connection. Keep this page open."
      }
    ],
    "paramLabels": {
      "format": "Output format",
      "image/jpeg": "JPEG",
      "image/png": "PNG",
      "image/webp": "WebP",
      "quality": "Quality",
      "resize": "Resize image",
      "maxWidth": "Maximum width in pixels",
      "maxHeight": "Maximum height in pixels",
      "keepAspect": "Keep proportions",
      "background": "JPEG background"
    },
    "ui": {
      "outcomeReady.convert": "You’ll get **{n} images** as {format}.",
      "outcomeReady.convertOne": "You’ll get **{n} image** as {format}.",
        "question.convert": "Which image type do you want?",
        "help.convert": "Choose JPG, PNG or WebP. Resize if you like.",
        "question.convertFixed": "Ready to convert to {format}?",
        "help.convertFixed": "Change the options below if you like.",
        "question.compress": "How much quality do you want to keep?",
        "help.compress": "Lower quality makes smaller files. Check the preview before you download.",
        "question.resize": "How big should the images be?",
        "help.resize": "Set the largest width and height. Smaller images stay as they are.",
        "buttonPlain.convert": "Convert images",
        "outcomePlain.convert": "You'll get **converted images**.",
        "done.convert": "Your files are ready.",
        "question.crop": "Which part do you want to keep?",
        "help.crop": "Set the crop area and shape. Check the preview before saving.",
        "buttonPlain.crop": "Save cropped image",
        "outcomePlain.crop": "You'll get **one PNG** of the area you keep.",
        "done.crop": "Your file is ready.",
        "question.rotate": "Which way should it face?",
        "help.rotate": "Turn or flip the image. Check the preview before saving.",
        "buttonPlain.rotate": "Save rotated image",
        "outcomePlain.rotate": "You'll get **one PNG** with your changes.",
        "done.rotate": "Your file is ready.",
        "question.svg": "How big should the PNG be?",
        "help.svg": "Set the width and height in pixels.",
        "buttonPlain.svg": "Make PNG",
        "outcomePlain.svg": "You'll get **one PNG** at your chosen size.",
        "done.svg": "Your file is ready.",
        "question.favicon": "Ready to make your site icons?",
        "help.favicon": "Icons are being prepared. Download the ZIP when ready.",
        "buttonPlain.favicon": "Make icons",
        "outcomePlain.favicon": "You'll get **one ZIP** with ICO, PNG icons and HTML.",
        "done.favicon": "Your files are ready.",
        "button.convert": "Make {n} images",
        "button.convertOne": "Make {n} image",
        "outcome.convert": "You'll get **up to {n} images** as {format}.",
        "outcome.convertOne": "You'll get **{n} image** as {format}, if supported.",

      "menuBadge": "IMG", "actionHint.convert": "JPG, PNG or WebP. Resize and compress too", "action.convert": "Convert images",
      "accountRequirement": "No account needed.",
      "browserStorage": "Temporary files use browser storage or page memory. Start over tries to clear them; closed tabs may leave files until a later visit. Paid access also stores licence and checkout data.",
      "workspace": "Your images",
      "convert": "Convert",
      "working": "Zapping…",
      "reset": "Start over",
      "download": "Download",
      "downloadSelected": "Download image",
      "downloadAll": "Download all",
      "settings": "Image settings",
      "before": "Original",
      "after": "Converted",
      "files": "Images",
      "inBoxOne": "{n} image in the box",
      "inBox": "{n} images in the box",
      "previewEmpty": "Convert to see the result.",
      "previewLoading": "Opening preview…",
      "progress": "File {done} of {total}",
      "batchSummary": "{converted} converted, {skipped} skipped",
      "fileProgress": "Progress for {name}",
      "decoding": "Opening…",
      "encoding": "Converting…",
      "checked": "Checked",
      "waiting": "Waiting",
      "complete": "{converted} converted",
      "failed": "Couldn't convert these",
      "decodes": "Can open",
      "encodes": "Can save",
      "detecting": "Checking formats…",
      "none": "None",
      "image/jpeg": "JPEG",
      "image/png": "PNG",
      "image/webp": "WebP",
      "image/avif": "AVIF",
      "image/gif": "GIF",
      "application/zip": "ZIP",
      "formatNote": "Animated images use the first frame. HEIC and HEIF are not supported.",
      "qualityNote": "Quality changes JPG and WebP. Check the preview; files may grow.",
      "byteSize": "{bytes} bytes",
      "byteSizeOne": "{bytes} byte",
      "larger": "Larger than the original",
      "dimensions": "{width} × {height} px",
      "select": "Preview {name}",
      "previewError": "Couldn't show the preview. You can still download the result.",
      "menuLine": "Change format, resize, download images",
      "bubbleIdle": "Drop your images",
      "dropHint": "JPG, PNG, WebP, AVIF or GIF",
      "done": "Done in {time}",
      "openGroup": "Open images",
      "unsupportedNext": "Choose a JPG, PNG or WebP image.",
      "sizeChange": "{before} → {after}",
      "compareHint": "Select one to compare",
      "option.resize": "Shrink to fit the width and height below. Smaller images stay as they are.",
      "changeFile": "Change file"
    },
    "sampleLabels": {},
    "featureLabels": {},
    "limitLabels": {
      "maxPixels": "Decoded images are limited to 40 million pixels."
    },
    "errorMessages": {
      "file-too-large": "This file exceeds the size limit. Choose a smaller file.",
      "too-many-files": "Too many files were chosen. Choose fewer files.",
      "export-failed": "Couldn't save the download. Try downloading again.",
      "codec-unavailable": "This browser can't convert images. Try a newer browser.",
      "decode-unsupported": "This browser can't open that format. Choose another image.",
      "encode-unsupported": "This browser can't save that format. Choose JPG or PNG.",
      "image-invalid": "Couldn't read this image. Choose another file.",
      "image-too-large": "This image exceeds the pixel limit. Resize it in another app first.",
      "invalid-options": "Those settings are not valid. Check the size, quality and background.",
      "intake-invalid": "Can't open these files. Choose fewer or smaller images.",
      "cancelled": "Conversion stopped. Start over when ready.",
      "file-unavailable": "The local file is unavailable. Choose it again.",
      "file-not-found": "The local file was removed. Choose it again.",
      "internal-error": "The images could not be processed. Try again.",
      "unknown-operation": "That action is not available. Start over."
    }
  }
},
};

// Wave 3 adds actions to the same image tool; the manifest remains serialisable data.
const rasterTypes = manifest.accepts.types.slice();
manifest.accepts.types.push('image/svg+xml');
manifest.accepts.extensions.push('.svg');
const editParams = {
  mode: { type: 'enum', values: ['convert','crop','rotate','svg','favicon'], default: 'convert' },
  aspect: { type: 'enum', values: ['free','1:1','4:3','16:9','custom'], default: 'free' },
  cropX: { type: 'number', min: 0, max: 99.99, default: 0 },
  cropY: { type: 'number', min: 0, max: 99.99, default: 0 },
  cropWidth: { type: 'number', min: 0.01, max: 100, default: 100 },
  cropHeight: { type: 'number', min: 0.01, max: 100, default: 100 },
  ratioWidth: { type: 'number', min: 1, max: 20000, default: 1 },
  ratioHeight: { type: 'number', min: 1, max: 20000, default: 1 },
  angle: { type: 'enum', values: ['0','90','180','270'], default: '0' },
  flipX: { type: 'boolean', default: false },
  flipY: { type: 'boolean', default: false },
  svgWidth: { type: 'number', min: 1, max: 20000, step: 1, default: 512 },
  svgHeight: { type: 'number', min: 1, max: 20000, step: 1, default: 512 },
} satisfies import('@repo/core/contract').ParamsSchema;
for (const id of ['crop','rotate','svg','favicon','preview']) manifest.operations.push({id,input:id==='svg'?['image/svg+xml']:manifest.accepts.types.slice(),output:id==='favicon'?['application/zip']:['image/png'],params:editParams});
Object.assign(manifest.content.en.paramLabels, {
  mode:'Action',convert:'Convert images',crop:'Crop image',rotate:'Rotate image',svg:'SVG to PNG',favicon:'Make favicon',
  aspect:'Crop shape',free:'Free crop','1:1':'Square','4:3':'4:3','16:9':'16:9',custom:'Custom ratio',
  cropX:'Left (%)',cropY:'Top (%)',cropWidth:'Width (%)',cropHeight:'Height (%)',ratioWidth:'Ratio width',ratioHeight:'Ratio height',
  angle:'Rotation','0':'No rotation','90':'90° clockwise','180':'180°','270':'90° counterclockwise',flipX:'Flip horizontally',flipY:'Flip vertically',svgWidth:'PNG width',svgHeight:'PNG height',
});
Object.assign(manifest.content.en.ui, {
  'image/svg+xml':'SVG',
  "actionHint.crop": "Trim the edges", 'action.crop':'Crop image',"actionHint.rotate": "Turn it or flip it", 'action.rotate':'Rotate image',"actionHint.svg": "A PNG at the pixel size you set", 'action.svg':'SVG to PNG',"actionHint.favicon": "Every icon size a site needs", 'action.favicon':'Make favicon',
  ready:'Ready',editComplete:'All yours.',apply:'Save image',makeFavicon:'Make favicon',livePreview:'Live preview',previewWorking:'Updating preview…',
  cropHelp:'Set the crop area in percentages. Choose a shape or enter a ratio.',
  rotateHelp:'Rotate in quarter turns, then flip horizontally or vertically.',
  svgHelp:'Choose the PNG size. Scripts, styles and external references are removed.',
  faviconHelp:'The ZIP includes an ICO, PNG icons and an HTML snippet.',
  faviconSnippet:'<link rel="icon" href="favicon.ico" sizes="16x16 32x32 48x48">\n<link rel="icon" type="image/png" sizes="32x32" href="icon-32.png">\n<link rel="apple-touch-icon" sizes="180x180" href="icon-180.png">\n',
});
manifest.content.en.errorMessages['svg-invalid']='Couldn’t read this SVG. Save a smaller, plain SVG first.';
manifest.actions.push({id:"crop",operation:"crop",params:{mode:"crop"},accepts:rasterTypes,minFiles:1,maxFiles:1,rank:40,presetId:"crop-image"});
manifest.presets.push({"id": "crop-image", "slug": "crop-image", "params": {"mode": "crop"}, "content": {"en": {"title": "Crop image", "h1": "Crop image", "tagline": "Keep the part you want", "description": "Crop an image with a free selection, square, 4:3, 16:9 or custom ratio. Adjust the area while a live preview shows the result.", "steps": ["Choose one image to crop.", "Set the area and crop shape.", "Save a PNG of the selected area."], "faq": [{"q": "Can I move the crop?", "a": "Use Left and Top to position it. Width and Height set the area as percentages."}]}}});
manifest.actions.push({id:"rotate",operation:"rotate",params:{mode:"rotate"},accepts:rasterTypes,minFiles:1,maxFiles:1,rank:41,presetId:"rotate-image"});
manifest.presets.push({"id": "rotate-image", "slug": "rotate-image", "params": {"mode": "rotate"}, "content": {"en": {"title": "Rotate image", "h1": "Rotate image", "tagline": "Turn it around or flip it over", "description": "Rotate an image in quarter turns or mirror it horizontally and vertically. Check the live preview, then save the transformed image as PNG.", "steps": ["Choose the image to turn.", "Set rotation and flip directions.", "Check the preview and save PNG."], "faq": [{"q": "Will the image be stretched?", "a": "Quarter turns and flips retain the selected pixels. The output is a PNG without source metadata."}]}}});
manifest.actions.push({id:"svg",operation:"svg",params:{mode:"svg"},accepts:['image/svg+xml'],minFiles:1,maxFiles:50,rank:42,presetId:"svg-to-png"});
manifest.presets.push({"id": "svg-to-png", "slug": "svg-to-png", "params": {"mode": "svg"}, "content": {"en": {"title": "SVG to PNG", "h1": "SVG to PNG", "tagline": "Give your SVG a pixel size", "description": "Render an SVG as PNG at the width and height you choose. Scripts, styles and external references are removed before the platform renders it.", "steps": ["Choose a plain SVG file.", "Set the PNG width and height.", "Review the rendered preview and save."], "faq": [{"q": "Will external pictures or fonts load?", "a": "External references, scripts and styles are removed. Save a self contained SVG using vector shapes and local text."}]}}});
manifest.actions.push({id:"favicon",operation:"favicon",params:{mode:"favicon"},accepts:rasterTypes,minFiles:1,maxFiles:1,rank:43,presetId:"favicon-generator"});
manifest.presets.push({"id": "favicon-generator", "slug": "favicon-generator", "params": {"mode": "favicon"}, "content": {"en": {"title": "Make a favicon", "h1": "Make a favicon", "tagline": "Give your site its small face", "description": "Create a favicon ZIP from one image. Get favicon.ico with 16×16, 32×32 and 48×48 icons, PNG sizes and a ready HTML snippet.", "steps": ["Choose one image for your icon.", "Review the image before making icons.", "Download and unpack the favicon ZIP."], "faq": [{"q": "What is in the ZIP?", "a": "It contains an ICO with 16×16, 32×32 and 48×48 images plus PNG sizes. The HTML snippet links the favicon and touch icon."}]}}});

// Installed production closure, checked by check:licenses.
for (const dependency of [{"name":"fflate","spdx":"MIT","url":"https://www.npmjs.com/package/fflate","use":"runtime"},{"name":"saxes","spdx":"ISC","url":"https://www.npmjs.com/package/saxes","use":"runtime"},{"name":"xmlchars","spdx":"MIT","url":"https://www.npmjs.com/package/xmlchars","use":"runtime"},{"name":"react","spdx":"MIT","url":"https://www.npmjs.com/package/react","use":"runtime"}] as const) if (!manifest.dependencies.some(item => item.name === dependency.name)) manifest.dependencies.push(dependency);

manifest.content.en.description='Convert, crop, rotate or flip images, render SVGs to PNG and make favicons. Preview changes and download results on your device.';
manifest.content.en.answer='Convert raster images, crop, rotate or flip them, render sanitised SVGs to PNG, or make favicon bundles on your device. A live preview shows crop and rotation changes before saving. Browser decoders determine supported raster formats; animations use the first frame. Outputs omit source metadata. HEIC and HEIF are not supported.';
manifest.content.en.faq.push({q:'Can I crop or rotate images?',a:'Choose Crop image or Rotate image after dropping one image. The live preview follows your settings before you save a PNG.'},{q:'Can I render SVGs?',a:'Choose SVG to PNG and set the output size. Scripts, styles and external references are removed before rendering; unsupported SVG features may be omitted.'},{q:'Can I make a favicon?',a:'Choose Make favicon after dropping one raster image. The ZIP contains an ICO, PNG sizes and an HTML snippet.'});

// Independent SVG jobs share the shell's worker runner and results ZIP.
manifest.content.en.ui['actionHint.svg'] = 'One PNG per file, plus a ZIP';
const svgPage = manifest.presets.find(preset => preset.id === 'svg-to-png')!.content.en!;
svgPage.description = 'Render an SVG as PNG at the width and height you choose. Scripts and external references are removed first. Several files arrive in a ZIP.';
svgPage.faq!.push({q:'Can I convert several SVG files?',a:'Each SVG is processed separately, in order. Download the PNGs individually or together in one ZIP.'},{q:'Will a broken SVG stop the rest?',a:'That file gets an error and the remaining files continue.'});

manifest.presets.find(preset=>preset.id==="svg-to-png")!.content.en!.answer = "SVG to PNG sanitizes SVG content on this device and renders PNG images using the selected dimensions. Scripts, event handlers, external images and external references are removed before decoding. Several SVG files run separately, producing individual PNG downloads and one ZIP. Failed files do not stop the others. Browser rendering and available memory can limit complex drawings.";

// Wave C: copy image containers without decoding or re-encoding their pixels.
const photoTypes=['image/jpeg','image/png','image/webp'];
manifest.operations.push({id:'photo-details',input:photoTypes,output:[],params:{}},{id:'remove-details',input:photoTypes,output:[...photoTypes,'application/zip'],params:{mode:{type:'enum',values:['convert','crop','rotate','svg','favicon','remove-details'],default:'convert'}}});
manifest.actions.push({id:'remove-details',operation:'remove-details',params:{mode:'remove-details'},accepts:photoTypes,minFiles:1,maxFiles:50,rank:44,presetId:'remove-exif'});
Object.assign(manifest.content.en.paramLabels,{'remove-details':'Remove photo details'});
Object.assign(manifest.content.en.ui,{
  'action.remove-details':'Remove photo details','actionHint.remove-details':'Keep the picture, remove hidden details',
  'question.remove-details':'Which details are in these photos?', 'help.remove-details':'Review what was found, then remove it. The picture stays unchanged.',
  'done.remove-details':'Your photos are ready.','button.remove-details':'Remove details',
  'outcome.remove-details':"You’ll get **photos without hidden details** in one ZIP.",
  'outcome.remove-detailsOne':"You’ll get **one photo without hidden details**.",
  photoWorkspace:'Photo details',photoFound:'Details found',photoRemoved:'The saved copy no longer carries the details listed here.',photoFallback:'photo',photoZip:'photos.zip',
  'photo.camera':'Camera','photo.date':'Date taken','photo.location':'Location present','photo.software':'Software','photo.comment':'Comment',
  photoYes:'Yes',photoNo:'No',photoUnknown:'Not found',photoOrientation:'Display orientation is kept. All other Exif details are removed.',
  retry:'Try again',
});
manifest.content.en.errorMessages['photo-invalid']='Couldn’t read this photo safely. Choose an intact JPEG, PNG or WebP.';
manifest.content.en.errorMessages['storage-required']='Local storage is unavailable or full. Free space and try again.';
for(const [id,title,h1,tagline,description,answer] of [
  ['remove-exif','Remove photo details','Remove photo details','Keep the picture, leave the details behind','Remove Exif, location, comments and other hidden metadata from JPEG, PNG and WebP photos without re-encoding. Review details first; batches download as ZIP.',
  'Remove photo details rewrites JPEG, PNG and WebP containers on your device without re-encoding image data. It removes Exif, XMP, comments and other supported metadata while retaining colour profiles and animation. JPEG display orientation is kept in a minimal Exif record. Review detected details before removal. Several photos produce one ZIP; damaged containers are rejected.'],
  ['remove-photo-location','Remove photo location','Remove photo location','Share the picture without its location','Check for photo location metadata, then remove it along with camera details and comments. JPEG, PNG and WebP image data stays unchanged.',
  'Remove photo location checks JPEG, PNG and WebP metadata on your device, then removes supported metadata containers without re-encoding the picture. GPS presence is shown before removal, alongside detected camera, date, software and comments. Colour profiles, animation and JPEG display orientation are preserved. Several photos download together as ZIP. Locations visible in the picture remain visible.'],
]){
  manifest.presets.push({id:id!,slug:id!,params:{mode:'remove-details'},content:{en:{title:title!,h1:h1!,tagline:tagline!,description:description!,answer:answer!,steps:['Choose JPEG, PNG or WebP photos.','Review details found before removing them.','Download the cleaned photo or ZIP.'],faq:[
    {q:id==='remove-exif'?'Does removal change the picture?':'Does this hide a location in the picture?',a:id==='remove-exif'?'Image data is copied without re-encoding. Colour profiles and animation chunks are retained.':'It removes hidden location metadata, not landmarks or text visible in the picture.'},
    {q:id==='remove-exif'?'Why can some Exif remain?':'Will my portrait turn sideways?',a:'A minimal JPEG Exif record preserves display orientation when needed. Camera, GPS, thumbnails and MakerNotes are removed.'},
    {q:id==='remove-exif'?'Which details are shown first?':'Can I clean a batch of photos?',a:id==='remove-exif'?'Recognised camera, date taken, software and comments are shown, together with location presence. Unrecognised metadata may be removed without appearing in this summary.':'Choose several JPEG, PNG or WebP photos for one ZIP. Unsupported formats stay in their selection group.'},
    {q:'Are broken photos repaired?',a:'Malformed containers are rejected before saving. Choose an intact original and try again.'},
  ]}}});
}
manifest.content.en.faq.push({q:'Can I remove photo details without converting?',a:'Choose Remove photo details for JPEG, PNG or WebP. It copies image data unchanged and shows detected details before removal.'});
for(const op of manifest.operations)if(op.params.mode?.type==='enum'&&!op.params.mode.values.includes('remove-details'))op.params.mode.values=[...op.params.mode.values,'remove-details'];

// Landing pages: each action page carries its own answer and questions (reviewer audit, 2026-11-17).
for (const [id, page] of Object.entries({"png-to-jpg": {"answer": "PNG to JPG converts PNG images to JPEG on this device without uploading them. Transparent areas are filled with the background colour you choose, because JPEG has no transparency. Set the JPEG quality, resize if needed and compare the preview. Several files convert together, with separate downloads and one ZIP. Source metadata is not copied.", "steps": ["Choose the PNG images to convert.", "Pick a background colour and JPEG quality.", "Compare the preview, then download the JPGs."], "faq": [{"q": "What happens to transparent areas?", "a": "JPEG has no transparency, so clear areas take the background colour you choose. White is the starting colour."}, {"q": "Will the JPG be smaller than the PNG?", "a": "Photos usually shrink, while flat artwork and screenshots can grow or show artefacts. Compare the size and preview before downloading."}, {"q": "Can I convert several PNGs at once?", "a": "Each file is converted separately, in order. Download them one by one or together in a ZIP."}]}, "jpg-to-png": {"answer": "JPG to PNG decodes JPEG images on this device and saves the same pixels as PNG without uploading them. PNG stores those pixels exactly, so no further detail is lost, but detail already removed by JPEG compression does not return. Files often grow. Several images convert together, with separate downloads and one ZIP. Source metadata is not copied.", "steps": ["Choose the JPG images to convert.", "Resize if you need smaller pictures.", "Compare the preview, then download the PNGs."], "faq": [{"q": "Does PNG improve the picture?", "a": "No. PNG keeps the decoded pixels exactly, but it cannot bring back detail that JPEG compression removed."}, {"q": "Why is the PNG larger?", "a": "PNG stores photo pixels without lossy compression, so photos usually take more space than the JPG."}, {"q": "Does the PNG get a transparent background?", "a": "No. A JPG has no transparency to keep, so the PNG is fully opaque."}]}, "webp-to-jpg": {"answer": "WebP to JPG opens WebP images with your browser's decoder and saves JPEG copies on this device, without uploads. Transparent pixels are filled with the background colour you choose. Set JPEG quality and optional resizing, then compare the preview. Animated WebP files use the first frame. Several images convert together, with separate downloads and one ZIP.", "steps": ["Choose the WebP images to convert.", "Pick a background colour and JPEG quality.", "Compare the preview, then download the JPGs."], "faq": [{"q": "Why convert WebP to JPG?", "a": "Some apps, printers and older software do not open WebP. JPG opens almost everywhere."}, {"q": "What about animated WebP?", "a": "Only the first frame is converted. The animation is not kept."}, {"q": "What happens to transparency?", "a": "Clear areas take the background colour you choose, because JPEG has no transparency."}]}, "jpg-to-webp": {"answer": "JPG to WebP re-encodes JPEG photos as WebP on this device, without uploading them. Choose the quality, resize if needed and compare the size and preview before downloading. WebP output depends on your browser's encoder, and the page says so when it is unavailable. Several photos convert together, with separate downloads and one ZIP.", "steps": ["Choose the JPG photos to convert.", "Set WebP quality and optional resizing.", "Compare size and preview, then download."], "faq": [{"q": "Will WebP be smaller than JPG?", "a": "Often, but not always. It depends on the photo, the quality you set and your browser's encoder, so compare the sizes shown."}, {"q": "Does every browser make WebP?", "a": "No. If your browser cannot encode WebP, the page tells you and offers the formats it can make."}, {"q": "Is quality lost?", "a": "WebP at these settings is lossy, and the source JPG was already compressed. Check the preview before you replace originals."}]}, "png-to-webp": {"answer": "PNG to WebP converts PNG artwork and screenshots to WebP on this device, without uploads, and keeps transparency. WebP uses the quality you choose, so fine detail can change; compare the preview and size before downloading. Output depends on your browser's WebP encoder. Several images convert together, with separate downloads and one ZIP.", "steps": ["Choose the PNG images to convert.", "Set WebP quality and optional resizing.", "Compare size and preview, then download."], "faq": [{"q": "Is transparency kept?", "a": "Yes. WebP supports transparency, so clear areas stay clear."}, {"q": "Does WebP change the picture?", "a": "It can. WebP uses the quality you choose, so sharp edges and small text can soften at low quality."}, {"q": "Why is WebP unavailable for me?", "a": "Your browser has no WebP encoder. Choose PNG or JPG, or open the page in a browser that can make WebP."}]}, "compress-jpg": {"answer": "Compress JPG re-encodes JPEG photos at the quality you choose, on this device and without uploads. Lower quality gives smaller files and more visible artefacts. The page shows the new size beside a preview, and a result can be larger than the original when the source was already compressed. Resizing reduces size further. Metadata is not copied.", "steps": ["Choose the JPG photos to compress.", "Lower the quality or turn on resizing.", "Compare size and preview, then download."], "faq": [{"q": "How do I get a smaller JPG?", "a": "Lower the quality, or turn on resizing and set smaller limits. Both changes show in the preview before you download."}, {"q": "Why did my file get bigger?", "a": "The original was already compressed more than your chosen quality. Lower the quality or keep the original."}, {"q": "Does compression remove EXIF and GPS?", "a": "Yes. The new file is written from the pixels and source metadata is not copied."}]}, "resize-image": {"answer": "Resize image scales pictures down to fit inside the width and height you set, on this device and without uploads. Proportions are kept unless you turn that off, and an image is never enlarged beyond its original size. Save as JPG, PNG or WebP. Several images resize together, with separate downloads and one ZIP.", "steps": ["Choose the images to resize.", "Set the largest width and height.", "Compare the preview, then download."], "faq": [{"q": "Will my picture be stretched?", "a": "Not while Keep proportions is on. The picture is scaled to fit inside both limits."}, {"q": "Can I make an image bigger?", "a": "No. Resizing only reduces; a picture already inside your limits keeps its size."}, {"q": "Can I resize a whole folder of pictures?", "a": "Drop the images together. Each one is resized with the same limits and can be downloaded alone or in a ZIP."}]}, "crop-image": {"answer": "Crop image trims one picture to the area you select, on this device and without uploads. Drag a free selection or lock it to square, 4:3, 16:9 or a custom ratio, and watch the live preview as you adjust. The result is saved as a PNG, so the kept area is not compressed again. Source metadata is not copied.", "faq": [{"q": "Which shapes can I crop to?", "a": "Free selection, square, 4:3, 16:9 or a ratio you enter. The selection keeps that shape while you drag."}, {"q": "Does cropping lower the quality?", "a": "The kept pixels are saved as PNG without lossy compression. The picture is smaller only because the trimmed area is gone."}]}, "rotate-image": {"answer": "Rotate image turns one picture in quarter turns or mirrors it horizontally or vertically, on this device and without uploads. A live preview shows the result before you save. The output is a PNG written from the turned pixels, so nothing is compressed again. Source metadata, including any orientation tag, is not copied.", "faq": [{"q": "Can I flip a picture as well as turn it?", "a": "Yes. Mirror it horizontally or vertically, alone or together with a quarter turn."}, {"q": "Why is the result a PNG?", "a": "PNG saves the turned pixels without lossy compression. Convert it afterwards if you need JPG or WebP."}]}, "favicon-generator": {"answer": "Make a favicon turns one image into a favicon bundle on this device, without uploads. The ZIP holds favicon.ico with 16×16, 32×32 and 48×48 icons, PNG sizes including a touch icon, and an HTML snippet to paste into your page head. Start from a square image; other shapes are fitted into the square.", "faq": [{"q": "What is inside the ZIP?", "a": "A favicon.ico with three sizes, PNG icons and an HTML snippet. Copy the files to your site and paste the snippet into the page head."}, {"q": "Which image should I start from?", "a": "A square picture with a simple shape stays readable at small sizes. PNG with transparency keeps the corners clear."}]}} as Record<string,{answer?:string;steps?:string[];faq:{q:string;a:string}[]}>)) {
  const content = manifest.presets.find(preset => preset.id === id)!.content.en!;
  if (page.answer) content.answer = page.answer;
  if (page.steps) content.steps = page.steps;
  content.faq = [...(content.faq ?? []), ...page.faq];
}

addImageActions(manifest, rasterTypes);
