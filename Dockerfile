FROM node:20-alpine
WORKDIR /app

# 云托管平台可能注入 PORT，默认 80
ENV PORT=80
ENV HOST=0.0.0.0

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY server.mjs ./
COPY src ./src
COPY static ./static

EXPOSE 80

CMD ["node", "server.mjs"]