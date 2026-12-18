#!/bin/bash
# Повний прогін: PDF → текст → розбір → точні назви (РЕКНр) → компактна база.
# Запуск з теки, де є src/*.pdf (імена b_NN.pdf — РЕКНб, r_NN.pdf — РЕКНр).
set -e
T=$(dirname "$0")
mkdir -p out hdr db
for f in src/*.pdf; do
  b=$(basename "$f" .pdf); n=${b#?_}; [ "$n" = vk ] && continue
  [ -s "src/$b.txt" ] || pdftotext -layout "$f" "src/$b.txt"
  k=A; case $b in r_*) k=B;; m_*) k=M;; esac
  python3 "$T/parse2.py" "src/$b.txt" $((10#$n)) "out/$b.json" --kind $k > "out/$b.log"
  if [ $k = B ] && [ ! -s "hdr/$b.json" ]; then
    python3 "$T/header_names_pdf.py" "$f" $((10#$n)) "hdr/$b.json" > /dev/null
  fi
done
python3 "$T/apply_hdr.py" > /dev/null
python3 "$T/build_db.py" out db
