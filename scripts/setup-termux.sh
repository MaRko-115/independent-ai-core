#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

if [[ "${PREFIX:-}" != "/data/data/com.termux/files/usr" ]]; then
  echo "Run this script inside Termux." >&2
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is missing. Install it with: pkg install nodejs-lts" >&2
  exit 1
fi

node -e '
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 5)) {
  console.error("Node.js 22.5 or newer is required. Current: " + process.versions.node);
  process.exit(1);
}
'

if ! command -v git >/dev/null 2>&1; then
  echo "Git is missing. Install it with: pkg install git" >&2
  exit 1
fi

echo "Node.js: $(node --version)"
echo "npm: $(npm --version)"
echo "Git: $(git --version)"
echo "Installing project dependencies..."
npm install --no-audit --no-fund

echo
echo "Termux prerequisites are ready."
echo "Next: export API_BEARER_TOKEN using a private random value, then run npm run start:local."
