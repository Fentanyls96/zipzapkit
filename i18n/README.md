# Translations

`i18n/en/` is a generated snapshot of every English string on the site (`node --import tsx scripts/i18n/extract.ts`).
Do not edit it by hand; edit the English sources (tool manifests, `apps/web/src/messages`, `apps/web/src/guides`) and
re-run the script. `i18n/<locale>/` mirrors it file for file and key for key.

Stale translations: `i18n/<locale>/_stamps.json` records which English each translated string came from
(`node --import tsx scripts/i18n/stamp.ts <locale>` after accepting a translation). If you change English that is
already translated, replace each affected translation with `⟦todo⟧ ` + the new English; `check.ts` fails otherwise.

Locales in use: `es` (Spanish), `ja` (Japanese), `zh-CN` (Simplified Chinese, pending the contract change).

## Rules for every translated file

1. **Same shape.** Same keys, same nesting, same array lengths and order as the English file. Translate string values
   only. Never add, drop or rename a key.
2. **Fixed fields stay English.** In `shell/legal.json`: `slug`, `lastUpdated`, `id`, `href`. In `shell/guides.json`:
   `slug`, `tool`, `related`. In every file: the type badges `menuBadge`, `fileBadgeOther` and `selectionBadges`
   (PDF, IMG, XLS, DOC, ZIP, FILE), which pick icons and fit a fixed-width box. Copy these exactly.
3. **Placeholders and markup stay.** `{n}`, `{time}`, `{name}`, `{names}`, `{format}`, `{limit}`, `{excess}` and any other
   `{word}` are copied exactly (you may move them within the sentence). `**bold**` markers, Markdown, line breaks and
   `\n` stay. HTML-like tags stay.
4. **Numbers stay exactly.** Every number in the English string appears unchanged in the translation (`14 days` →
   `14 días`, not `dos semanas`). Do not add any number, percentage, speed, user count or claim that is not in the
   English. This is a hard rule of the product.
5. **Names stay.** ZipZapKit, file formats and extensions (PDF, JPG, PNG, WebP, SVG, CSV, TSV, JSON, YAML, XML, ZIP,
   DOCX, XLSX, EPUB, RTF, ODT, PPTX, HEIC, AVIF), product names (Excel, Word, PowerPoint, Google Sheets, Numbers,
   LibreOffice, macOS, Windows, iPhone, Chrome, Safari, Firefox), algorithm names (SHA-256, MD5, AES-256), units (KB,
   MB, GB, ms, s, px, dpi, A4, Letter) and code, file names, MIME types, field names in quotes.
6. **Voice.** Written for the person holding the file. Short and plain. Say what the user gets. One idea per line.
   No exclamation marks (also no full-width ！). No hype: none of the equivalents of "simply", "just", "easily",
   "powerful", "seamless", "instantly", "magic", "AI". Buttons stay 1–3 words, verb first where the language allows.
   Headlines stay short. FAQ answers two sentences at most.
7. **Meaning over words.** Translate what the sentence promises, exactly. Never strengthen a privacy or capability
   claim, never soften a limitation. If the English says a thing is not supported, the translation says so as
   plainly.
8. **Search words.** Page titles (`title`, `h1`), `description`, `tagline` and FAQ questions use the words people type
   into a search engine in that language (see the glossary). `description` is a single sentence or two, at most 155
   characters in `es`, at most 80 characters in `ja` and `zh-CN`.
9. **Legal pages** are translated in full and faithfully, without adding or removing obligations.
10. **Output is valid JSON**, UTF-8, two-space indent, ending with a newline. Straight double quotes for JSON; use
    the language's own quotation marks inside text (`«»` or `“”` for es is fine, `「」` for ja, `“”` for zh-CN).

## Glossary (use exactly)

| English | es | ja | zh-CN |
|---|---|---|---|
| Zip-zap your files, on your device. | Tus archivos, listos en tu dispositivo. | ファイル処理は、あなたの端末の中で。 | 文件处理，就在你的设备上。 |
| Convert, merge, compress and more. Your files are never uploaded. | Convierte, une, comprime y más. Tus archivos nunca se suben. | 変換、結合、圧縮など。ファイルはアップロードされません。 | 转换、合并、压缩等。文件从不上传。 |
| No upload. No account. | Sin subidas. Sin cuenta. | アップロードなし。登録不要。 | 不上传，无需注册。 |
| Stays on your device | Se queda en tu dispositivo | 端末の外に出ません | 留在你的设备上 |
| Files stay with you. | Tus archivos se quedan contigo. | ファイルは手元に。 | 文件只在你手里。 |
| Made for files you'd rather not upload. | Para los archivos que prefieres no subir. | アップロードしたくないファイルのために。 | 为不想上传的文件而做。 |
| Drop files here | Suelta tus archivos aquí | ここにファイルをドロップ | 把文件拖到这里 |
| Choose files / Choose a file | Elegir archivos / Elegir archivo | ファイルを選択 | 选择文件 |
| Drop it in. | Suéltalo aquí. | ここにどうぞ。 | 放进来吧。 |
| Right here. | Aquí mismo. | ここです。 | 就是这里。 |
| Zapping… | Procesando… | 処理中… | 处理中… |
| All yours. | Listo, es tuyo. | できあがり。 | 好了，拿去吧。 |
| Hmm. Try another. | Mmm. Prueba con otro. | うーん。別のファイルで試してください。 | 嗯，换一个试试。 |
| Done in {time} | Listo en {time} | {time}で完了 | 用时 {time} |
| Start over | Empezar de nuevo | 最初からやり直す | 重新开始 |
| Download / Download all | Descargar / Descargar todo | ダウンロード / すべてダウンロード | 下载 / 全部下载 |
| Can't open that one yet. | Todavía no podemos abrir ese archivo. | このファイルはまだ開けません。 | 暂时打不开这个文件。 |
| In the box | Herramientas | ツール一覧 | 全部工具 |
| Tools | Herramientas | ツール | 工具 |
| Try a sample | Probar un ejemplo | サンプルで試す | 用示例试试 |
| Bank statement | extracto bancario | 銀行の取引明細 | 银行流水 |
| Bank statement to Excel. | Extracto bancario a Excel. | 銀行明細をExcelに。 | 银行流水转 Excel。 |
| Balances add up | Los saldos cuadran | 残高が一致しています | 余额核对一致 |
| {n} rows need a look | {n} filas para revisar | 確認が必要な行：{n} | {n} 行需要核对 |
| Totals add up | Los totales cuadran | 合計が一致しています | 合计核对一致 |
| Download Excel | Descargar Excel | Excelをダウンロード | 下载 Excel |
| Merge PDF | Unir PDF | PDF結合 | PDF 合并 |
| Split PDF | Dividir PDF | PDF分割 | PDF 拆分 |
| Compress PDF | Comprimir PDF | PDF圧縮 | PDF 压缩 |
| PDF to Excel | PDF a Excel | PDFをExcelに変換 | PDF 转 Excel |
| PDF to images / JPG | PDF a imagen / JPG | PDFを画像（JPG）に変換 | PDF 转图片 / JPG |
| Images to PDF | Imágenes a PDF | 画像をPDFに変換 | 图片转 PDF |
| Protect PDF (add a password) | Proteger PDF | PDFにパスワードを設定 | PDF 加密 |
| Unlock PDF (remove the password) | Desbloquear PDF | PDFのパスワード解除 | PDF 解密 |
| Rotate | Girar | 回転 | 旋转 |
| Page numbers | Números de página | ページ番号 | 页码 |
| Watermark | Marca de agua | 透かし | 水印 |
| Sign PDF | Firmar PDF | PDFに署名 | PDF 签名 |
| Convert images | Convertir imágenes | 画像変換 | 图片格式转换 |
| Compress images | Comprimir imágenes | 画像圧縮 | 图片压缩 |
| Resize | Cambiar tamaño | サイズ変更 | 改尺寸 |
| Crop | Recortar | 切り抜き | 裁剪 |
| Remove photo info (metadata, EXIF, location) | Quitar datos de la foto | 写真の情報（Exif・位置情報）を削除 | 去除照片信息 |
| Spreadsheet / table | hoja de cálculo / tabla | 表 / スプレッドシート | 表格 |
| Merge (tables) | Combinar | 結合 | 合并 |
| Remove duplicates | Quitar duplicados | 重複を削除 | 去重 |
| Archive / ZIP | archivo comprimido / ZIP | 圧縮ファイル / ZIP | 压缩包 / ZIP |
| Unzip / extract | Descomprimir | 解凍 | 解压 |
| Checksum / hash | suma de verificación | チェックサム（ハッシュ値） | 校验值 |
| on this device | en este dispositivo | この端末で | 在本设备上 |
| upload | subir | アップロード | 上传 |
| file / files | archivo / archivos | ファイル | 文件 |
| page / pages | página / páginas | ページ | 页 |
| Guides | Guías | ガイド | 使用指南 |
| Related tools | Herramientas relacionadas | 関連ツール | 相关工具 |
| Privacy / Terms / Refunds / About | Privacidad / Términos / Reembolsos / Acerca de | プライバシー / 利用規約 / 返金 / このサイトについて | 隐私政策 / 服务条款 / 退款政策 / 关于 |

Register: `es` uses informal *tú*, neutral Latin-American and Spain-friendly vocabulary (*archivo*, *descargar*,
*computadora* is avoided: say *dispositivo*). `ja` uses polite です・ます for sentences and noun phrases for buttons and
headings; no katakana where a common kanji word exists. `zh-CN` uses 你 (not 您), full-width punctuation, a space
between Chinese characters and Latin words or numbers (`PDF 合并`, `14 天`).
