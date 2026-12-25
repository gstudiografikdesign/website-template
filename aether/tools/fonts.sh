#!/bin/sh
# Static, subset instances of Archivo (SIL OFL 1.1). Needs: pip install fonttools brotli
set -e
SRC=node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2
U="U+0020-007E,U+00A0,U+00A9,U+00B7,U+00C4,U+00D6,U+00DC,U+00E4,U+00F6,U+00FC,U+00DF,U+2013,U+2019,U+201C,U+201D,U+2192"
fonttools varLib.instancer "$SRC" wdth=122 wght=560 -o /tmp/aether-d.ttf
pyftsubset /tmp/aether-d.ttf --unicodes="$U" --layout-features='kern,liga,tnum' --flavor=woff2 --output-file=public/fonts/aether-display.woff2
fonttools varLib.instancer "$SRC" wdth=108 wght=350:600 -o /tmp/aether-t.ttf
pyftsubset /tmp/aether-t.ttf --unicodes="$U" --layout-features='kern,liga,tnum' --flavor=woff2 --output-file=public/fonts/aether-text.woff2
cp node_modules/@fontsource-variable/archivo/LICENSE public/fonts/ARCHIVO-OFL.txt
