#!/data/data/com.termux/files/bash
cd "$HOME/nexusbrowser"

HAS_PASS=$(node -e 'const fs=require("fs"); try{console.log(JSON.parse(fs.readFileSync("auth.json")).password ? "yes" : "no")}catch{console.log("no")}')
if [ "$HAS_PASS" != "yes" ]; then
  echo "❌ Security Block: Pehle dashboard password set karein! Run 'node server.js' aur http://127.0.0.1:9222 par password banayein."
  exit 1
fi

echo "🌐 Starting NexusBots OS Secured Dashboard + Cloudflare Remote Tunnel..."
if ! command -v cloudflared &> /dev/null; then
  pkg install cloudflared -y
fi

node server.js &
SERVER_PID=$!
sleep 2
echo "🚀 Generating Public HTTPS Tunnel URL (Press Ctrl+C to stop)..."
cloudflared tunnel --url http://127.0.0.1:9222 --protocol http2
kill $SERVER_PID 2>/dev/null
