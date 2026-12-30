#!/usr/bin/env bash
set -euo pipefail

if ! command -v acton >/dev/null 2>&1; then
  echo "Acton 1.2+ is required. Install it from https://ton.org/acton/ and retry." >&2
  exit 1
fi

if [ -e "orbit-jetton" ]; then
  echo "orbit-jetton/ already exists; refusing to overwrite it." >&2
  exit 1
fi

acton new orbit-jetton --template jetton --agents
echo "Review the generated project, then run: cd orbit-jetton && acton build && acton test"
echo "Deploy to local emulation and Testnet before considering Mainnet."
