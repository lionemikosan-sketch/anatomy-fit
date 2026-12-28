#!/bin/zsh
# 使い方: tools/shot.sh 出力.png "m=organ&v=front" 幅 高さ
P="${0:A:h}"
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --user-data-dir="${TMPDIR:-/tmp}/af-shot" --disable-gpu --hide-scrollbars --allow-file-access-from-files --window-size=${3:-1500},${4:-1020} --screenshot="$1" "file://$P/gallery.html?$2" 2>/dev/null
