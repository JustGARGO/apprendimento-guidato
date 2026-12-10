#!/usr/bin/env bash
# Controlla la sintassi di tutti i file JavaScript dell'app come moduli ES (come li legge il browser).
# Uso: bash strumenti/controlla_js.sh      → stampa i file con errori, poi "CONTROLLO_JS_OK" o "CONTROLLO_JS_ERRORI"
cd "$(dirname "$0")/.." || exit 1
tmp="$(mktemp -d)"
errori=0
for f in web/js/*.js web/js/viste/*.js; do
  cp "$f" "$tmp/x.mjs"
  if ! out=$(node --check "$tmp/x.mjs" 2>&1); then
    echo "== $f"; echo "$out" | head -6; errori=1
  fi
done
rm -rf "$tmp"
[ $errori -eq 0 ] && echo CONTROLLO_JS_OK || { echo CONTROLLO_JS_ERRORI; exit 1; }
