# Build + serve the pure-frontend bundle on :8005.
FROM node:20-alpine

WORKDIR /app

# Install deps first for better layer caching.
COPY package.json ./
RUN npm install

# Build the static bundle.
COPY . .
RUN npm run build

EXPOSE 8005

# Serve the built assets. allowedHosts is enabled in vite.config so the eval
# can reach the app via host.docker.internal.
CMD ["npm", "run", "preview"]
