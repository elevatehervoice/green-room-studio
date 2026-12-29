#!/bin/sh
# Turns the guidebook PDF into the page pictures the Guide tab shows.
# Needs pdftoppm (poppler) and ImageMagick. Usage:
#   sh tools/guidebook.sh path/to/guidebook.pdf
# Then set GUIDEBOOK_PAGES in app/js/config.js to the page count it prints.
set -e
pdf="$1"; out="$(dirname "$0")/../app/guidebook"
[ -f "$pdf" ] || { echo "Give the PDF's path"; exit 1; }
tmp="$(mktemp -d)"
pdftoppm -r 200 -png "$pdf" "$tmp/p"
rm -f "$out"/page-*.webp
for f in "$tmp"/p-*.png; do
  n=$(printf '%02d' "$(basename "$f" .png | sed 's/^p-0*//')")
  convert "$f" -resize 1200x -quality 78 -define webp:method=6 "$out/page-$n.webp"
done
cp "$pdf" "$out/guidebook.pdf"
rm -rf "$tmp"
echo "$(ls "$out"/page-*.webp | wc -l) pages"
