.PHONY: install up down logs ps migrate seed api-dev web-dev typecheck lint test

install:
	cd backend && npm install
	cd frontend && npm install

up:
	docker compose up --build -d

down:
	docker compose down

logs:
	docker compose logs -f

ps:
	docker compose ps

migrate:
	docker compose run --rm migrate

seed:
	docker compose run --rm migrate node dist/db/seed.js

api-dev:
	cd backend && npm run dev

web-dev:
	cd frontend && npm run dev

typecheck:
	cd backend && npm run typecheck
	cd frontend && npm run typecheck

lint:
	cd backend && npm run lint
	cd frontend && npm run lint

test:
	cd backend && npm test
