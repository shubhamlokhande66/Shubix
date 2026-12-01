# Autopost on Cloudflare (infra/cloudflare/autopost.wrangler.jsonc): the daily marketing video made by the Shubix studio
# in Google Chrome (the site itself, BASE), finished with FFmpeg, and posted. No website build in here: the studio is the
# live site's. Build from the monorepo root: docker build -f infra/docker/autopost.Dockerfile .
FROM node:22-bookworm-slim
WORKDIR /app
# FFmpeg and fonts for the finish; Google Chrome, not Playwright's Chromium: the studio reads and exports H.264, which
# only Chrome has. Playwright's own FFmpeg films the studio for "app-demo".
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core fonts-noto-core fontconfig ca-certificates curl procps \
    && npm install --prefix /app/pw --no-audit --no-fund playwright-core@1.56.1 \
    && node /app/pw/node_modules/playwright-core/cli.js install --with-deps chrome ffmpeg \
    && rm -rf /var/lib/apt/lists/* /root/.npm
COPY Marketing/autopost ./autopost
COPY FE/mobile-app/modules/shubix-video/android/src/main/assets/fonts/poppins.ttf ./fonts/poppins.ttf
COPY infra/docker/autopost-server.mjs ./server.mjs
ENV NODE_ENV=production PLAYWRIGHT=/app/pw/node_modules/playwright-core CHANNEL=chrome AUTOPOST_FONT=/app/fonts/poppins.ttf \
    AUTOPOST_DIR=/app/autopost/brands/shubix RUNNER_TEMP=/tmp PORT=8080
EXPOSE 8080
CMD ["node", "/app/server.mjs"]
