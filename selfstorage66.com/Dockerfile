FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY . .
ARG SOURCE_COMMIT
RUN SOURCE_COMMIT="$SOURCE_COMMIT" node -e 'if(!/^[0-9a-f]{40}$/.test(process.env.SOURCE_COMMIT||""))throw new Error("SOURCE_COMMIT must be included during build");require("fs").writeFileSync("release.json", JSON.stringify({build:Math.floor(Date.now()/1000),sha:process.env.SOURCE_COMMIT||"unknown",releaseNotes:"Tenant home portal redirects, single-use login transfers and multi-portal chooser"}))'
RUN mkdir -p /data && chown -R node:node /data
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data
EXPOSE 3000
USER node
CMD ["node", "server.js"]
