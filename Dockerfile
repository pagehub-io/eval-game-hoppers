FROM node:20-alpine

WORKDIR /app

# Install deps first for layer caching.
COPY package.json ./
RUN npm install

# Build the static bundle.
COPY tsconfig.json vite.config.ts index.html ./
COPY src ./src
RUN npm run build

# Static server (no extra deps).
COPY serve.mjs ./

EXPOSE 8005
CMD ["node", "serve.mjs"]
