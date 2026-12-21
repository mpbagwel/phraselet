#!/bin/sh
set -eu

project_dir=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
output_dir="$project_dir/dist"
flavor=${1:-base}

case "$flavor" in
  base|nano|ai-dev) ;;
  *)
    printf 'Unknown build flavor: %s\n' "$flavor" >&2
    exit 1
    ;;
esac

staging_dir="$output_dir/phraselet-$flavor"
version=$(node -p "require('$project_dir/manifest.json').version")
archive="$output_dir/phraselet-$flavor-$version.zip"

rm -rf "$staging_dir"
rm -f "$archive"
mkdir -p "$staging_dir/src" "$staging_dir/assets"

cp "$project_dir/manifest.json" "$staging_dir/"
cp "$project_dir/popup.html" "$project_dir/options.html" "$project_dir/onboarding.html" "$staging_dir/"
cp "$project_dir/src/background.js" "$project_dir/src/backup.js" "$project_dir/src/features.js" "$project_dir/src/export.js" "$project_dir/src/search.js" "$project_dir/src/shortcut.js" "$project_dir/src/popup.js" "$project_dir/src/options.js" "$project_dir/src/onboarding.js" "$project_dir/src/shared.css" "$staging_dir/src/"
cp "$project_dir/src/worker-enrichment.js" "$project_dir/src/library.js" "$staging_dir/src/"
cp "$project_dir/src/tooltips.js" "$staging_dir/src/"
cp "$project_dir/assets/icon.svg" "$project_dir/assets/source-serif-4.woff2" "$project_dir/assets/OFL.txt" "$staging_dir/assets/"
cp "$project_dir/assets/icon-16.png" "$project_dir/assets/icon-32.png" "$project_dir/assets/icon-48.png" "$project_dir/assets/icon-128.png" "$staging_dir/assets/"

if [ "$flavor" = "ai-dev" ]; then
  mkdir -p "$staging_dir/src/enrichment"
  for file in background.js provider.js openai.js options.js onboarding.js; do
    cp "$project_dir/src/enrichment/$file" "$staging_dir/src/enrichment/"
  done
elif [ "$flavor" = "nano" ]; then
  mkdir -p "$staging_dir/src/enrichment"
  cp "$project_dir/src/enrichment/background.js" "$staging_dir/src/enrichment/"
  for file in provider.js options.js onboarding.js; do
    cp "$project_dir/src/enrichment/nano/$file" "$staging_dir/src/enrichment/"
  done
fi

node "$project_dir/scripts/configure-build.mjs" "$staging_dir" "$flavor"

(
  cd "$staging_dir"
  zip -q -r "$archive" .
)

printf '%s\n' "$archive"
