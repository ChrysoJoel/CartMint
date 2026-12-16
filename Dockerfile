FROM node:22-alpine AS ui
WORKDIR /ui
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
ARG VITE_SENTRY_DSN
ARG VITE_SENTRY_ENVIRONMENT=production
RUN npm run build

FROM maven:3.9-eclipse-temurin-21 AS backend
WORKDIR /app
COPY pom.xml .
RUN mvn -B -ntp dependency:go-offline
COPY src src
COPY --from=ui /ui/dist/ src/main/resources/static/
RUN mvn -B -ntp -Dmaven.test.skip=true package

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=backend /app/target/cartmint-1.0.0.jar /app/cartmint.jar
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["java","-jar","/app/cartmint.jar"]
