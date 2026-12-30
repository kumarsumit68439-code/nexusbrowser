FROM rust:1-slim-bookworm AS engine
WORKDIR /src
COPY native-engine .
RUN cargo build --release

FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y \
    chromium \
    git \
    python3 \
    --no-install-recommends && rm -rf /var/lib/apt/lists/*

ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
ENV HOST=0.0.0.0
ENV PORT=9222

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY . .

RUN echo '{"password":""}' > auth.json && \
    echo '[]' > tasks.json && \
    echo '{"enabled":false,"botToken":"","allowedChatId":""}' > telegram.json && echo '{"enabled":false,"botToken":"","allowedUserId":""}' > discord.json && \
    echo '{"enabled":false,"apiUrl":"https://facebook.com","phoneNumberId":"","accessToken":"","verifyToken":"nexus_wa_verify_2026","allowedPhoneNumber":""}' > whatsapp.json

RUN cp providers.default.json providers.json
COPY --from=engine /src/target/release/nexus-engine /usr/local/bin/
ADD https://github.com/h4ckf0r0day/obscura/releases/latest/download/obscura-x86_64-linux.tar.gz /tmp/nb.tgz
ADD https://raw.githubusercontent.com/h4ckf0r0day/obscura/main/LICENSE /opt/nb/LICENSE
RUN tar -xzf /tmp/nb.tgz -C /opt/nb && ln -s /opt/nb/obscura /usr/local/bin/nexus-browser && nexus-browser --help
EXPOSE 9222
CMD ["node", "server.js"]
