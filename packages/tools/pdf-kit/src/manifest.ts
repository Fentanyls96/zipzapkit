import type { ToolManifest, ParamsSchema } from '@repo/core/contract';
import { fonts } from './fonts.js';
import { upgradeModes, upgradeParams, upgradeActions, upgradePresets, upgradeUi, upgradeLabels } from './upgrade.js';
export const engineErrorCodes = ["wrong-password", "password-required", "signature-required", "font-unavailable", "unsupported-text", "locked-pdf", "invalid-pdf", "file-too-large", "page-limit", "too-many-files", "invalid-ranges", "invalid-options", "empty-pages", "no-text-layer", "raster-unavailable", "codec-unavailable", "render-too-large", "image-invalid", "cancelled", "file-unavailable", "file-not-found", "internal-error", "unknown-operation", "export-failed"] as const;
const parameters: ParamsSchema = {
  ...upgradeParams,
  "mode": {
    "type": "enum",
    "values": [
      ...upgradeModes,
      "merge",
      "split",
      "organise",
      "images",
      "from-images",
      "text"
    ],
    "default": "organise"
  },
  "intent": {
    "type": "enum",
    "values": [
      "all",
      "remove",
      "extract",
      "rotate"
    ],
    "default": "all"
  },
  "ranges": {
    "type": "string",
    "maxLength": 20000,
    "default": ""
  },
  "splitMode": {
    "type": "enum",
    "values": [
      "ranges",
      "every"
    ],
    "default": "ranges"
  },
  "every": {
    "type": "number",
    "min": 1,
    "max": 2000,
    "step": 1,
    "default": 1
  },
  "format": {
    "type": "enum",
    "values": [
      "image/png",
      "image/jpeg"
    ],
    "default": "image/png"
  },
  "scale": {
    "type": "number",
    "min": 0.25,
    "max": 4,
    "step": 0.25,
    "default": 1.5
  },
  "pageSize": {
    "type": "enum",
    "values": [
      "fit",
      "a4",
      "letter"
    ],
    "default": "fit"
  },
  "margin": {
    "type": "number",
    "min": 0,
    "max": 144,
    "step": 1,
    "default": 0
  },
  "pages": {
    "type": "string",
    "maxLength": 64000,
    "default": "",
    "url": false
  },
  "page": {
    "type": "number",
    "min": 1,
    "max": 2000,
    "step": 1,
    "default": 1
  }
};
export const manifest: ToolManifest = {
  "id": "pdf-kit",
  "version": "0.1.0",
  "category": "documents",
  "status": "beta",
  "related": [
    "bank-pdf-to-excel",
    "image-convert"
  ],
  "accepts": {
    "types": [
      "application/pdf",
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/avif",
      "image/gif"
    ],
    "extensions": [
      ".pdf",
      ".jpg",
      ".jpeg",
      ".png",
      ".webp",
      ".avif",
      ".gif"
    ],
    "maxFiles": 100,
    "maxBytes": 200000000
  },
  "actions": [
    {
      "id": "merge",
      "operation": "merge",
      "params": {
        "mode": "merge"
      },
      "accepts": [
        "application/pdf"
      ,
        "image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"
      ],
      "minFiles": 2,
      "maxFiles": 50,
      "rank": 30,
      "presetId": "merge-pdf-images"
    },
    {
      "id": "split",
      "operation": "split",
      "params": {
        "mode": "split"
      },
      "accepts": [
        "application/pdf"
      ],
      "minFiles": 1,
      "maxFiles": 1,
      "rank": 40,
      "presetId": "split-pdf"
    },
    {
      "id": "organise",
      "operation": "organise",
      "params": {
        "mode": "organise"
      },
      "accepts": [
        "application/pdf"
      ],
      "minFiles": 1,
      "maxFiles": 1,
      "rank": 50,
      "presetId": "organize-pdf"
    },
    {
      "id": "images",
      "operation": "images",
      "params": {
        "mode": "images",
        "format": "image/png"
      },
      "accepts": [
        "application/pdf"
      ],
      "minFiles": 1,
      "maxFiles": 10,
      "rank": 60,
      "presetId": "pdf-to-png"
    },
    {
      "id": "from-images",
      "operation": "from-images",
      "params": {
        "mode": "from-images"
      },
      "accepts": [
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/avif",
        "image/gif"
      ],
      "minFiles": 1,
      "maxFiles": 100,
      "rank": 70,
      "presetId": "jpg-to-pdf"
    },
    {
      "id": "text",
      "operation": "text",
      "params": {
        "mode": "text"
      },
      "accepts": [
        "application/pdf"
      ],
      "minFiles": 1,
      "maxFiles": 50,
      "rank": 80,
      "presetId": "pdf-to-text"
    },
    {
      "id": "remove",
      "operation": "organise",
      "params": {
        "mode": "organise",
        "intent": "remove"
      },
      "accepts": [
        "application/pdf"
      ],
      "minFiles": 1,
      "maxFiles": 1,
      "rank": 90,
      "presetId": "delete-pdf-pages"
    },
    {
      "id": "extract",
      "operation": "split",
      "params": {
        "mode": "split",
        "intent": "extract"
      },
      "accepts": [
        "application/pdf"
      ],
      "minFiles": 1,
      "maxFiles": 1,
      "rank": 100,
      "presetId": "extract-pdf-pages"
    }
    ,...upgradeActions
  ],
  "operations": [
    ...upgradeModes.map(id=>({id,input:["application/pdf"],output:["application/pdf"],params:parameters})),
    {id:"preview",input:["application/pdf"],output:["image/png"],params:parameters},
    {id:"signature",input:[],output:[],params:parameters},
    {
      "id": "merge",
      "input": [
        "application/pdf"
      ,
        "image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"
      ],
      "output": [
        "application/pdf"
      ],
      "params": parameters
    },
    {
      "id": "split",
      "input": [
        "application/pdf"
      ],
      "output": [
        "application/pdf",
        "application/zip"
      ],
      "params": parameters
    },
    {
      "id": "organise",
      "input": [
        "application/pdf"
      ],
      "output": [
        "application/pdf"
      ],
      "params": parameters
    },
    {
      "id": "images",
      "input": [
        "application/pdf"
      ],
      "output": [
        "application/zip"
      ],
      "params": parameters
    },
    {
      "id": "from-images",
      "input": [
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/avif",
        "image/gif"
      ],
      "output": [
        "application/pdf"
      ],
      "params": parameters
    },
    {
      "id": "text",
      "input": [
        "application/pdf"
      ],
      "output": [
        "text/plain"
      ],
      "params": parameters
    },
    {
      "id": "inspect",
      "input": [
        "application/pdf"
      ],
      "output": [
        "application/x-pdf-pages+json"
      ],
      "params": parameters
    },
    {
      "id": "thumbnail",
      "input": [
        "application/pdf"
      ],
      "output": [
        "image/png"
      ],
      "params": parameters
    }
  ],
  "features": [],
  "freeLimits": {
    "totalPages": 2000,
    "maxRenderedPixels": 40000000,
    signatureBytes:10000000,
    lightPixelsPerInch:200,balancedPixelsPerInch:144,strongPixelsPerInch:96,
    lightQuality:0.85,balancedQuality:0.72,strongQuality:0.55
  },
  "requires": [],
  "assets": fonts,
  "network": "none",
  "samples": [],
  "presets": [
    ...upgradePresets,
{
  "id": "merge-pdf-images",
  "slug": "merge-pdf-and-images",
  "params": {
    "mode": "merge"
  },
  "content": {
    "en": {
      "title": "Merge PDFs and images",
      "h1": "Merge PDFs and images.",
      "tagline": "Put documents and pictures in one PDF.",
      "description": "Combine PDFs, JPG, PNG, WebP, AVIF and GIF images into one PDF in your chosen order. Set page size and margins for pictures; PDF pages keep their original geometry.",
      "answer": "Merge PDFs and images combines documents and pictures into one PDF on this device. PDF pages keep their content, sizes and rotations; JPG and PNG pictures are embedded directly. Other supported images use the browser codec. Reorder files and choose picture page size and margins. Locked PDFs and HEIC images are not supported.",
      "steps": [
        "Choose PDFs and supported images together.",
        "Put files in order; choose page size and margins for pictures.",
        "Merge the files, then download one PDF."
      ],
      "faq": [
        {
          "q": "Do picture settings resize PDF pages?",
          "a": "No. Page size and margins apply to pictures; existing PDF pages keep their geometry."
        },
        {
          "q": "Are JPG and PNG pictures re-encoded?",
          "a": "JPG and PNG pictures are embedded directly. WebP, AVIF and GIF use the browser codec; animated images contribute one still frame."
        },
        {
          "q": "What order will the pages use?",
          "a": "Files follow the listed order. All pages from each PDF stay together; each picture adds one page."
        },
        {
          "q": "How many files can I merge?",
          "a": "Choose 2 to 50 files, up to 200 MB each and 2000 pages total. Available browser memory may limit large jobs sooner."
        }
      ]
    }
  }
},
    {
      "id": "merge-pdf",
      "slug": "merge-pdf",
      "params": {
        "mode": "merge"
      },
      "content": {
        "en": {
          "title": "Merge PDFs",
          "h1": "Merge PDFs.",
          "tagline": "Put your PDFs in order.",
          "description": "Combine PDFs into one file on your device. Reorder files before merging; page sizes, rotations and selectable text stay with their pages.",
          "answer": "Merge PDFs joins the pages of your chosen PDFs into one document on this device. Drag files into order or use the movement buttons before merging. Each page keeps its original size, rotation and selectable text. Use Unlock first for locked PDFs before merging them.",
          "steps": [
            "Choose the PDFs to join.",
            "Put the files in order, then merge.",
            "Download one PDF with all their pages."
          ],
          "faq": [
            {
              "q": "Which order will the pages use?",
              "a": "Files follow the order shown in the workspace. Pages within each file keep their original order."
            },
            {
              "q": "Will the text stay selectable?",
              "a": "Merging copies the PDF pages without making pictures. Existing text stays with its page."
            },
            {
              "q": "What are the limits?",
              "a": "Each file can be up to 200 MB, with 2000 pages total. Browser memory may run out sooner."
            },
            {
              "q": "Can I work offline?",
              "a": "After this tool is ready, processing needs no connection. Keep the page open."
            }
          ]
        }
      }
    },
    {
      "id": "split-pdf",
      "slug": "split-pdf",
      "params": {
        "mode": "split"
      },
      "content": {
        "en": {
          "title": "Split PDF",
          "h1": "Split PDF.",
          "tagline": "Choose the pages. Save the pieces.",
          "description": "Split a PDF by page ranges or every N pages. Download one PDF or a ZIP of separate pieces, with the original page sizes.",
          "answer": "Split PDF saves pieces of one PDF on this device. Enter comma separated page ranges to make one file per range, or split after each chosen number of pages. Several pieces arrive in a ZIP. The pages retain their sizes, rotation flags and existing text layers.",
          "steps": [
            "Choose one PDF to split.",
            "Enter page ranges or choose pages per file.",
            "Download the PDF or ZIP of pieces."
          ],
          "faq": [
            {
              "q": "How do ranges work?",
              "a": "Each comma separated range becomes a separate PDF. An open range such as 10- continues to the final page."
            },
            {
              "q": "What happens to overlapping ranges?",
              "a": "Overlapping, reversed and out of range page numbers are rejected. Change the ranges before splitting."
            },
            {
              "q": "What are the limits?",
              "a": "Each file can be up to 200 MB, with 2000 pages total. Browser memory may run out sooner."
            },
            {
              "q": "Can I work offline?",
              "a": "After this tool is ready, processing needs no connection. Keep the page open."
            }
          ]
        }
      }
    },
    {
      "id": "organize-pdf",
      "slug": "organize-pdf",
      "params": {
        "mode": "organise"
      },
      "content": {
        "en": {
          "title": "Organise PDF",
          "h1": "Organise PDF.",
          "tagline": "Put every page in place.",
          "description": "Reorder, rotate, delete or duplicate PDF pages. Lazy page previews help you choose; saving keeps the original vector page contents and text.",
          "answer": "Organise PDF lets you arrange the pages of one PDF on this device. Use page previews to reorder, rotate, duplicate or remove pages before saving a copy. Only the previews are rendered as pictures. The saved PDF keeps the source page contents, sizes and existing selectable text.",
          "steps": [
            "Choose a PDF and open its page previews.",
            "Move, rotate, duplicate or remove pages.",
            "Save the arrangement as a new PDF."
          ],
          "faq": [
            {
              "q": "Can I move pages with a keyboard?",
              "a": "Use Move before and Move after on each page. Alt with Left or Right also moves the focused page."
            },
            {
              "q": "Does removing a page change my original?",
              "a": "Edits are saved into a new PDF. Your original file is kept."
            },
            {
              "q": "What are the limits?",
              "a": "Each file can be up to 200 MB, with 2000 pages total. Browser memory may run out sooner."
            },
            {
              "q": "Can I work offline?",
              "a": "After this tool is ready, processing needs no connection. Keep the page open."
            }
          ]
        }
      }
    },
    {
      "id": "rotate-pdf",
      "slug": "rotate-pdf",
      "params": {
        "mode": "organise",
        "intent": "rotate"
      },
      "content": {
        "en": {
          "title": "Rotate PDF",
          "h1": "Rotate PDF.",
          "tagline": "Turn your pages the right way.",
          "description": "Rotate selected PDF pages in quarter turns and save a copy. Existing rotation flags and mixed page sizes are preserved while applying your changes.",
          "answer": "Rotate PDF turns individual pages in quarter turns before saving a new PDF on this device. Each turn is added to the page’s existing rotation. Page dimensions and contents are copied without rendering them into pictures. Review the previews, then save the pages with their text still selectable.",
          "steps": [
            "Choose the PDF with turned pages.",
            "Rotate each page until it faces the right way.",
            "Save a copy with those rotations."
          ],
          "faq": [
            {
              "q": "How much does each turn rotate?",
              "a": "Rotate page adds a quarter turn clockwise. Use it again to turn the page further."
            },
            {
              "q": "Will the page size change?",
              "a": "Rotating changes its rotation flag. Its page dimensions and contents stay with the page."
            },
            {
              "q": "What are the limits?",
              "a": "Each file can be up to 200 MB, with 2000 pages total. Browser memory may run out sooner."
            },
            {
              "q": "Can I work offline?",
              "a": "After this tool is ready, processing needs no connection. Keep the page open."
            }
          ]
        }
      }
    },
    {
      "id": "delete-pdf-pages",
      "slug": "delete-pdf-pages",
      "params": {
        "mode": "organise",
        "intent": "remove"
      },
      "content": {
        "en": {
          "title": "Delete PDF pages",
          "h1": "Delete PDF pages.",
          "tagline": "Remove the pages you don’t need.",
          "description": "Remove pages from a PDF using page previews. Review the remaining pages before saving a copy, keeping text selectable and page sizes unchanged.",
          "answer": "Delete PDF pages removes the pages you choose from one PDF on this device. Review the page previews and remove unwanted pages before saving a copy. The remaining pages retain their original sizes, rotations and selectable text. At least one page must remain in the saved document.",
          "steps": [
            "Open the PDF and find the unwanted pages.",
            "Remove them and check what remains.",
            "Save the remaining pages into a new PDF."
          ],
          "faq": [
            {
              "q": "Can I remove every page?",
              "a": "A saved PDF must keep at least one page. Start over to discard an empty arrangement."
            },
            {
              "q": "Can I check which pages remain?",
              "a": "The workspace shows the remaining page previews and removal count. Review these before saving."
            },
            {
              "q": "What are the limits?",
              "a": "Each file can be up to 200 MB, with 2000 pages total. Browser memory may run out sooner."
            },
            {
              "q": "Can I work offline?",
              "a": "After this tool is ready, processing needs no connection. Keep the page open."
            }
          ]
        }
      }
    },
    {
      "id": "extract-pdf-pages",
      "slug": "extract-pdf-pages",
      "params": {
        "mode": "split",
        "intent": "extract"
      },
      "content": {
        "en": {
          "title": "Extract PDF pages",
          "h1": "Extract PDF pages.",
          "tagline": "Keep the pages you need.",
          "description": "Extract selected PDF page ranges into one PDF. Enter ranges such as 1-3, 7, 10- and keep those pages in the order you choose.",
          "answer": "Extract PDF pages copies selected ranges from one PDF into a new document on this device. Enter the ranges in the order you want them to appear. All selected ranges are combined into one PDF. Each copied page retains its original size, rotation flag and existing selectable text.",
          "steps": [
            "Open the PDF containing the pages you need.",
            "Enter the ranges to keep, in your chosen order.",
            "Extract and download one PDF."
          ],
          "faq": [
            {
              "q": "Do separate ranges become separate files?",
              "a": "Extract combines your selected ranges into one PDF. Use Split PDF to make separate pieces instead."
            },
            {
              "q": "Can I change the order with ranges?",
              "a": "Ranges follow the order you enter. Repeated or overlapping page numbers are rejected."
            },
            {
              "q": "What are the limits?",
              "a": "Each file can be up to 200 MB, with 2000 pages total. Browser memory may run out sooner."
            },
            {
              "q": "Can I work offline?",
              "a": "After this tool is ready, processing needs no connection. Keep the page open."
            }
          ]
        }
      }
    },
    {
      "id": "pdf-to-jpg",
      "slug": "pdf-to-jpg",
      "params": {
        "mode": "images",
        "format": "image/jpeg"
      },
      "content": {
        "en": {
          "title": "PDF to JPG",
          "h1": "PDF to JPG.",
          "tagline": "Get a JPG for each page.",
          "description": "Render PDF pages as JPG images on your device. Choose a scale before creating a ZIP; JPG fills transparent areas with white.",
          "answer": "PDF to JPG renders each page of your PDFs into a JPEG image on this device. Choose a scale before making the images. Page rotation is included, and the background is white. JPEG can lose detail and cannot retain selectable text. Images arrive together in a ZIP with separate page names.",
          "steps": [
            "Choose the PDFs to turn into JPGs.",
            "Choose an image scale and make the images.",
            "Download the ZIP and open its page images."
          ],
          "faq": [
            {
              "q": "Will JPG keep selectable text?",
              "a": "JPG is a picture of the page. Keep the PDF if you need selectable text."
            },
            {
              "q": "How are the pictures named?",
              "a": "Each name includes the file’s position and page number. This keeps page names separate across multiple PDFs."
            },
            {
              "q": "What are the limits?",
              "a": "Each file can be up to 200 MB, with 2000 pages total. Browser memory may run out sooner."
            },
            {
              "q": "Can I work offline?",
              "a": "After this tool is ready, processing needs no connection. Keep the page open."
            }
          ]
        }
      }
    },
    {
      "id": "pdf-to-png",
      "slug": "pdf-to-png",
      "params": {
        "mode": "images",
        "format": "image/png"
      },
      "content": {
        "en": {
          "title": "PDF to PNG",
          "h1": "PDF to PNG.",
          "tagline": "Get a PNG for each page.",
          "description": "Save each PDF page as a PNG image in a ZIP. Choose the rendering scale; pages are rendered one at a time on your device.",
          "answer": "PDF to PNG renders your PDF pages into PNG images on this device. Choose the rendering scale before making the images. Each picture includes the page’s rotation and uses a white background. Pages are processed individually, and the encoded images arrive together in a ZIP. Selectable text remains in the original PDF.",
          "steps": [
            "Choose the PDFs to turn into PNGs.",
            "Choose a scale for the page images.",
            "Download the ZIP containing the PNG pages."
          ],
          "faq": [
            {
              "q": "Does the scale change the PDF?",
              "a": "Scale changes the dimensions of the rendered images. The original PDF is kept."
            },
            {
              "q": "Why might a page exceed the image limit?",
              "a": "Larger pages and scales use more pixels. Choose a smaller scale when the limit is reached."
            },
            {
              "q": "What are the limits?",
              "a": "Each file can be up to 200 MB, with 2000 pages total. Browser memory may run out sooner."
            },
            {
              "q": "Can I work offline?",
              "a": "After this tool is ready, processing needs no connection. Keep the page open."
            }
          ]
        }
      }
    },
    {
      "id": "jpg-to-pdf",
      "slug": "jpg-to-pdf",
      "params": {
        "mode": "from-images"
      },
      "content": {
        "en": {
          "title": "JPG to PDF",
          "h1": "JPG to PDF.",
          "tagline": "Put your photos into one PDF.",
          "description": "Combine JPG photos into a PDF in your chosen order. Use each image’s size or choose A4 or Letter paper with margins.",
          "answer": "JPG to PDF places your photos into one PDF on this device. Arrange the images before saving, with one image on each page. Fit to image uses each picture’s dimensions; A4 and Letter fit it onto paper. Margins leave space around the image, and proportions are kept while fitting.",
          "steps": [
            "Choose the JPG photos to bring together.",
            "Put them in order and choose a page size.",
            "Make and download one PDF."
          ],
          "faq": [
            {
              "q": "Will each photo get its own page?",
              "a": "Each image becomes a separate page in the displayed order. Use the movement buttons or drag files to rearrange them."
            },
            {
              "q": "What do the paper sizes do?",
              "a": "A4 and Letter centre each image within the selected margins. Fit to image uses the picture’s dimensions plus margins."
            },
            {
              "q": "What are the limits?",
              "a": "Each file can be up to 200 MB, with 2000 pages total. Browser memory may run out sooner."
            },
            {
              "q": "Can I work offline?",
              "a": "After this tool is ready, processing needs no connection. Keep the page open."
            }
          ]
        }
      }
    },
    {
      "id": "png-to-pdf",
      "slug": "png-to-pdf",
      "params": {
        "mode": "from-images"
      },
      "content": {
        "en": {
          "title": "PNG to PDF",
          "h1": "PNG to PDF.",
          "tagline": "Put your pictures into one PDF.",
          "description": "Create a PDF from PNG images on your device. Reorder pictures, choose paper size and margins, and keep PNG transparency in the resulting pages.",
          "answer": "PNG to PDF puts your pictures into one PDF on this device, with one image per page. Rearrange the images and choose fit to image, A4 or Letter before saving. PNG transparency is retained in the PDF image. Margins add space around the picture, and fitting keeps its proportions.",
          "steps": [
            "Choose the PNG pictures for your PDF.",
            "Arrange them, then choose paper and margins.",
            "Make the PDF and download a copy."
          ],
          "faq": [
            {
              "q": "Can PNG transparency stay in the PDF?",
              "a": "PNG images keep their transparency when embedded. A PDF viewer may show a white page behind them."
            },
            {
              "q": "Can I mix image sizes?",
              "a": "Fit to image gives each picture its own page dimensions. A4 or Letter uses the same paper size throughout."
            },
            {
              "q": "What are the limits?",
              "a": "Each file can be up to 200 MB, with 2000 pages total. Browser memory may run out sooner."
            },
            {
              "q": "Can I work offline?",
              "a": "After this tool is ready, processing needs no connection. Keep the page open."
            }
          ]
        }
      }
    },
    {
      "id": "pdf-to-text",
      "slug": "pdf-to-text",
      "params": {
        "mode": "text"
      },
      "content": {
        "en": {
          "title": "PDF to text",
          "h1": "PDF to text.",
          "tagline": "Get the words from your PDF.",
          "description": "Extract an existing PDF text layer into a text file with page markers. Scanned text and OCR are not supported. Choose one file or several; get separate results and a ZIP.",
          "answer": "PDF to text reads existing text layers on this device, one PDF at a time. Each result contains page markers and page breaks; reading order may need review. Choose several files for separate downloads and one ZIP. Failed files do not stop the others. Scanned text and OCR are not supported.",
          "steps": [
            "Choose a PDF with an existing text layer.",
            "Get the text and download the text file.",
            "Check its reading order against the original pages."
          ],
          "faq": [
            {"q":"Can I choose several files?","a":"Each file is processed separately in order. Download individual results or one ZIP."},
            {"q":"What if one file cannot be read?","a":"That file gets its own error. The other files continue."},

            {
              "q": "What words can I get?",
              "a": "An existing text layer can be extracted. Scanned text and OCR are not supported."
            },
            {
              "q": "Will columns stay in the same layout?",
              "a": "Text is saved as plain text with page breaks. Check the reading order against the original PDF."
            },
            {
              "q": "What are the limits?",
              "a": "Each file can be up to 200 MB, with 2000 pages total. Browser memory may run out sooner."
            },
            {
              "q": "Can I work offline?",
              "a": "After this tool is ready, processing needs no connection. Keep the page open."
            }
          ]
        }
      }
    }
  ],
  "benchmarks": [],
  "dependencies": [
    {
      "name": "saxes",
      "spdx": "ISC",
      "url": "https://www.npmjs.com/package/saxes",
      "use": "runtime"
    },
    {
      "name": "xmlchars",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/xmlchars",
      "use": "runtime"
    },
    {name:"culori",spdx:"MIT",url:"https://www.npmjs.com/package/culori",use:"runtime"},
    {name:"node-html-better-parser",spdx:"MIT",url:"https://www.npmjs.com/package/node-html-better-parser",use:"runtime"},
    {name:"html-entities",spdx:"MIT",url:"https://www.npmjs.com/package/html-entities",use:"runtime"},
    {name:"@cantoo/fontkit",spdx:"MIT",url:"https://www.npmjs.com/package/@cantoo/fontkit",use:"runtime"},
    {name:"brotli",spdx:"MIT",url:"https://www.npmjs.com/package/brotli",use:"runtime"},
    {name:"base64-js",spdx:"MIT",url:"https://www.npmjs.com/package/base64-js",use:"runtime"},
    {name:"dfa",spdx:"MIT",url:"https://www.npmjs.com/package/dfa",use:"runtime"},
    {name:"restructure",spdx:"MIT",url:"https://www.npmjs.com/package/restructure",use:"runtime"},

    {
      "name": "PDF.js character maps",
      "spdx": "BSD-3-Clause",
      "url": "https://github.com/mozilla/pdf.js/tree/master/external/bcmaps",
      "use": "data"
    },
    {
      "name": "@fontsource/arimo",
      "spdx": "OFL-1.1",
      "url": "https://www.npmjs.com/package/@fontsource/arimo",
      "use": "font"
    },
    {
      "name": "PDF.js Foxit fonts",
      "spdx": "BSD-3-Clause",
      "url": "https://github.com/mozilla/pdf.js/tree/master/external/standard_fonts",
      "use": "font"
    },
    {
      "name": "@cantoo/pdf-lib",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/@cantoo/pdf-lib",
      "use": "runtime"
    },
    {
      "name": "tslib",
      "spdx": "0BSD",
      "url": "https://www.npmjs.com/package/tslib",
      "use": "runtime"
    },
    {
      "name": "pdfjs-dist",
      "spdx": "Apache-2.0",
      "url": "https://www.npmjs.com/package/pdfjs-dist",
      "use": "runtime"
    },
    {
      "name": "@napi-rs/canvas",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/@napi-rs/canvas",
      "use": "runtime"
    },
    {
      "name": "@napi-rs/canvas-android-arm64",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/@napi-rs/canvas-android-arm64",
      "use": "runtime"
    },
    {
      "name": "@napi-rs/canvas-darwin-arm64",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/@napi-rs/canvas-darwin-arm64",
      "use": "runtime"
    },
    {
      "name": "@napi-rs/canvas-darwin-x64",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/@napi-rs/canvas-darwin-x64",
      "use": "runtime"
    },
    {
      "name": "@napi-rs/canvas-linux-arm-gnueabihf",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/@napi-rs/canvas-linux-arm-gnueabihf",
      "use": "runtime"
    },
    {
      "name": "@napi-rs/canvas-linux-arm64-gnu",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/@napi-rs/canvas-linux-arm64-gnu",
      "use": "runtime"
    },
    {
      "name": "@napi-rs/canvas-linux-arm64-musl",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/@napi-rs/canvas-linux-arm64-musl",
      "use": "runtime"
    },
    {
      "name": "@napi-rs/canvas-linux-riscv64-gnu",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/@napi-rs/canvas-linux-riscv64-gnu",
      "use": "runtime"
    },
    {
      "name": "@napi-rs/canvas-linux-x64-gnu",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/@napi-rs/canvas-linux-x64-gnu",
      "use": "runtime"
    },
    {
      "name": "@napi-rs/canvas-linux-x64-musl",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/@napi-rs/canvas-linux-x64-musl",
      "use": "runtime"
    },
    {
      "name": "@napi-rs/canvas-win32-arm64-msvc",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/@napi-rs/canvas-win32-arm64-msvc",
      "use": "runtime"
    },
    {
      "name": "@napi-rs/canvas-win32-x64-msvc",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/@napi-rs/canvas-win32-x64-msvc",
      "use": "runtime"
    },
    {
      "name": "fflate",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/fflate",
      "use": "runtime"
    },
    {
      "name": "react",
      "spdx": "MIT",
      "url": "https://www.npmjs.com/package/react",
      "use": "runtime"
    }
  ],
  "content": {
    "en": {
      "title": "PDF kit",
      "h1": "Make room for your PDF.",
      "tagline": "Merge, split, arrange. Keep the pages you need.",
      "description": "Merge and split PDFs, arrange pages, make page images or extract text. Bring images together into a PDF, with files kept on your device.",
      "answer": "The PDF kit merges, splits and arranges PDFs on the device without uploading files. Structural edits keep page contents, sizes and rotations. It also renders page images, makes PDFs from images and extracts existing text. Use Unlock with your password for locked files; scanned text and OCR are not supported. Files are limited to 200 MB and 2000 pages total.",
      "featureList": [
        "All actions free",
        "No file uploads",
        "Structural edits keep selectable text"
      ],
      "steps": [
        "Choose an action for your PDFs or images.",
        "Arrange pages or choose the output.",
        "Save a copy. Keep your originals."
      ],
      "faq": [
        {
          "q": "Will my text stay selectable?",
          "a": "Merge, split and page edits copy PDF pages without rendering them. PDF to images creates pictures instead."
        },
        {
          "q": "Can I open a locked PDF?",
          "a": "Choose Unlock first and supply your password. This tool does not guess passwords."
        },
        {
          "q": "What are the limits?",
          "a": "Each file can be up to 200 MB, with 2000 pages total. Browser memory may run out sooner."
        },
        {
          "q": "What text can I get?",
          "a": "Scanned text and OCR are not supported. Get the text reads an existing text layer."
        },
        {
          "q": "Can I work offline?",
          "a": "After this tool is ready, processing needs no connection. Keep the page open."
        }
      ],
      "paramLabels": {
        ...upgradeLabels,
        "mode": "Action",
        "intent": "Page choice",
        "ranges": "Page ranges",
        "splitMode": "Split by",
        "every": "Pages per file",
        "format": "Image format",
        "scale": "Image scale",
        "pageSize": "Page size",
        "margin": "Margins in points",
        "pages": "Page arrangement",
        "page": "Page number",
        "merge": "Merge PDFs",
        "split": "Split PDF",
        "organise": "Organise pages",
        "images": "PDF to images",
        "from-images": "Images to PDF",
        "text": "Get text",
        "all": "All pages",
        "remove": "Remove pages",
        "extract": "Extract pages",
        "rotate": "Rotate pages",
        "image/png": "PNG",
        "image/jpeg": "JPG",
        "fit": "Fit to image",
        "a4": "A4",
        "letter": "Letter"
      },
      "ui": {
        ...upgradeUi,
        privacyLine: 'No upload. No account.',
        fileCount: '{n} files', fileCountOne: '{n} file',
        reorderHint: 'Drag to reorder',
        addFiles: 'Add files', sortByName: 'Sort by name',
        removeFile: 'Remove {name}', removeSymbol: '×',
        'optionHelp.pageSize.fit': 'Each picture becomes a page of its own size.',
        'optionHelp.pageSize.a4': 'Pictures are centred on A4 pages.',
        'optionHelp.pageSize.letter': 'Pictures are centred on US Letter pages.',
        'optionHelp.compression.light': upgradeUi['compressionHelp.light']!,
        'optionHelp.compression.balanced': upgradeUi['compressionHelp.balanced']!,
        'optionHelp.compression.strong': upgradeUi['compressionHelp.strong']!,
        'optionHelp.format.image/png': 'Sharp text and flat colour. Larger files.',
        'optionHelp.format.image/jpeg': 'Smaller files. Suits photos.',
        'optionLabel.splitMode.ranges': 'Typed ranges',
        'optionLabel.splitMode.every': 'Every few pages',
        'optionHelp.splitMode.ranges': 'One PDF for each range you type.',
        'optionHelp.splitMode.every': 'A new PDF every few pages.',
        'optionHelp.textFormat.plain': 'Text only, in reading order.',
        'optionHelp.textFormat.md': 'Headings, lists and tables as Markdown.',
        'optionHelp.watermarkStyle.diagonal': 'Across the page, corner to corner.',
        'optionHelp.watermarkStyle.centred': 'Level, in the middle of the page.',
        "question.split-every": "How many pages belong in each file?",
        "help.split-every": "Choose pages per file. The last file may have fewer.",
        "done.split-every": "Your files are ready.",
        "fileBadgeOther": "FILE",
        "question.merge": "What order should they go in?",
        "help.merge": "Move files into order. Choose page size and margins for pictures.",
        "buttonPlain.merge": "Merge PDFs",
        "outcomePlain.merge": "You'll get **one PDF**.",
        "done.merge": "Your PDF is ready.",
        "question.split": "Which pages go in each new file?",
        "help.split": "Type ranges separated by commas. Each range becomes one PDF.",
        "buttonPlain.split": "Split PDF",
        "outcomePlain.split": "You'll get **PDF files** for your page ranges.",
        "done.split": "Your files are ready.",
        "question.organise": "Arrange the pages the way you want them.",
        "help.organise": "Move, rotate, duplicate or remove pages before saving.",
        "buttonPlain.organise": "Save PDF",
        "outcomePlain.organise": "You'll get **one PDF** with your chosen pages.",
        "done.organise": "Your PDF is ready.",
        "question.remove": "Which pages should go?",
        "help.remove": "Remove the pages you do not need, then save a copy.",
        "buttonPlain.remove": "Save PDF",
        "outcomePlain.remove": "You'll get **one PDF** with the pages you keep.",
        "done.remove": "Your PDF is ready.",
        "question.extract": "Which pages do you want to keep?",
        "help.extract": "Type page ranges separated by commas. They become one PDF.",
        "buttonPlain.extract": "Extract pages",
        "outcomePlain.extract": "You'll get **one PDF** with your chosen pages.",
        "done.extract": "Your PDF is ready.",
        "question.images": "Which image type do you want?",
        "help.images": "Choose PNG or JPG. Each page becomes an image.",
        "buttonPlain.images": "Make images",
        "outcomePlain.images": "You'll get **page images** in one ZIP.",
        "done.images": "Your files are ready.",
        "question.from-images": "What order should the pictures go in?",
        "help.from-images": "Move pictures into order, then choose page size and margins.",
        "buttonPlain.from-images": "Make PDF",
        "outcomePlain.from-images": "You'll get **one PDF**.",
        "done.from-images": "Your PDF is ready.",
        "question.text": "Want the words from this PDF?",
        "help.text": "The text is being prepared. Download it when ready.",
        "buttonPlain.text": "Get text",
        "outcomePlain.text": "You'll get **one text file**.",
        "done.text": "Your text is ready.",
        "button.merge": "Merge {n} files",
        "button.mergeOne": "Merge {n} file",
        "button.split": "Split into {n} files",
        "button.splitOne": "Split into {n} file",
        "button.organise": "Save {n} pages",
        "button.organiseOne": "Save {n} page",
        "button.remove": "Save {n} pages",
        "button.removeOne": "Save {n} page",
        "button.extract": "Extract {n} pages",
        "button.extractOne": "Extract {n} page",
        "button.images": "Make {n} images",
        "button.imagesOne": "Make {n} image",
        "outcome.pages": "You'll get **one PDF** with {n} pages.",
        "outcome.pagesOne": "You'll get **one PDF** with {n} page.",
        "outcome.split": "You'll get **{n} PDFs** in one ZIP: {ranges}.",
        "outcome.splitOne": "You'll get **{n} PDF**: {ranges}.",
        "rangeSingle": "page {n}",
        "rangeMany": "pages {first}\u2013{last}",
        "rangeJoin": ", ",
        "rangeLast": " and ",
        "outcome.images": "You'll get **{n} images** in one ZIP.",
        "outcome.imagesOne": "You'll get **{n} image** in one ZIP.",

        "menuBadge": "PDF", "actionHint.merge": "PDFs and pictures in one PDF, in your order", "action.merge": "Merge PDFs",
        "actionHint.split": "By page ranges or every few pages", "action.split": "Split PDF",
        "actionHint.organise": "Reorder, rotate, duplicate or remove", "action.organise": "Organise pages",
        "actionHint.images": "A PNG or JPG for each page", "action.images": "Export images",
        "actionHint.from-images": "One page per picture", "action.from-images": "Make PDF",
        "actionHint.text": "One result per file, plus a ZIP", "action.text": "Get the text",
        "actionHint.remove": "Drop the pages you don't need", "action.remove": "Remove pages",
        "actionHint.extract": "Keep only the pages you pick", "action.extract": "Extract pages",
        "bubbleIdle": "Drop your files.",
        "dropHint": "PDFs, JPGs or PNGs",
        "dropHint.application/pdf": "PDF files",
        "menuLine": "Merge, split, arrange PDF pages.",
        "openGroup": "Open PDFs",
        "unsupportedNext": "Choose PDFs or images.",
        "accountRequirement": "No account needed.",
        "browserStorage": "Temporary files stay in browser storage or page memory. Start over clears this workspace.",
        "workspace": "Your PDF",
        "ready": "{n} files in the box",
        "readyOne": "{n} file in the box",
        "extractRun": "Extract",
        "removeHelp": "Remove pages, then save a copy.",
        "extractHelp": "Choose the page ranges to keep.",
        "pageCount": "{n} pages",
        "pageCountOne": "{n} page",
        "organised": "{n} pages, {removed} removed",
        "organisedOne": "{n} page, {removed} removed",
        "merged": "{n} files merged",
        "mergedOne": "{n} file merged",
        "split": "{n} PDFs ready",
        "splitOne": "{n} PDF ready",
        "imagesDone": "{n} images ready",
        "imagesDoneOne": "{n} image ready",
        "pdfDone": "{n} pages saved",
        "pdfDoneOne": "{n} page saved",
        "textDone": "Text is ready",
        "working": "Zapping…",
        "progress": "Page {done} of {total}",
        "merge": "Merge",
        "splitRun": "Split",
        "save": "Save PDF",
        "imagesRun": "Make images",
        "fromImagesRun": "Make PDF",
        "textRun": "Get text",
        "download": "Download",
        "reset": "Start over",
        "cancel": "Cancel",
        "loading": "Opening pages…",
        "preview": "Page {n}",
        "previewError": "Preview unavailable. Try another page.",
        "files": "File order",
        "pagesLabel": "Page order",
        "moveBefore": "Move before",
        "moveAfter": "Move after",
        "rotate": "Rotate page",
        "delete": "Remove page",
        "duplicate": "Duplicate page",
        "select": "Select page {n}",
        "help": "Open PDF help",
        "helpSymbol": "?",
        "helpText": "Reorder by dragging, or use Move before and Move after.",
        "rangeHint": "Use ranges such as 1-3, 7, 10-.",
        "downloadFailed": "Couldn’t save the download. Try again.",
        "done": "Done in {time}",
        "application/pdf": "PDF",
        "application/zip": "ZIP",
        "image/jpeg": "JPG",
        "image/png": "PNG",
        "image/webp": "WebP",
        "image/avif": "AVIF",
        "image/gif": "GIF",
        "text/plain": "Text",
        "pageMarker": "--- Page {n} ---",
        "rangeExample": "1-3, 7, 10-",
        "rangesHelp": "Page ranges",
        "clearResult": "Change choices",
        "selected": "Page {n}, rotation {rotation}°"
      },
      "sampleLabels": {},
      "featureLabels": {},
      "limitLabels": {
        "totalPages": "At most 2000 pages per job.",
        "maxRenderedPixels": "At most 40 million pixels per rendered page.",
        signatureBytes:"Signature pictures can be up to 10 MB.",
        lightPixelsPerInch:"Light targets 200 pixels per inch.",balancedPixelsPerInch:"Balanced targets 144 pixels per inch.",strongPixelsPerInch:"Strong targets 96 pixels per inch.",
        lightQuality:"Light uses JPEG quality 0.85.",balancedQuality:"Balanced uses JPEG quality 0.72.",strongQuality:"Strong uses JPEG quality 0.55."
      },
      "errorMessages": {
        "wrong-password": "That password didn’t open this PDF. Check it and try again.",
        "password-required": "Choose an open password within 127 UTF-8 bytes. Try another password.",
        "signature-required": "Add a signature first. Draw, type or choose a picture.",
        "font-unavailable": "The PDF font is unavailable. Reload this tool.",
        "unsupported-text": "Some characters are not in this font. Use supported letters.",
        "locked-pdf": "This PDF is locked. Unlock it first.",
        "invalid-pdf": "Couldn’t read this PDF. Choose another file.",
        "file-too-large": "This file exceeds 200 MB. Choose a smaller file.",
        "page-limit": "These files exceed 2000 pages. Choose fewer pages.",
        "too-many-files": "Too many files were chosen. Choose fewer files.",
        "invalid-ranges": "Those page ranges don’t fit. Check the page numbers.",
        "invalid-options": "Those settings don’t fit. Check your choices.",
        "empty-pages": "No pages remain. Keep at least one page.",
        "no-text-layer": "This PDF has no text layer. Try OCR elsewhere.",
        "raster-unavailable": "This browser can’t render PDF pages. Try a newer browser.",
        "codec-unavailable": "This browser can’t open that image. Try JPG or PNG.",
        "render-too-large": "This page exceeds the image limit. Choose a smaller scale.",
        "image-invalid": "Couldn’t open this image. Choose another file.",
        "cancelled": "Work stopped. Start over when ready.",
        "file-unavailable": "The local file is unavailable. Choose it again.",
        "file-not-found": "The local file was removed. Choose it again.",
        "internal-error": "Couldn’t finish this PDF. Try again.",
        "unknown-operation": "That action isn’t available. Start over.",
        "export-failed": "Couldn’t save the download. Try downloading again."
      }
    }
  }
};

// PDF to Markdown (owner request, 2026-11-17): the text operation with structure inferred from layout.
parameters.textFormat = { type: 'enum', values: ['plain', 'md'], default: 'plain' };
(manifest.operations.find(operation => operation.id === 'text')!.output as string[]).push('text/markdown');
manifest.actions.push({ id: 'markdown', operation: 'text', params: { mode: 'text', textFormat: 'md' }, accepts: ['application/pdf'], minFiles: 1, maxFiles: 50, rank: 81, presetId: 'pdf-to-markdown' });
manifest.presets.push({"id": "pdf-to-markdown", "slug": "pdf-to-markdown", "params": {"mode": "text", "textFormat": "md"}, "content": {"en": {"title": "PDF to Markdown", "h1": "PDF to Markdown.", "tagline": "Headings, lists and tables from your PDF.", "description": "Convert the text of a PDF to Markdown on your device. Headings are found from type size, lists from their markers and tables from aligned columns. Pictures are left out. Scanned pages are not supported.", "answer": "PDF to Markdown reads the text layer of a PDF on this device, without uploading it, and rebuilds structure from layout. Larger type becomes headings, bullets and numbers become lists, and aligned columns become tables. Repeating page headers and page numbers are dropped. Scanned PDFs are not supported. Several files give separate results and one ZIP.", "steps": ["Choose PDFs that contain selectable text.", "Wait for the Markdown to be prepared.", "Download the Markdown file."], "faq": [{"q": "How are headings and tables found?", "a": "A PDF stores positioned text, not structure. Larger type becomes a heading, and lines whose columns line up become a table."}, {"q": "Why does my result need tidying?", "a": "Layout is inferred, so multi-column pages, complex tables and unusual fonts can come out imperfect. Check the result before relying on it."}, {"q": "Does it work on scanned PDFs?", "a": "No. Scanned pages are not supported, because this tool reads the text layer only."}, {"q": "Can I convert several PDFs?", "a": "Each PDF is converted separately, in order. Download the Markdown files one by one or together in a ZIP."}]}}});
Object.assign(manifest.content.en.paramLabels, { textFormat: 'Text format', plain: 'Plain text', md: 'Markdown' });
Object.assign(manifest.content.en.ui, { 'text/markdown': 'Markdown', 'action.markdown': 'PDF to Markdown', 'actionHint.markdown': 'Headings, lists and tables, plus a ZIP', 'question.markdown': 'Want this PDF as Markdown?', 'help.markdown': 'Headings, lists and tables are worked out from the layout. Download it when ready.', 'buttonPlain.markdown': 'Make Markdown', 'outcomePlain.markdown': "You'll get **one Markdown file**.", 'done.markdown': 'Your Markdown is ready.' });
