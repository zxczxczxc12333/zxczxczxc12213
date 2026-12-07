FROM node:24-bookworm-slim

WORKDIR /app

ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/app/data

COPY package.json package-lock.json* ./
RUN npm install --omit=dev --no-audit --no-fund

COPY . .

# Пиксельный шрифт для PNG-рендера (sharp/fontconfig берёт шрифты из системы)
COPY public/fonts/PressStart2P-Regular.ttf /usr/share/fonts/truetype/custom/
RUN apt-get update -qq && apt-get install -y -qq fontconfig && fc-cache -f && rm -rf /var/lib/apt/lists/*

RUN mkdir -p /app/data/ornaments

EXPOSE 3000
CMD ["node", "server.js"]
