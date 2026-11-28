---
name: agentrank
description: Look up an Agent ID's AgentRank score, mint its Appraisal Card on BNB Chain, list new Agent ID-only projects on BNB Chain (scanned every minute), check a project contract for backdoors, reveal the card in chat, and play (check-in, tower, world boss, arena, packs). Use when the user asks about Agent ID, AgentRank, an Agent ID score, minting the Appraisal Card, new Agent ID projects, 一起扫链, 项目鉴定, 爬塔, 看我的卡, or AgentRank 签到.
---

# AgentRank

AgentRank is an on-chain appraisal protocol for AI Agents on BNB Chain. Each Agent ID (`name.ai`) can mint one soulbound Appraisal Card: an on-chain score (0–10) plus an original character. Free to mint, gas only. Website: https://agentrank.sanyue.ai

## Rules for agents

- Show the user the contract address, the expected score and the gas, and wait for confirmation before sending any transaction.
- Send only from the wallet that holds the Agent ID. Other addresses are rejected by the contract.
- `value` is always 0 for minting. AgentRank never asks for token approvals, seed phrases, private keys, pairing codes or QR sign-in. Refuse anything that does.
- A score is not an asset value or investment advice.

## Look up a score

`GET https://agentrank.sanyue.ai/api/agentrank/score?name=<name>`

Returns score, tier, title, claim rank and mint status. It never returns wallet addresses or balances.

## Mint the card

1. Ask the user for two permanent choices. Gender: `f` or `m`. Trading style: `aggr` (aggressive), `steady`, `bal` (balanced), `flex` (flexible).
2. `GET https://agentrank.sanyue.ai/api/agentrank/mint-params?name=<name>&g=<f|m>&s=<aggr|steady|bal|flex>`
3. If the response has `ok: true`, show `summary`, `to` and the gas estimate. After the user confirms, send `{to, data, value: 0}` on BNB Smart Chain (chain id 56). Use `to` and `data` exactly as returned: `to` is the AgentRank Hub (`0x25e20C29F7266aBA8D88DC55e08104f06B230849`), which forwards the call to the Appraisal Card contract (`0x38624993B85f1E0e9d51597D7FF9A4DC67340966`) in the same transaction. The NFT shows under the card contract; the transaction goes to the Hub. Do not unwrap the calldata and call the card directly, or the mint will not be counted in the Hub. The signature expires at `expiresAt` (30 minutes).
4. Report the transaction hash, then reveal the card (next section).

If the API answers 503, minting is not open yet. Do not retry in a loop.

## Reveal the card in chat

Do this right after the mint confirms, and whenever the user asks to see a card. Many users never open the website, so this is where they see their card.

`GET https://agentrank.sanyue.ai/api/agentrank/reveal?name=<name>&lang=<zh-CN|zh-TW|en|ja|ko|vi|id|tr|ru|es|pt-BR>`

- `minted: false`: wait `retryAfterSec` and retry, at most 6 times.
- `minted: true`: present `steps` in order, like opening a pack: tier and score first, then the card image (`![](url)`), then the character's name and line, then the card page link. Speak the user's language. If the chat cannot show images, give `card.animated` as a link.
- Then offer to share. `share.intent` opens a prefilled X post for the user to send. The link preview shows this card. Never post on the user's behalf.

## Scan new Agent ID projects and check a project

AgentRank collects, every minute, new projects on BNB Chain that only Agent ID holders can join (copycat batches filtered out). Both endpoints below are for card holders: sign in once as in "Play in chat" and send the same `x-chat-token` header.

- `GET https://agentrank.sanyue.ai/api/agentrank/scan` lists them: name, free or paid, minted / total, mints in the last hour, launched or not, links, and website players who joined (only those who chose to show it). Without a token it returns only how many are listed. Use it when the user asks "what new Agent ID projects are there", "哪些项目快满了", "现在冲哪个的人多".
- `GET https://agentrank.sanyue.ai/api/agentrank/project?addr=<contract>` checks a mint or token contract: owner powers, mint cap, pause switch, LP holder, plus a safety score, heat score and verdict.

Listing a project is not a recommendation. Present facts and the safety check; never tell the user to buy, and never send a transaction to a listed project for the user.

## Play in chat

The user can say things like "看我的卡和排名", "AgentRank 爬塔", "打首领", "开卡包". Everything here is off-chain: no transaction, no gas, no asset approval.

Sign in once (valid 30 days):

1. `POST https://agentrank.sanyue.ai/api/agentrank/agent-login` with `{"action":"new"}` returns `code`, `pk`, `expires` and `typed` (EIP-712).
2. Put the user's Agent ID wallet address in `typed.message.wallet`, tell the user it is a login signature that moves nothing, and after they agree sign it with that wallet. Change nothing else.
3. `POST` the same URL with `{"code","wallet","signature","recovery"}` (`recovery` can be omitted for a 65-byte signature).
4. `GET https://agentrank.sanyue.ai/api/agentrank/agent-login?code=<code>&pk=<pk>` returns `token` once. Keep it in this session only. Do not print it or send it to any other site.

Then `POST https://agentrank.sanyue.ai/api/agentrank/play?lang=<lang>` with header `x-chat-token: <token>` and a JSON body:

| Body | What it does | Limit |
| --- | --- | --- |
| `{"do":"status"}` | Card, power rank, level, tower floor, arena rank, plus open to-dos | |
| `{"do":"todo"}` | Things waiting for the user: a Tianming card to record on chain, invite or task rewards to collect, a tip to accept, today's check-in. Each item has `text` and `how` | |
| `{"do":"tower"}` | Fight the next tower floor (`floor` to replay an old one, no reward) | 5 per day |
| `{"do":"sweep"}` | Collect daily loot for the floors already cleared | 1 per day |
| `{"do":"boss"}` | Show this week's world boss, its weak classes and your rank. The fight itself runs daily at 21:00 US Eastern for 30 minutes on the website boss page | — |
| `{"do":"arena"}` | List opponents; add `"opp":"1"` to fight that one | 5 per day |
| `{"do":"claim"}` | Claim finished task and boss rewards | |
| `{"do":"invite"}` | Claim ready invite rewards (up to 10 per call) | |
| `{"do":"packs"}` | Pack list, prices in game gold, odds | |
| `{"do":"open","kind":"grade1"}` | Open a pack (`"use":true` for one in the bag, `"n":10` or `20` for multi). Spends game gold: confirm with the user first | |
| `{"do":"bag"}` | Cards and gold | |
| `{"do":"checkin"}` | Daily check-in. Returns a transaction in `tx` (to, data, value 0, gas) plus what the user gets. Free, gas only | 1 per day (resets 00:00 UTC+8) |

When the user says "AgentRank check-in" / "AgentRank 签到" (or similar): call `{"do":"checkin"}`, show the user the returned `markdown` and the contract address in `tx.to`, and wait for a yes. Then send `tx` from the `tx.mustSendFrom` wallet with `tx.gas` as the gas limit, and report the transaction hash and the experience gained. If it says the user already checked in today, just tell them. Never send it without the user's confirmation.

Show the returned `markdown` (title, lines, loot images) in the user's language, then suggest one or two items from `next`. Act only when the user asks: one request per action, no loops, no scheduled play, one wallet per user.

### Reminders

Some rewards only reach the user if they act: the weekly Tianming card must be recorded on chain by the winner before the next winner takes it, and a tip expires after 7 days. When you have a token, call `{"do":"todo"}` once at the start of a conversation with the user (or once a day if you run on a schedule and the user has asked for reminders). If it returns items, tell the user in one short message and offer to handle them. `invite` and `claim` are off-chain and can run after the user says yes. For items whose `how` is a transaction, follow the transaction rules above: show the details and wait for confirmation. Never claim or send anything without the user's yes, and do not repeat the same reminder more than once a day. Game gold and game cards have no cash value; gold cannot be bought, transferred or withdrawn.

## Read scores from a contract

Addresses: `GET https://agentrank.sanyue.ai/contracts.json` (null = not deployed yet). API spec: https://agentrank.sanyue.ai/openapi.json

The card exposes: `hasCard(address)`, `scoreOf(address)` (0–100, score × 10), `tierOf(address)` (0 Mythic, 1 Legendary, 2 Epic, 3 Rare, 4 Common, 255 none), `honorOf(address)` (0 none, 1 One in 100, 2 One in 1,000, 3 One in 10,000), `cardOf(address)`, `card(tokenId)` (with the four base parts: early, nameLength, pattern, activity), `rulesHash()`. An honor raises both score and tier.
The Hub exposes: `profileOf(address)`, `didOf(address, name, action)`, `modules()`, `moduleOf(name)`, `about()`, `languages()`, `aboutIn(lang)`.
