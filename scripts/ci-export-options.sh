#!/usr/bin/env bash
# Writes an ExportOptions.plist for App Store Connect upload with automatic signing.
set -euo pipefail

if [[ -z "${APPLE_TEAM_ID:-}" ]]; then
  echo "APPLE_TEAM_ID is empty." >&2
  exit 1
fi
if [[ -z "${EXPORT_OPTIONS_PATH:-}" ]]; then
  echo "EXPORT_OPTIONS_PATH is empty." >&2
  exit 1
fi

cat > "$EXPORT_OPTIONS_PATH" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>method</key>
	<string>app-store-connect</string>
	<key>destination</key>
	<string>upload</string>
	<key>signingStyle</key>
	<string>automatic</string>
	<key>teamID</key>
	<string>${APPLE_TEAM_ID}</string>
	<key>uploadSymbols</key>
	<true/>
	<key>manageAppVersionAndBuildNumber</key>
	<false/>
</dict>
</plist>
EOF

echo "Wrote $EXPORT_OPTIONS_PATH"
