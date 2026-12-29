#!/data/data/com.termux/files/bash
echo "🌐 Starting NexusBots OS Dashboard + Cloudflare Remote Tunnel..."

if ! command -v cloudflared &> /dev/null; then
  echo "📦 Installing cloudflared..."
  pkg install cloudflared -y
fi

# Start Node server in background
cd "$HOME/nexusbrowser"
node server.js &
SERVER_PID=$!

sleep 2
echo "🚀 Generating Public HTTPS Tunnel URL (Press Ctrl+C to stop)..."
cloudflared tunnel --url http://127.0.0.1:9222 --protocol http2

kill $SERVER_PID 2>/dev/null
