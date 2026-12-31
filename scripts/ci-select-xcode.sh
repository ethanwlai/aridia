#!/usr/bin/env bash
# Point xcode-select at the newest installed Xcode 27.x.
# iPhone Duo screenshots need 27.1 or later; App Store uploads need the iOS 27 SDK.
set -euo pipefail

candidates=(
  /Applications/Xcode_27.3.app
  /Applications/Xcode_27.2.app
  /Applications/Xcode_27.1.app
  /Applications/Xcode_27.0.app
  /Applications/Xcode_27.app
  /Applications/Xcode.app
)

for app in "${candidates[@]}"; do
  if [[ -d "$app" ]]; then
    sudo xcode-select -s "$app/Contents/Developer"
    echo "Using $app"
    xcodebuild -version
    exit 0
  fi
done

echo "No Xcode 27 install found under /Applications." >&2
ls /Applications | grep -i xcode || true
exit 1
