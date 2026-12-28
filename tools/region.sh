#!/bin/zsh
# 使い方: tools/region.sh 出力.png 部位id 視点,視点   （部位別モードの絵を確認する）
"${0:A:h}/shot.sh" "$1" "m=$2&v=$3&s=${4:-art}" ${5:-1600} 1020
