# Local knowledge document import — v0.11.0

## Workflow

Settings → Knowledge → Choose text or Word file. Select one file. The app
reads it into an editable, unsaved draft with its filename as the source
name. Review both before using Add to knowledge. Selecting a file never
triggers an embedding request, changes indexed data or saves the original
file. A failed or declined import keeps the previous draft unchanged.
Replacing an indexed source retains the existing revision-safe confirmation.

## Supported formats and limits

| Format | Input | Result |
|---|---:|---|
| TXT, Markdown, CSV, JSON | 1 MB | UTF-8 text, no NUL/binary data |
| Word DOCX (main part only) | 10 MB ZIP, 4 MB main XML | Up to 1 MB UTF-8 editable text |
| PDF, DOC, DOCM, other formats | Not supported | Export text, or copy selected content manually |

DOCX uses the exact `word/document.xml` part in a bounded ZIP with a
`[Content_Types].xml` entry. Stored and raw-deflate entries are supported,
including standard data descriptors. Transitional/strict WordprocessingML
namespaces, paragraphs, tabs, breaks and table cell paragraphs are extracted
in document order. It preserves Unicode, e.g. Filipino, Cebuano and peso
symbols. Complex formatting and layout are not reproduced. It intentionally
skips tracked deletions, direct hidden runs, field instructions, drawings,
objects and text boxes. It does not evaluate Word styles, relationships,
headers, footers, comments, footnotes, equations, images, alt-chunks,
embedded files, macros or OCR. Complex style-based hidden text can appear
in the draft; review the extracted context before indexing. No document
rendering, hyperlink navigation or external fetching is performed.

The extractor fails closed for corrupt or missing main parts, duplicate
parts, unsupported/encrypted archives, multi-disk/ZIP64 metadata, inconsistent
header or descriptor sizes, CRC mismatch, oversized expansion or final text,
malformed XML, DTDs/entity declarations/processing instructions and over-deep
or over-complex XML trees. It reads at most 10 MB input, 4 MB decompressed
document XML, 1,024 directory entries, 2 MB central directory, 150,000 visited
XML elements and 128 extraction depth levels. No files are unpacked to disk,
no native permissions added and no dependencies introduced. If the WebView
does not support raw-deflate decompression, export a plain UTF-8 text file.

The original backend limits (1 MB, 2,048 chunks per source, 4,096 total)
still apply to indexing. Index data remains local plaintext SQLite; user
text only reaches the separately configured loopback model after explicit Add
to knowledge. Like any retrieved document, text is untrusted context and
does not grant tool authorization. No source filename/text or document
bytes are added to logs, diagnostics or CI evidence by the importer.

## Acceptance

Portable Node tests verify ZIP/CRC, bounds, forged sizes and incompatible
formats. Hosted real Chromium tests verify the editable preview, explicit
simulated indexing and retrieval, draft preservation, DTD/PI rejection,
safe text rendering and unchanged plain-text import. All fixtures are
synthetic. Actual Windows 11 WebView2, real model indexing and privacy
observations remain manual WIN-022 in [UAT](UAT.md).
