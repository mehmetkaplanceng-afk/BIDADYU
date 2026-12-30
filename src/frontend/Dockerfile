# Multi-stage Dockerfile for Frontend (React + Vite + NGINX)
FROM node:20-alpine AS build
WORKDIR /app

COPY src/frontend/package*.json ./
RUN npm ci

COPY src/frontend/ ./
RUN npm run build

FROM nginx:alpine AS final
COPY --from=build /app/dist /usr/share/nginx/html

RUN apk add --no-cache openssl sqlite
COPY docker/site.conf /etc/nginx/site.conf
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY docker/https/https.conf /etc/nginx/https.conf
COPY --chmod=755 docker/https/40-https.sh /docker-entrypoint.d/40-https.sh
COPY --chmod=755 docker/https/sertifika.sh /usr/local/bin/sertifika
COPY --chmod=755 docker/yedekle.sh /usr/local/bin/yedekle

EXPOSE 80 443
CMD ["nginx", "-g", "daemon off;"]
