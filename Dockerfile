FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY prisma ./prisma
COPY prisma.config.ts ./
RUN npx prisma generate
COPY tsconfig.json ./
COPY src ./src
COPY prisma/seed.ts ./prisma/seed.ts
RUN npm run build
EXPOSE 3000
CMD ["sh", "-c", "npm run db:deploy && npm start"]
