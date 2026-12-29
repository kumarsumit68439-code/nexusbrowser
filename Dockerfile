FROM node:20-slim

RUN apt-get update && apt-get install -y \
    chromium \
    git \
    python3 \
    --no-install-recommends && rm -rf /var/lib/apt/lists/*

ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
ENV HOST=0.0.0.0
ENV PORT=9222

WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev

COPY . .

RUN node -e '
const fs = require("fs");
if (!fs.existsSync("auth.json")) fs.writeFileSync("auth.json", JSON.stringify({ password: "" }));
if (!fs.existsSync("tasks.json")) fs.writeFileSync("tasks.json", "[]");
if (!fs.existsSync("telegram.json")) fs.writeFileSync("telegram.json", JSON.stringify({ enabled: false, botToken: "", allowedChatId: "" }));
if (!fs.existsSync("whatsapp.json")) fs.writeFileSync("whatsapp.json", JSON.stringify({ enabled: false, apiUrl: ["https:/","facebook.com","v21.0"].join("/"), phoneNumberId: "", accessToken: "", verifyToken: "nexus_wa_verify_2026", allowedPhoneNumber: "" }));
'

EXPOSE 9222
CMD ["node", "server.js"]
