---
name: commit-message
description: Writes the commit message for this repository, with a short typed name and a complete changelog of game balancing changes. Use whenever writing, suggesting or changing a commit message, or when asked to commit.
---

# Commit message

Only stage or commit when the user explicitly asks for it. Otherwise, give the message as text.

## Steps

1. Read the whole diff that will be committed: `git diff --staged`, or `git diff` and the new files if nothing is staged.
2. List every game balancing change in it, with the old and the new value.
3. Write the name, then the changelog.

## Name

- Start with a type and a colon: `feat`, `fix`, `test`, `ci`, `chore`, `style`, `refactor`, `perf`, `docs` or `build`.
- Keep it short, and write it in lowercase and in the present tense: `update`, not `updated`.

## Changelog

Every game balancing change must be in the description, however small. After the name, leave an empty line and write `Changelog:`, then another empty line and one bullet point per change, each on its own line and starting with `*`.

A change is game balancing if it can change the profit, the stars or the difficulty of a level:

- star requirements, the maximum loss and the smallest reference profit
- position limits, fees, order delay, penalties and agreed positions
- the length and speed of a level
- how prices move, and the size, timing, number or behaviour of simulated traders
- the reference strategy
- the starting code, the briefing, the hints and the solution, if they make a level easier or harder
- the shared rules for scoring and matching orders, and the number of markets in a submission

For each bullet point:

- Use the present tense and start with a verb, such as `Change`, `Add` or `Remove`.
- Name the level, and give the old and the new value.
- Only group levels if they change in the same way.
- Never reveal the mechanism of a level, since the user plays them. If a change cannot be described without that, say which level changes and whether it gets easier or harder.

If there is no game balancing change, leave the changelog out. Never add a `Co-Authored-By` line.

## Good example

```
feat: update star criteria for levels 2,7

Changelog:

* Change the star requirements from 25% 50% 75% to 20% 45% 65%
* Change the maximum loss on level 3 from 300 to 305.
```

## Bad example

```
Rebalance levels 2, 7. Small change to level 3.

Changed the star requirements to make the game fairer (25->20, 50->45, 75->65).
```

The name has no type and is too long. The description has no `Changelog:` with bullet points, uses the past tense, and does not say what changed on level 3.
