[parallel]
check: typecheck lint test

format:
    pnpm format

typecheck:
    pnpm typecheck

lint:
    pnpm exec biome ci

test:
    pnpm test
