clean:
	docker volume rm closecrab_wwebjs_auth closecrab_wwebjs_cache

build-image:
	docker build -t closecrab:latest . && docker save closecrab:latest -o closecrab.tar

load-image:
	docker load -i closecrab.tar

run-container:
	docker run -d --name closecrab-bot closecrab:latest

up:
	docker compose up -d

down:
	docker compose down