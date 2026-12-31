FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY server/index.mjs ./server/index.mjs
RUN mkdir -p /data && chown node:node /data
ENV DATA=/data PORT=8080
VOLUME /data
USER node
EXPOSE 8080
CMD ["node", "server/index.mjs"]
