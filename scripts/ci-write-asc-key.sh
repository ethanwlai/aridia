#!/usr/bin/env bash
# Writes the App Store Connect API key to ASC_KEY_PATH.
# ASC_KEY_P8 may be the raw .p8 text or that text encoded as base64.
set -euo pipefail

if [[ -z "${ASC_KEY_P8:-}" ]]; then
  echo "ASC_KEY_P8 is empty." >&2
  exit 1
fi
if [[ -z "${ASC_KEY_PATH:-}" ]]; then
  echo "ASC_KEY_PATH is empty." >&2
  exit 1
fi

mkdir -p "$(dirname "$ASC_KEY_PATH")"
umask 077

python3 - "$ASC_KEY_PATH" <<'PY'
import base64
import os
import pathlib
import sys

dest = pathlib.Path(sys.argv[1])
raw = os.environ.get("ASC_KEY_P8", "").strip()
if not raw:
    raise SystemExit("ASC_KEY_P8 is empty.")

if "BEGIN" in raw:
    text = raw.replace("\\n", "\n")
else:
    padded = raw + ("=" * ((4 - len(raw) % 4) % 4))
    try:
        text = base64.b64decode(padded, validate=False).decode("utf-8")
    except Exception as exc:
        raise SystemExit(f"ASC_KEY_P8 is not valid base64 or PEM text: {exc}") from exc

if "BEGIN" not in text or "PRIVATE KEY" not in text:
    raise SystemExit("ASC_KEY_P8 did not decode to a PEM private key.")

if not text.endswith("\n"):
    text += "\n"
dest.write_text(text, encoding="utf-8")
PY

chmod 600 "$ASC_KEY_PATH"
echo "Wrote App Store Connect API key."
