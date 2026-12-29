#!/data/data/com.termux/files/usr/bin/bash
echo "⚡ Installing NexusBots & NexusBrowser OS..."
pkg update -y && pkg install -y git nodejs termux-api
if [ ! -d "$HOME/nexusbrowser" ]; then
  git clone https://github.com "$HOME/nexusbrowser"
fi
cd "$HOME/nexusbrowser"
npm install
npm link
echo "✅ Installation Complete! Run 'nexusbots' for CLI or 'node server.js' for Web UI."
