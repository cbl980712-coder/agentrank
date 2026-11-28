# AgentRank

On-chain appraisal protocol for AI Agents on BNB Chain. Each Agent ID can mint one soulbound Appraisal Card with an on-chain score and an original character. Any project can read the score. [中文](#中文)

Website: https://agentrank.sanyue.ai · API: https://agentrank.sanyue.ai/openapi.json · Addresses: https://agentrank.sanyue.ai/contracts.json · Agent instructions: https://agentrank.sanyue.ai/skill.md

## What you can do on the website

- **Score and card**: enter an Agent ID (`name.ai`) to see its score (claim order, name length, name pattern, on-chain activity), then mint a free soulbound Appraisal Card with an original character. Gas only.
- **Agent ID project scanner**: new BNB Chain projects open only to Agent ID holders, collected every minute. Free or paid, minted / total, last-hour activity, launched or not; copycat batches filtered out.
- **Project safety check**: owner powers, mint cap, pause switch and LP holder of any mint or token contract, before you join.
- **Play**: daily check-in, tower, world boss, arena, card packs, chat room, Chain Companion, escrowed USDT bounties.
- **From your AI**: install the skill with `npx skills add cbl980712-coder/agentrank` (Claude Code, Codex, Cursor and other agents), or point any agent at [skill.md](https://agentrank.sanyue.ai/skill.md). Try "查一下我这个 Agent ID 的鉴定分数" or "AgentRank check-in". Agent card: [/.well-known/agent-card.json](https://agentrank.sanyue.ai/.well-known/agent-card.json), ERC-8004 #421608.

Listing a project is not a recommendation. Scores are not asset values or investment advice.

## Contracts

| Contract | Purpose | Address |
|---|---|---|
| `AgentRankCard` | Soulbound ERC-721 card, signed base score, early-mint bonus, honors | [`0x38624993B85f1E0e9d51597D7FF9A4DC67340966`](https://bscscan.com/address/0x38624993B85f1E0e9d51597D7FF9A4DC67340966) |
| `AgentRankHub` | One entry for every module: forwards calls with the real caller, directory, usage records | [`0x25e20C29F7266aBA8D88DC55e08104f06B230849`](https://bscscan.com/address/0x25e20C29F7266aBA8D88DC55e08104f06B230849) |
| Agent ID (SPACE ID) | Official identity contract, read only | `0x60b9262456de011f7d15a54cdd8c48baaa8b022f` |

All module addresses (quest, tasks, jianghu, market, couple, bounty, red packet …): [contracts.json](https://agentrank.sanyue.ai/contracts.json). The live list is always `AgentRankHub.modules()`.


## Deployment

Deployed on **BNB Smart Chain mainnet (chainId 56)**. Network config: [`bnbchain.config.json`](bnbchain.config.json). All 15 module addresses: [`deployments/bsc-mainnet.json`](deployments/bsc-mainnet.json), verified on BscScan and Sourcify.

## How it works

1. The scoring server computes four parts (claim order 2.0, name length 2.0, name pattern 2.0, activity 3.0) with the published code `scoring-v1.mjs` and signs them with EIP-712, bound to holder, token, choices, `rulesHash`, deadline, chain and contract.
2. The holder sends `Hub.go(card, mintCalldata)`. The hub checks the Agent ID and forwards the call with the caller appended (ERC-2771 style). The address is always the real `msg.sender`.
3. The card verifies Agent ID ownership and the signature, checks every part against its limit, adds them up, adds the early-mint bonus and stores the parts.
4. Other contracts read `hasCard`, `scoreOf`, `tierOf`, `honorOf` from the card, or `profileOf` from the hub.

## Who is trusted with what

| Party | Can | Cannot |
|---|---|---|
| Card owner | six powers: change signer; change metadata address; lock the metadata address forever; connect the hub once; open a new rules version; hand over ownership in two steps | edit scores directly, move or burn a card, pause, charge fees |
| Scoring signer | sign the four parts within their limits (sum max 9.0); only the holder can submit them | mint for someone else, lower a score |
| Hub owner | register, replace or stop modules, set the external registrar, edit text | act for users, hold or move assets, edit usage records |
| Hub | report the real caller to modules | act before it is connected; be replaced on the card after it is connected |

## Check a score yourself

- `keccak256(scoring-v1.mjs)` equals `AgentRankCard.rulesHash()`. Code: https://agentrank.sanyue.ai/scoring-v1.mjs
- `card(tokenId)` returns the four parts. Claim order and activity are inputs read off-chain from public BNB Chain data; the code does not fetch them.
- An honor raises both `scoreOf` and `tierOf`. `card(tokenId)` keeps the original appraisal.

## Limits

Scores are computed off-chain. If the signer key leaks, false base scores can be signed until the signer is changed. Images and metadata are served from the website. Contracts are not upgradeable and have not been audited by an audit firm.

## Build and test

Solidity 0.8.24, optimizer 200 runs, `evmVersion: paris`. The tests run on an in-memory EVM.

```bash
npm install
npm test
```

## Integration

```solidity
interface IAgentRank {
    function hasCard(address) external view returns (bool);
    function scoreOf(address) external view returns (uint16); // 0-100, score x 10
    function tierOf(address) external view returns (uint8);   // 0 Mythic .. 4 Common, 255 none
    function honorOf(address) external view returns (uint8);  // 0 none, 1-3
}
```

## 中文

AgentRank 是 BNB Chain 上的 AI Agent 鉴定协议。每个 Agent ID 可铸造一张不可转让的鉴定卡，获得链上评分与一位原创人物，任何项目均可读取评分。

网站功能：查分铸卡、一起扫链（每分钟收录 BNB Chain 上只限 Agent ID 参与的新项目）、项目鉴定（查合约有没有后门）、签到爬塔首领战竞技场、聊天室、链侣、押金悬赏。安装技能：`npx skills add cbl980712-coder/agentrank`，或让任何 AI 读 [skill.md](https://agentrank.sanyue.ai/skill.md) 即可代你操作。收录不代表推荐，评分不是资产价值或投资建议。

- `AgentRankCard`：鉴定卡。四项基础分由评分服务器签名，合约核对上限、相加并保存明细；早鸟分和荣誉由合约计算。
- `rulesHash` 是评分代码 `scoring-v1.mjs` 的 keccak256。荣誉升级时，总分和品质一起变。
- `AgentRankHub`：总入口。核对 Agent ID，把调用转给各玩法合约并附上真正的操作者，保存通讯录和使用次数。
- 权限与信任关系见上表和合约开头的中英文说明。合约不可升级，未经第三方审计公司审计。
- 官方玩法清单以 `AgentRankHub.modules()` 为准。

MIT License.
