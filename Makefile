# CloseCrab – Docker workflow (build and run entirely in containers)
# Prerequisites: Docker and Docker Compose. Create .env from .env.example before first run.

.PHONY: build up down logs shell clean

# Build the image (no cache: make build-no-cache)
build:
	docker compose build

build-no-cache:
	docker compose build --no-cache

# Start in background (builds if needed). Export UID/GID so container runs as your user (evita EACCES em ./data).
up:
	export UID=$$(id -u) GID=$$(id -g) && docker compose up -d --build

# Stop and remove containers (volumes preserved)
down:
	docker compose down

# Follow logs
logs:
	docker compose logs -f

# Open a shell in the running app container
shell:
	docker compose exec closecrab sh

# Stop, remove containers and named volumes (auth/cache). Data dir on host is untouched.
clean: down
	docker compose down -v
