FROM node:24-bookworm-slim

WORKDIR /app

ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/app/data

COPY package.json package-lock.json* ./
RUN npm install --omit=dev --no-audit --no-fund

COPY . .

# Установка шрифта VT323 для PNG-рендерера
RUN mkdir -p /usr/share/fonts/truetype/custom
RUN if [ -f public/fonts/VT323.ttf ]; then cp public/fonts/VT323.ttf /usr/share/fonts/truetype/custom/; fi
RUN apt-get update && apt-get install -y fontconfig && fc-cache -f && rm -rf /var/lib/apt/lists/*

RUN mkdir -p /app/data/ornaments

EXPOSE 3000
CMD ["node", "server.js"]
