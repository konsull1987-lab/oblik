#!/bin/sh
# Підняти версію застосунку одним рухом: ./bump.sh  (або ./bump.sh 300)
cd "$(dirname "$0")"
cur=$(grep -o 'const APP_V="v[0-9]*"' index.html | grep -o '[0-9]*')
new=${1:-$((cur+1))}
sed -i "s/const APP_V=\"v$cur\"/const APP_V=\"v$new\"/" index.html
sed -i "s/const C=\"oblik-v$cur\"/const C=\"oblik-v$new\"/" sw.js
echo "v$cur → v$new"; grep -c "v$new" index.html sw.js
