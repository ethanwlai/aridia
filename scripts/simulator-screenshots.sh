#!/usr/bin/env bash
# Builds Aridia for the iOS Simulator and captures App Store screenshots.
# Run after `npm run ios:build:screenshots`. Output goes to store/screenshots.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${SCREENSHOT_OUT:-$ROOT/store/screenshots}"
DERIVED="${SCREENSHOT_DERIVED_DATA:-$ROOT/build/screenshot-derived}"
PROJECT="$ROOT/ios/App/App.xcodeproj"
PUBLIC_HTML="$ROOT/ios/App/App/public/index.html"
BUNDLE_ID="$(python3 -c "import json; print(json.load(open('$ROOT/app.config.json'))['appId'])")"
SCENES=(calendar week month tasks create)

mkdir -p "$OUT"

if [[ ! -f "$PUBLIC_HTML" ]]; then
  echo "Missing $PUBLIC_HTML. Run npm run ios:build:screenshots first." >&2
  exit 1
fi

if ! xcrun simctl list runtimes | grep -q "iOS"; then
  echo "No iOS simulator runtime found. Trying xcodebuild -downloadPlatform iOS..."
  xcodebuild -downloadPlatform iOS
fi

echo "Building App for the iOS Simulator..."
xcodebuild \
  -project "$PROJECT" \
  -scheme App \
  -configuration Debug \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath "$DERIVED" \
  CODE_SIGNING_ALLOWED=NO \
  build

APP_PATH="$(find "$DERIVED/Build/Products" -name 'App.app' -type d | head -n 1)"
if [[ -z "$APP_PATH" || ! -d "$APP_PATH" ]]; then
  echo "Could not find App.app in $DERIVED/Build/Products." >&2
  exit 1
fi
APP_HTML="$APP_PATH/public/index.html"
if [[ ! -f "$APP_HTML" ]]; then
  echo "Could not find $APP_HTML." >&2
  exit 1
fi

inject_scene() {
  local scene="$1"
  python3 - "$scene" "$PUBLIC_HTML" "$APP_HTML" <<'PY'
import pathlib
import re
import sys

scene = sys.argv[1]
snippet = f"<script>window.__ARIDIA_SCENE__='{scene}'</script>"
pattern = re.compile(r"<script>window\.__ARIDIA_SCENE__='[^']*'</script>\s*", re.I)

for path in sys.argv[2:]:
    html = pathlib.Path(path).read_text(encoding="utf-8")
    html = pattern.sub("", html)
    if "<head>" not in html:
        raise SystemExit(f"No <head> in {path}")
    html = html.replace("<head>", f"<head>\n    {snippet}", 1)
    pathlib.Path(path).write_text(html, encoding="utf-8")
PY
}

pick_device() {
  python3 - "$@" <<'PY'
import json
import subprocess
import sys

needles = [item.lower() for item in sys.argv[1:]]
data = json.loads(subprocess.check_output(["xcrun", "simctl", "list", "devices", "available", "-j"]))
devices = []
for runtime, items in data.get("devices", {}).items():
    runtime_l = runtime.lower()
    if "ios" not in runtime_l:
        continue
    for device in items:
        if device.get("isAvailable") is False:
            continue
        devices.append((runtime, device.get("name", ""), device.get("udid", "")))

def matches(needle, name):
    name_l = name.lower()
    if needle not in name_l:
        return False
    # Keep 6.3-inch picks from matching Pro Max / Plus / Air names.
    if needle in {"iphone 18 pro", "iphone 17 pro", "iphone 16 pro", "iphone 15 pro"}:
        return "max" not in name_l
    if needle in {"iphone 17", "iphone 16", "iphone 15"}:
        return all(token not in name_l for token in ("pro", "max", "plus", "air", "e"))
    return True

for needle in needles:
    for runtime, name, udid in devices:
        if matches(needle, name):
            print(f"{udid}\t{name}\t{runtime}")
            raise SystemExit(0)
raise SystemExit(1)
PY
}

create_device() {
  local name="$1"
  local type_id="$2"
  local runtime
  runtime="$(xcrun simctl list runtimes available | awk '/iOS/{print $NF}' | tail -n 1)"
  if [[ -z "$runtime" ]]; then
    return 1
  fi
  xcrun simctl create "$name" "$type_id" "$runtime" >/dev/null
}

ensure_device() {
  local label="$1"
  shift
  local names=()
  local types=()
  local mode="names"
  for arg in "$@"; do
    if [[ "$arg" == "--" ]]; then
      mode="types"
      continue
    fi
    if [[ "$mode" == "names" ]]; then
      names+=("$arg")
    else
      types+=("$arg")
    fi
  done

  local picked=""
  if picked="$(pick_device "${names[@]}")"; then
    echo "$picked"
    return 0
  fi

  local type_id
  for type_id in "${types[@]}"; do
    if xcrun simctl list devicetypes | grep -F "$type_id" >/dev/null; then
      echo "Creating simulator for $label ($type_id)..." >&2
      if create_device "$label" "$type_id"; then
        if picked="$(pick_device "$label" "${names[@]}")"; then
          echo "$picked"
          return 0
        fi
      fi
    fi
  done

  echo "Warning: no simulator found for $label. Skipping." >&2
  return 1
}

boot_device() {
  local udid="$1"
  xcrun simctl boot "$udid" >/dev/null 2>&1 || true
  xcrun simctl bootstatus "$udid" -b
}

override_status_bar() {
  local udid="$1"
  xcrun simctl status_bar "$udid" override \
    --time "9:41" \
    --dataNetwork wifi \
    --wifiMode active \
    --wifiBars 3 \
    --cellularMode active \
    --cellularBars 4 \
    --batteryState charged \
    --batteryLevel 100
}

image_size() {
  local file="$1"
  python3 - "$file" <<'PY'
import struct
import sys
import zlib

path = sys.argv[1]
with open(path, "rb") as handle:
    data = handle.read()
if data[:8] != b"\x89PNG\r\n\x1a\n":
    raise SystemExit("not a png")
# IHDR follows the 8-byte signature and 8-byte chunk header.
width, height = struct.unpack(">II", data[16:24])
print(f"{width}x{height}")
PY
}

png_is_mostly_black() {
  local file="$1"
  python3 - "$file" <<'PY'
import struct
import sys
import zlib

path = sys.argv[1]
with open(path, "rb") as handle:
    data = handle.read()
if data[:8] != b"\x89PNG\r\n\x1a\n":
    raise SystemExit(1)

pos = 8
width = height = None
idat = b""
while pos + 8 <= len(data):
    length = struct.unpack(">I", data[pos:pos + 4])[0]
    ctype = data[pos + 4:pos + 8]
    chunk = data[pos + 8:pos + 8 + length]
    pos += 12 + length
    if ctype == b"IHDR":
        width, height, bit_depth, color_type = struct.unpack(">IIBB", chunk[:10])
    elif ctype == b"IDAT":
        idat += chunk
    elif ctype == b"IEND":
        break

if not width or bit_depth != 8 or color_type not in (2, 6):
    raise SystemExit(1)

raw = zlib.decompress(idat)
bpp = 3 if color_type == 2 else 4
stride = width * bpp
rows = []
i = 0
prev = bytearray(stride)
for _ in range(height):
    filter_type = raw[i]
    i += 1
    row = bytearray(raw[i:i + stride])
    i += stride
    if filter_type == 1:
        for x in range(stride):
            left = row[x - bpp] if x >= bpp else 0
            row[x] = (row[x] + left) & 255
    elif filter_type == 2:
        for x in range(stride):
            row[x] = (row[x] + prev[x]) & 255
    elif filter_type == 3:
        for x in range(stride):
            left = row[x - bpp] if x >= bpp else 0
            row[x] = (row[x] + ((left + prev[x]) // 2)) & 255
    elif filter_type == 4:
        for x in range(stride):
            a = row[x - bpp] if x >= bpp else 0
            b = prev[x]
            c = prev[x - bpp] if x >= bpp else 0
            p = a + b - c
            pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
            pr = a if pa <= pb and pa <= pc else (b if pb <= pc else c)
            row[x] = (row[x] + pr) & 255
    elif filter_type != 0:
        raise SystemExit(1)
    rows.append(row)
    prev = row

# Sample a grid of pixels. A powered-off Duo display is nearly all black.
dark = 0
total = 0
step_y = max(1, height // 40)
step_x = max(1, width // 40)
for y in range(0, height, step_y):
    row = rows[y]
    for x in range(0, width, step_x):
        o = x * bpp
        total += 1
        if row[o] < 12 and row[o + 1] < 12 and row[o + 2] < 12:
            dark += 1
raise SystemExit(0 if total and dark / total > 0.98 else 1)
PY
}

capture() {
  local udid="$1"
  local dest="$2"
  local display="${3:-}"
  mkdir -p "$(dirname "$dest")"
  if [[ -n "$display" ]]; then
    xcrun simctl io "$udid" screenshot --display="$display" "$dest"
  else
    xcrun simctl io "$udid" screenshot "$dest"
  fi
}

try_open_duo_inner() {
  local udid="$1"
  open -a DeviceHub >/dev/null 2>&1 || open -a "Device Hub" >/dev/null 2>&1 || true
  if command -v devicehubctl >/dev/null 2>&1; then
    devicehubctl "$udid" pose open >/dev/null 2>&1 || true
    sleep 4
  fi
}

install_and_launch() {
  local udid="$1"
  xcrun simctl terminate "$udid" "$BUNDLE_ID" >/dev/null 2>&1 || true
  xcrun simctl uninstall "$udid" "$BUNDLE_ID" >/dev/null 2>&1 || true
  xcrun simctl install "$udid" "$APP_PATH"
  xcrun simctl launch "$udid" "$BUNDLE_ID" >/dev/null
  sleep 5
}

capture_scenes() {
  local slug="$1"
  local udid="$2"
  local duo="${3:-}"

  boot_device "$udid"
  override_status_bar "$udid"

  local scene
  for scene in "${SCENES[@]}"; do
    echo "Capturing $slug / $scene"
    inject_scene "$scene"
    install_and_launch "$udid"

    if [[ "$duo" == "duo" ]]; then
      local outer="$OUT/${slug}-outer-${scene}.png"
      local inner="$OUT/${slug}-inner-${scene}.png"
      capture "$udid" "$outer" "primary" || capture "$udid" "$outer"
      echo "  outer $(image_size "$outer")"

      capture "$udid" "$inner" "primary-1" || true
      if [[ ! -f "$inner" ]] || png_is_mostly_black "$inner"; then
        try_open_duo_inner "$udid"
        capture "$udid" "$inner" "primary-1" || capture "$udid" "$inner" "3" || true
      fi
      if [[ -f "$inner" ]] && ! png_is_mostly_black "$inner"; then
        echo "  inner $(image_size "$inner")"
      else
        echo "Warning: iPhone Duo inner display for $scene was blank. Open the Duo in Device Hub and capture 2007x2853 by hand if needed." >&2
        rm -f "$inner"
      fi
    else
      local dest="$OUT/${slug}-${scene}.png"
      capture "$udid" "$dest"
      echo "  $(image_size "$dest")"
    fi
  done

  xcrun simctl terminate "$udid" "$BUNDLE_ID" >/dev/null 2>&1 || true
  xcrun simctl status_bar "$udid" clear >/dev/null 2>&1 || true
}

REQUIRED_OK=0

if device="$(ensure_device "iPhone 6.3" \
  "iphone 18 pro" "iphone 17 pro" "iphone 17" "iphone 16 pro" "iphone 16" "iphone 15 pro" "iphone 15" \
  -- \
  "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro" \
  "com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro" \
  "com.apple.CoreSimulator.SimDeviceType.iPhone-17" \
  "com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro")"; then
  udid="${device%%$'\t'*}"
  echo "6.3-inch iPhone: $device"
  capture_scenes "iphone-6.3" "$udid"
  REQUIRED_OK=1
else
  echo "Warning: the required 6.3-inch iPhone simulator is missing." >&2
fi

if device="$(ensure_device "iPhone 6.9" \
  "iphone 18 pro max" "iphone 17 pro max" "iphone air" "iphone 16 pro max" "iphone 16 plus" \
  -- \
  "com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro-Max" \
  "com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro-Max" \
  "com.apple.CoreSimulator.SimDeviceType.iPhone-Air")"; then
  udid="${device%%$'\t'*}"
  echo "6.9-inch iPhone: $device"
  capture_scenes "iphone-6.9" "$udid"
fi

if device="$(ensure_device "iPhone Duo" \
  "iphone duo" \
  -- \
  "com.apple.CoreSimulator.SimDeviceType.iPhone-Duo")"; then
  udid="${device%%$'\t'*}"
  echo "iPhone Duo: $device"
  capture_scenes "iphone-duo" "$udid" "duo"
fi

if device="$(ensure_device "iPad 13" \
  "ipad pro 13-inch" "ipad air 13-inch" "ipad pro (12.9-inch)" \
  -- \
  "com.apple.CoreSimulator.SimDeviceType.iPad-Pro-13-inch-M5-12GB" \
  "com.apple.CoreSimulator.SimDeviceType.iPad-Pro-13-inch-M4-8GB" \
  "com.apple.CoreSimulator.SimDeviceType.iPad-Air-13-inch-M4")"; then
  udid="${device%%$'\t'*}"
  echo "13-inch iPad: $device"
  capture_scenes "ipad-13" "$udid"
fi

if [[ "$REQUIRED_OK" -ne 1 ]]; then
  echo "The required 6.3-inch iPhone screenshots were not captured." >&2
  exit 1
fi

echo "Screenshots written to $OUT"
ls -1 "$OUT"
