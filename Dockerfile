FROM node:22-alpine@sha256:c6834eda01ece9cb38a4d7fac12d334f212bc6361196d8f2346a79ee2b8677bf AS ui
WORKDIR /ui
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
ARG VITE_SENTRY_DSN
ARG VITE_SENTRY_ENVIRONMENT=production
RUN npm run build

FROM maven:3.9-eclipse-temurin-21@sha256:99e61abcff91a9b1333463bd8451fb18495d6eba9250ac66a338b518f8278320 AS backend
WORKDIR /app
COPY pom.xml .
RUN mvn -B -ntp dependency:go-offline
COPY src src
COPY --from=ui /ui/dist/ src/main/resources/static/
RUN mvn -B -ntp -Dmaven.test.skip=true package

FROM eclipse-temurin:21-jre@sha256:29a28010cbba870b62ada5c495c258393aef8476c9ba886059de4901024bbd6b
# No snap services run in the application container.
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --only-upgrade \
    libc-bin libc-gconv-modules-extra libc6 locales login.defs passwd \
    && rm -f /usr/bin/pebble && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=backend /app/target/cartmint-1.0.0.jar /app/cartmint.jar
RUN mkdir /app/media && chown 10001:10001 /app/media
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["java","-jar","/app/cartmint.jar"]
