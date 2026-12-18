#!/usr/bin/env bash
# Einmaliger Export mit ImageMagick 7 aus dem Logo-Ordner von smemo-client.
# Die fertigen PNGs liegen im Mobile-Repo. Der App-Build braucht kein ImageMagick.
set -euo pipefail
source_dir="${1:?Aufruf: bash scripts/make-icons.sh /pfad/zu/smemo-client/logo}"
color="$source_dir/entwurf1.jpg"
mono="$source_dir/entwurf2.jpg"
assets="$(dirname "$0")/../assets"

# Die Ausschnitte beziehen sich auf die Originalgröße der beiden Vorlagen.
if [[ "$(magick identify -format '%wx%h' "$color")" != 1408x768 ||
      "$(magick identify -format '%wx%h' "$mono")" != 1376x768 ]]; then
  echo "Abweichende Vorlage. Bitte die Ausschnitte für das Smemo-Logo prüfen." >&2
  exit 1
fi

# Kleine Symbole zeigen nur das Mikrofon. Android benötigt mehr Platz für
# die verschiedenen Launcher-Masken und einen eigenen einfarbigen Alphakanal.
# Nahezu weiße JPEG-Ränder auf das Weiß der nativen Hintergrundfläche abbilden.
mark=("$color" -crop 192x264+616+185 +repage -white-threshold 96% -gravity center -strip)
magick "${mark[@]}" -background white -extent 304x304 -resize 1024x1024 "PNG24:$assets/icon.png"
magick "${mark[@]}" -background white -extent 304x304 -resize 160x160 "PNG24:$assets/smemo-mark.png"
magick "${mark[@]}" -background white -extent 272x272 -resize 48x48 "PNG24:$assets/favicon.png"
magick "${mark[@]}" -background none -extent 448x448 "PNG32:$assets/android-icon-foreground.png"
magick "$mono" -crop 240x328+578+150 +repage -white-threshold 96% -negate -alpha copy \
  -gravity center -background none -extent 576x576 -resize 448x448 -strip "PNG32:$assets/android-icon-monochrome.png"

# Vollständiges Logo für den Startbildschirm und das Tutorial.
magick "$color" -crop 576x384+416+176 +repage -white-threshold 96% -gravity center -background white \
  -extent 576x576 -strip "PNG24:$assets/splash-icon.png"
