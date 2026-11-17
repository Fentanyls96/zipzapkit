#!/bin/sh
# Rebuilds the real-export corpus with macOS textutil and LibreOffice (soffice). Run from this folder's parent.
# The expected/*.md files are reviewed by hand after any change; never regenerate them blindly.
set -e
textutil -convert rtf source/src.html -output macos-textedit.rtf
textutil -convert odt source/src.html -output macos-textedit.odt
soffice --headless --infilter="HTML (StarWriter)" --convert-to rtf --outdir /tmp/real-exports source/src.html
soffice --headless --infilter="HTML (StarWriter)" --convert-to odt --outdir /tmp/real-exports source/src.html
soffice --headless --convert-to epub --outdir /tmp/real-exports /tmp/real-exports/src.odt
soffice --headless --convert-to docx --outdir /tmp/real-exports /tmp/real-exports/src.odt
soffice --headless --convert-to pptx --outdir /tmp/real-exports source/deck.fodp
for kind in rtf odt epub docx; do cp /tmp/real-exports/src.$kind libreoffice.$kind; done
cp /tmp/real-exports/deck.pptx libreoffice.pptx
