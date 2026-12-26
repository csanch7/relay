FROM public.ecr.aws/docker/library/node:24-alpine AS frontend-build
WORKDIR /src/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
RUN npm run build

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY backend/Relay.csproj backend/packages.lock.json backend/
RUN dotnet restore backend/Relay.csproj --locked-mode /p:UseAppHost=false

COPY backend/ backend/
RUN dotnet publish backend/Relay.csproj \
    --configuration Release \
    --no-restore \
    --output /app/publish \
    /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app

COPY --from=build /app/publish .
COPY --from=frontend-build /src/frontend/dist/ ./wwwroot/
EXPOSE 8080

ENTRYPOINT ["dotnet", "Relay.dll"]
