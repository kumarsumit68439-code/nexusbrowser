#!/usr/bin/env bash
set -e
REPO_DIR="$HOME/nexusbrowser"
if [ ! -d "$REPO_DIR" ]; then
  git clone https://github.com "$REPO_DIR"
fi
cd "$REPO_DIR"
npm install
cp -n providers.default.json providers.json
echo "NexusBrowser v12.1.0 installed successfully!"
