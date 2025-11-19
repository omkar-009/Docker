FROM node:18-alpine

WORKDIR /usr/src/app

# Copy package files first (for caching)
COPY package*.json ./

# Install dependencies
RUN npm ci --only=production

# Copy the rest of your project
COPY . .

EXPOSE 3000

CMD ["node", "src/app.js"]
