// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/*
  AgentRank Card — soulbound on-chain score credential for Agent ID holders (BNB Chain)

  · Only the holder of an Agent ID can mint, to themselves. A holder can mint once per Agent ID, ever. Free; gas only.
  · The token id equals the Agent ID token id (keccak256 of the name).
  · Not transferable, not approvable (ERC-5192).
  · Base score (max 9.0) = four parts: claim order (max 2.0), name length (2.0), name pattern (2.0), on-chain activity (3.0).
    The scoring server signs the four parts (EIP-712, bound to holder, token, choice, rulesHash, deadline, chain and this contract);
    this contract checks each limit, adds them up and stores them, so anyone can read and recompute them. rulesHash is the
    keccak256 of the published scoring code. The early-mint bonus (max 1.0) is computed here from the mint order.
  · Honors: every 100 / 1,000 / 10,000 mints form a batch. The top score of a full batch (ties: the earlier mint) is
    raised to at least 9.5 / 9.8 / 10. Fully automatic.
  · Character gender and style are chosen by the holder at mint and can never be changed.
  · Scores never change with check-ins, quests or games. Only when a new public rules version is opened can a holder
    re-appraise once per version, with a server signature, and the base score can only go up.
  · A card counts only while its holder still holds that Agent ID: hasCard / scoreOf / tierOf / honorOf return empty otherwise.
    The token itself stays visible (ownerOf / balanceOf); eligibility must be read with hasCard / scoreOf / tierOf.
    If the Agent ID is later issued to someone else, or the holder gets a new one, the dead card is burned on the next mint.
    A dead card keeps its place in a batch: honors go by mint-time score and are not passed to anyone else.
  · An honor raises both scoreOf and tierOf (tierOf always follows scoreOf); card(id) keeps the original appraisal.
  · Any contract can read scoreOf / tierOf / honorOf / cardOf for allowlists and quotas.

  Owner powers (public disclosure):
    1. setSigner         — replace the scoring signer (e.g. key leak)
    2. setBaseURI        — change the image / metadata address
    3. transferOwnership — two steps; the new owner must call acceptOwnership
    4. setHub            — connect the AgentRank Hub, once; afterwards nobody can change it
    5. openReview        — open a new scoring rules version (with the hash of the new published rules)
    6. freezeBaseURI     — lock the image / metadata address forever; cannot be undone
  Owner cannot: edit anyone's score or honor directly, move or burn anyone's card, pause, or charge fees.

  Trust notes: the score parts are computed off-chain and signed by the signer. Whoever controls the signer (the owner can
  replace it) can sign any parts within the limits for a new mint, or a higher sum in an opened re-appraisal, but only for a holder who
  submits it. Images and metadata are served from baseURI. The hub is trusted to report the real caller; a wrong hub could
  act for holders inside this contract (never transfer or burn), so it can be set only once and its source is public.

  ---------------- 中文 ----------------

  AgentRank 鉴定卡 —— Agent ID 持有人的灵魂绑定评分凭证（BNB Chain）

  · 只有持有 Agent ID 的地址能铸造，铸给自己；同一个持有人对同一个 Agent ID 终身只能铸一次。
  · NFT 编号 = 对应 Agent ID 的编号（keccak256(名字)），一一对应。
  · 不可转让、不可授权（ERC-5192 灵魂绑定）。
  · 基础分（满分 9.0）= 领取顺序（最高 2.0）+ 名字长度（2.0）+ 靓号花样（2.0）+ 链上活跃（3.0）。评分服务器对四项分别签名，
    本合约检查每项上限、自己相加并存下明细，谁都能读、能按公开的评分代码重算；rulesHash 是评分代码文件的 keccak256。
    「鉴定早鸟分」（最高 1.0）由本合约按铸造先后自己算。
  · 免费铸造，只付 gas。合约不收钱、不持有任何资产、没有提币函数。
  · 荣誉：按铸造顺序每 100 / 1,000 / 10,000 人一批，批内总分最高者得「百里挑一 / 千里挑一 / 万里挑一」，
    同分先铸者得；批次铸满就揭晓，总分升到 9.5 / 9.8 / 10（原分更高保留原分）。全部由本合约自动记录，无人工评选。
  · 人物性别和出手风格由持有人铸造时选，和基础分一起签名写进卡里，铸成后固定，没有任何人能改。
  · 铸造后分数和档位固定，不随签到、任务、游戏变化（获得荣誉时总分按上面升级）。
  · 补鉴：只有评分规则公开升级（owner 调 openReview，规则版本 +1）后，每张卡才能按新规则补鉴一次，
    基础分只升不降，仍要评分服务器签名；荣誉按铸造时的分数评，补鉴不影响。
  · 卡跟着 Agent ID 走：持有人不再持有对应的 Agent ID（被回收、销毁）时，hasCard / scoreOf / tierOf / honorOf 读不到这张卡。
    卡本身仍能在 ownerOf / balanceOf 看到，判断资格要用 hasCard / scoreOf / tierOf。
    这个 Agent ID 以后重新发给别人、或持有人换了新的，下次铸卡时旧的失效卡会作废。
    失效卡在批次里的名次保留：荣誉按铸造时的分数评，不会转给别人。
  · 获得荣誉后 scoreOf 和 tierOf 一起提升（档位始终跟着总分走）；card(id) 保留最初的鉴定结果。
  · 其他项目可直接读 scoreOf / tierOf / honorOf / cardOf 来设白名单、额度。

  owner 权限（公开披露）：
    1. setSigner      —— 更换评分签名地址（签名私钥泄露时用）
    2. setBaseURI     —— 更换 NFT 图片/元数据地址
    3. transferOwnership —— 转移 owner，要新 owner 自己 acceptOwnership 才生效
    4. setHub         —— 接上总入口，只能接一次，接上后谁也不能换
    5. openReview     —— 公开升级评分规则版本（同时写上新规则的哈希），让所有卡可以按新规则补鉴一次（只升不降，还要服务器签名）
    6. freezeBaseURI  —— 把图片/元数据地址永久锁死，锁上后谁也不能再改
  owner 不能：直接改任何人已铸的分数或荣誉、转走或销毁任何人的卡、暂停合约、增发、收费。

  信任说明：四项分在链下算好，由评分签名地址签名。谁掌握签名地址（owner 可以更换），谁就能给新铸的卡在上限内签任意分，
  或在开放补鉴时签更高的分，但必须持有人自己提交才生效。图片和元数据由 baseURI 提供。总入口负责如实报告真正的操作者，
  接错总入口会让它能在本合约里代别人操作（仍然不能转走或销毁卡），所以只能接一次，且总入口源码公开。
*/

interface IAgentID {
    function ownerOf(uint256 tokenId) external view returns (address);
}

/// 认得总入口：从 AgentRankHub 转来的调用，真正的操作者是末尾附的 20 字节地址；直接调用就是 msg.sender。
abstract contract HubUser {
    address public hub;                              // 总入口；先部署本合约，最后接一次，接上后永远不能换
    event HubSet(address hub);
    error HubAlreadySet();
    error BadHub();
    function _setHub(address h) internal {
        if (hub != address(0)) revert HubAlreadySet();
        if (h.code.length == 0) revert BadHub();
        hub = h;
        emit HubSet(h);
    }
    function _s() internal view returns (address a) {
        a = msg.sender;
        if (a == hub && a != address(0) && msg.data.length >= 24) a = address(bytes20(msg.data[msg.data.length - 20:]));
    }
}

contract AgentRankCard is HubUser {
    // ---------- 基本信息 ----------
    string public constant name = "AGENTRANK";
    string public constant symbol = "ARC";
    IAgentID public immutable agentId;

    address public owner;
    address public pendingOwner;
    address public signer;
    string public baseURI;

    struct Card {
        uint16 base;      // 基础分 ×10（0–90）
        uint16 bonus;     // 鉴定早鸟分 ×10（1–10）
        uint16 score;     // 总分 ×10（0–100）
        uint8 tier;       // 0 至臻 1 传说 2 史诗 3 精品 4 普通
        uint32 mintNo;    // 第几位铸造
        uint64 mintedAt;
        uint8 ver;        // 按第几版评分规则鉴定的
        uint8 gender;     // 人物性别：0 女 1 男（铸造时自己选，固定）
        uint8 style;      // 出手风格：0 激进 1 稳健 2 均衡 3 灵活（铸造时自己选，固定）
        uint8 early;      // 基础分明细 ×10：领取顺序（0–20）
        uint8 nameLength; // 名字长度（0–20）
        uint8 pattern;    // 靓号花样（0–20）
        uint8 activity;   // 链上活跃（0–30）
    }

    mapping(uint256 => Card) private _cards;     // tokenId → 卡
    mapping(uint256 => address) private _owners; // tokenId → 持有人
    mapping(address => uint256) public cardOf;   // 地址 → tokenId（0 = 没有）
    uint32 public totalMinted;
    mapping(bytes32 => bool) private _done;      // 地址 + Agent ID → 铸过没有

    // 荣誉：level 1 百里挑一（每 100 人）、2 千里挑一（每 1,000 人）、3 万里挑一（每 10,000 人）
    struct Leader { uint256 tokenId; uint16 score; uint32 mintNo; }
    mapping(uint8 => mapping(uint256 => Leader)) private _leaders;   // level → 批次号 → 当前最高分

    // ---------- EIP-712 ----------
    bytes32 private constant _DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 public constant MINT_TYPEHASH =
        keccak256("Mint(address to,uint256 agentTokenId,uint8[4] parts,uint8 gender,uint8 style,bytes32 rulesHash,uint64 deadline)");
    bytes32 public constant REVIEW_TYPEHASH =
        keccak256("Review(address to,uint8[4] parts,uint8 ver,uint64 deadline)");
    bytes32 public immutable DOMAIN_SEPARATOR;
    uint8 public rulesVersion = 1;                   // 评分规则版本；升级后每张卡可补鉴一次
    bytes32 public rulesHash;                        // 当前版本评分代码文件的 keccak256
    bool public baseURIFrozen;                       // 图片/元数据地址锁死没有

    // ---------- 事件 ----------
    event Transfer(address indexed from, address indexed to, uint256 indexed tokenId);
    event Chosen(uint256 indexed tokenId, uint8 gender, uint8 style);
    event Locked(uint256 tokenId); // ERC-5192
    event Minted(address indexed holder, uint256 indexed tokenId, uint16 base, uint16 bonus, uint16 score, uint8 tier, uint32 mintNo);
    event Reviewed(address indexed holder, uint256 indexed tokenId, uint8 ver, uint16 base, uint16 score, uint8 tier);
    event Appraised(uint256 indexed tokenId, uint8 early, uint8 nameLength, uint8 pattern, uint8 activity, uint8 rulesVersion, bytes32 rulesHash);
    event RulesVersion(uint8 ver, bytes32 rulesHash);
    event BaseURIFrozen(string baseURI);
    event MetadataUpdate(uint256 tokenId);   // ERC-4906
    event BatchMetadataUpdate(uint256 fromTokenId, uint256 toTokenId);
    event HonorRevealed(uint8 indexed level, uint256 indexed batch, uint256 indexed tokenId, uint32 mintNo);
    event BatchLeader(uint8 indexed level, uint256 indexed batch, uint256 indexed tokenId, uint16 score);
    event SignerChanged(address signer);
    event BaseURIChanged(string baseURI);
    event ContractURIUpdated();              // ERC-7572
    event OwnershipTransferStarted(address indexed owner, address indexed pendingOwner);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    error NotOwner();
    error NotAgentHolder();
    error AlreadyMinted();
    error Expired();
    error BadSignature();
    error BadScore();
    error BadChoice();
    error Soulbound();
    error NoToken();
    error NoReview();
    error Frozen();

    constructor(address agentId_, address signer_, string memory baseURI_, bytes32 rulesHash_) {
        if (signer_ == address(0) || agentId_.code.length == 0 || rulesHash_ == 0) revert BadChoice();
        agentId = IAgentID(agentId_);
        owner = msg.sender;
        signer = signer_;
        baseURI = baseURI_;
        rulesHash = rulesHash_;
        DOMAIN_SEPARATOR = keccak256(abi.encode(
            _DOMAIN_TYPEHASH, keccak256("AgentRank"), keccak256("1"), block.chainid, address(this)));
        emit OwnershipTransferred(address(0), msg.sender);
        emit SignerChanged(signer_);
        emit RulesVersion(1, rulesHash_);
    }

    // ---------- 铸造 ----------
    /// parts = [领取顺序, 名字长度, 靓号花样, 链上活跃]，都 ×10
    function mint(uint256 agentTokenId, uint8[4] calldata parts, uint8 gender, uint8 style, uint64 deadline, bytes calldata sig) external returns (uint256) {
        if (block.timestamp > deadline) revert Expired();
        uint16 base = _sum(parts);
        if (gender > 1 || style > 3) revert BadChoice();
        if (agentId.ownerOf(agentTokenId) != _s()) revert NotAgentHolder();
        _clearDead(agentTokenId);

        bytes32 h = keccak256(abi.encode(MINT_TYPEHASH, _s(), agentTokenId, _partsHash(parts), gender, style, rulesHash, deadline));
        if (_recover(keccak256(abi.encodePacked("\x19\x01", DOMAIN_SEPARATOR, h)), sig) != signer) revert BadSignature();

        uint32 no = ++totalMinted;
        Card storage c = _cards[agentTokenId];
        c.bonus = bonusOf(no);
        c.mintNo = no;
        c.mintedAt = uint64(block.timestamp);
        c.gender = gender;
        c.style = style;
        _setParts(agentTokenId, c, parts, base);

        _owners[agentTokenId] = _s();
        cardOf[_s()] = agentTokenId;

        _rankBatch(agentTokenId, c.score, no);

        emit Transfer(address(0), _s(), agentTokenId);
        emit Locked(agentTokenId);
        emit Chosen(agentTokenId, gender, style);
        emit Minted(_s(), agentTokenId, base, c.bonus, c.score, c.tier, no);
        return agentTokenId;
    }

    /// 四项各有上限：领取 2.0、长度 2.0、靓号 2.0、活跃 3.0（×10），相加就是基础分
    function _sum(uint8[4] calldata p) private pure returns (uint16) {
        if (p[0] > 20 || p[1] > 20 || p[2] > 20 || p[3] > 30) revert BadScore();
        return uint16(p[0]) + p[1] + p[2] + p[3];
    }
    function _partsHash(uint8[4] calldata p) private pure returns (bytes32) {
        return keccak256(abi.encode(p[0], p[1], p[2], p[3]));
    }
    function _setParts(uint256 id, Card storage c, uint8[4] calldata p, uint16 base) private {
        uint16 s = base + c.bonus;
        c.base = base;
        c.score = s;                                 // 基础分最高 90 + 早鸟最高 10，不会超过 100
        c.tier = tierOfScore(s);
        c.ver = rulesVersion;
        (c.early, c.nameLength, c.pattern, c.activity) = (p[0], p[1], p[2], p[3]);
        emit Appraised(id, p[0], p[1], p[2], p[3], rulesVersion, rulesHash);
    }

    /// 同一个 Agent ID 被回收后重新发给别人、或持有人换了新的 Agent ID 时，旧卡已失效：先作废旧卡再铸，不会把人卡死。
    /// 卡还有效就不能再铸；批次里旧卡的成绩保留，不会转给新卡。
    function _clearDead(uint256 id) private {
        address me = _s();
        bytes32 k = keccak256(abi.encode(me, id));
        if (_done[k]) revert AlreadyMinted();                        // 同一个地址对同一个 Agent ID 终身只能铸一次，旧签名不能再用
        _done[k] = true;
        if (_owners[id] != address(0)) _burn(_owners[id], id);       // 上面已确认现在的持有人是 me，所以旧主人的卡必然失效
        uint256 mine = cardOf[me];
        if (mine != 0) { if (isLive(mine)) revert AlreadyMinted(); _burn(me, mine); }
    }
    function _burn(address from, uint256 id) private {
        delete _owners[id];
        delete _cards[id];
        if (cardOf[from] == id) delete cardOf[from];
        emit Transfer(from, address(0), id);
    }

    function _rankBatch(uint256 id, uint16 score, uint32 no) private {
        // 更新三个级别所在批次的最高分（严格大于才换人 → 同分先铸者得）
        for (uint8 lv = 1; lv <= 3; lv++) {
            uint256 b = (no - 1) / batchSize(lv);
            Leader storage L = _leaders[lv][b];
            if (L.mintNo == 0 || score > L.score) {
                _leaders[lv][b] = Leader(id, score, no);
                emit BatchLeader(lv, b, id, score);
            }
            // 这一批铸满：揭晓，通知钱包刷新赢家的卡面
            if (no % batchSize(lv) == 0) {
                Leader memory W = _leaders[lv][b];
                emit HonorRevealed(lv, b, W.tokenId, W.mintNo);
                if (_cards[W.tokenId].mintNo == W.mintNo) emit MetadataUpdate(W.tokenId);   // 赢家的卡已作废重铸就不通知新卡
            }
        }
    }

    // ---------- 补鉴（评分规则升级后才开放，每版一次，只升不降） ----------
    function review(uint8[4] calldata parts, uint64 deadline, bytes calldata sig) external {
        address sender_ = _s();
        if (block.timestamp > deadline) revert Expired();
        uint256 id = cardOf[sender_];
        if (id == 0 || !isLive(id)) revert NoToken();
        Card storage c = _cards[id];
        uint8 v = rulesVersion;
        uint16 base = _sum(parts);
        if (c.ver >= v || base <= c.base) revert NoReview();
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", DOMAIN_SEPARATOR,
            keccak256(abi.encode(REVIEW_TYPEHASH, sender_, _partsHash(parts), v, deadline))));
        if (_recover(digest, sig) != signer) revert BadSignature();
        _setParts(id, c, parts, base);
        emit Reviewed(sender_, id, v, base, c.score, c.tier);
        emit MetadataUpdate(id);
    }

    /// 鉴定早鸟分（×10）：前 100 位 10、前 500 位 8、前 2000 位 6、前 5000 位 4、前 2 万位 2，之后 1
    function bonusOf(uint32 no) public pure returns (uint16) {
        if (no <= 100) return 10;
        if (no <= 500) return 8;
        if (no <= 2000) return 6;
        if (no <= 5000) return 4;
        if (no <= 20000) return 2;
        return 1;
    }

    /// 档位：≥85 至臻、≥72 传说、≥60 史诗、≥48 精品、其余普通（11-23 按真实 Agent ID 抽样重新定）
    function tierOfScore(uint16 s) public pure returns (uint8) {
        if (s >= 85) return 0;
        if (s >= 72) return 1;
        if (s >= 60) return 2;
        if (s >= 48) return 3;
        return 4;
    }

    // ---------- 荣誉 ----------
    function batchSize(uint8 level) public pure returns (uint32) {
        return level == 1 ? 100 : level == 2 ? 1000 : 10000;
    }

    /// 某级别某批次：当前最高分、已铸人数、是否已揭晓（铸满）
    function batchLeader(uint8 level, uint256 batch) external view returns (uint256 tokenId, uint16 score, uint32 mintNo, uint32 filled, bool settled) {
        Leader memory L = _leaders[level][batch];
        uint32 size = batchSize(level);
        uint256 start = batch * uint256(size);
        if (totalMinted <= start) filled = 0;
        else if (uint256(totalMinted) - start >= size) filled = size;
        else filled = uint32(uint256(totalMinted) - start);
        return (L.tokenId, L.score, L.mintNo, filled, filled == size);
    }

    /// 这张卡的荣誉：0 无、1 百里挑一、2 千里挑一、3 万里挑一（只算已铸满的批次，取最高）
    function honor(uint256 tokenId) public view returns (uint8) {
        Card memory c = _cards[tokenId];
        if (c.mintNo == 0) return 0;
        for (uint8 lv = 3; lv >= 1; lv--) {
            uint32 size = batchSize(lv);
            uint256 b = (c.mintNo - 1) / size;
            if (uint256(totalMinted) >= (b + 1) * uint256(size) && _leaders[lv][b].mintNo == c.mintNo) return lv;
        }
        return 0;
    }

    /// 荣誉卡的总分下限（×10）：百里 95、千里 98、万里 100；原分更高就按原分
    function scoreFloor(uint8 level) public pure returns (uint16) {
        return level == 3 ? 100 : level == 2 ? 98 : level == 1 ? 95 : 0;
    }

    function honorOf(address holder) external view returns (uint8) {
        uint256 id = _liveCard(holder);
        return id == 0 ? 0 : honor(id);
    }

    // ---------- 给其他项目读（都只认还持有对应 Agent ID 的卡） ----------
    /// 这张卡还有效：持有人仍然持有对应的 Agent ID
    function isLive(uint256 tokenId) public view returns (bool) {
        address o = _owners[tokenId];
        if (o == address(0)) return false;
        try agentId.ownerOf(tokenId) returns (address a) { return a == o; } catch { return false; }
    }
    function _liveCard(address holder) private view returns (uint256 id) {
        id = cardOf[holder];
        if (id != 0 && !isLive(id)) id = 0;
    }

    function hasCard(address holder) external view returns (bool) { return _liveCard(holder) != 0; }

    /// 铸造时选的人物性别（0 女 1 男）和出手风格（0 激进 1 稳健 2 均衡 3 灵活）
    function choiceOf(uint256 tokenId) external view returns (uint8 gender, uint8 style) {
        if (_owners[tokenId] == address(0)) revert NoToken();
        return (_cards[tokenId].gender, _cards[tokenId].style);
    }

    /// 总分 ×10（含荣誉升级）；没卡或卡已失效返回 0
    function scoreOf(address holder) external view returns (uint16) {
        uint256 id = _liveCard(holder);
        return id == 0 ? 0 : _score(id);
    }

    /// 档位 0–4（含荣誉升级，跟着总分走）；没卡或卡已失效返回 255
    function tierOf(address holder) external view returns (uint8) {
        uint256 id = _liveCard(holder);
        return id == 0 ? 255 : tierOfScore(_score(id));
    }

    function _score(uint256 id) private view returns (uint16) {
        uint16 f = scoreFloor(honor(id));
        return _cards[id].score > f ? _cards[id].score : f;
    }

    function card(uint256 tokenId) external view returns (Card memory) {
        if (_owners[tokenId] == address(0)) revert NoToken();
        return _cards[tokenId];
    }

    // ---------- ERC-721（只读部分）+ 灵魂绑定 ----------
    function balanceOf(address holder) external view returns (uint256) { if (holder == address(0)) revert NoToken(); return cardOf[holder] == 0 ? 0 : 1; }

    function ownerOf(uint256 tokenId) public view returns (address o) {
        o = _owners[tokenId];
        if (o == address(0)) revert NoToken();
    }

    function tokenURI(uint256 tokenId) external view returns (string memory) {
        ownerOf(tokenId);
        return string(abi.encodePacked(baseURI, _toString(tokenId)));
    }

    /// 整套卡的名称、介绍、图标和官网（ERC-7572），给浏览器和市场读；内容在 baseURI 下的 collection
    function contractURI() external view returns (string memory) { return string(abi.encodePacked(baseURI, "collection")); }

    function locked(uint256 tokenId) external view returns (bool) { ownerOf(tokenId); return true; }
    function getApproved(uint256 tokenId) external view returns (address) { ownerOf(tokenId); return address(0); }
    function isApprovedForAll(address, address) external pure returns (bool) { return false; }

    function approve(address, uint256) external pure { revert Soulbound(); }
    function setApprovalForAll(address, bool) external pure { revert Soulbound(); }
    function transferFrom(address, address, uint256) external pure { revert Soulbound(); }
    function safeTransferFrom(address, address, uint256) external pure { revert Soulbound(); }
    function safeTransferFrom(address, address, uint256, bytes calldata) external pure { revert Soulbound(); }

    function supportsInterface(bytes4 id) external pure returns (bool) {
        return id == 0x01ffc9a7   // ERC-165
            || id == 0x80ac58cd   // ERC-721
            || id == 0x5b5e139f   // ERC-721 Metadata
            || id == 0xb45a3c0e   // ERC-5192
            || id == 0x49064906;  // ERC-4906
    }

    // ---------- owner ----------
    modifier onlyOwner() { if (msg.sender != owner) revert NotOwner(); _; }
    function setSigner(address s) external onlyOwner { if (s == address(0)) revert BadChoice(); signer = s; emit SignerChanged(s); }
    function setBaseURI(string calldata u) external onlyOwner { if (baseURIFrozen) revert Frozen(); baseURI = u; emit BaseURIChanged(u); emit BatchMetadataUpdate(0, type(uint256).max); emit ContractURIUpdated(); }
    function freezeBaseURI() external onlyOwner { if (baseURIFrozen) revert Frozen(); baseURIFrozen = true; emit BaseURIFrozen(baseURI); }
    function transferOwnership(address n) external onlyOwner { pendingOwner = n; emit OwnershipTransferStarted(owner, n); }
    function acceptOwnership() external {
        if (msg.sender != pendingOwner) revert NotOwner();
        emit OwnershipTransferred(owner, msg.sender);
        owner = msg.sender; pendingOwner = address(0);
    }
    function setHub(address h) external onlyOwner { _setHub(h); }
    function openReview(bytes32 newRulesHash) external onlyOwner { if (newRulesHash == 0 || newRulesHash == rulesHash) revert BadChoice(); uint8 v = rulesVersion + 1; rulesVersion = v; rulesHash = newRulesHash; emit RulesVersion(v, newRulesHash); }

    // ---------- 工具 ----------
    function _recover(bytes32 digest, bytes calldata sig) private pure returns (address) {
        if (sig.length != 65) return address(0);
        bytes32 r; bytes32 s; uint8 v;
        assembly {
            r := calldataload(sig.offset)
            s := calldataload(add(sig.offset, 32))
            v := byte(0, calldataload(add(sig.offset, 64)))
        }
        if (uint256(s) > 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0) return address(0);
        if (v < 27) v += 27;
        return ecrecover(digest, v, r, s);
    }

    function _toString(uint256 v) private pure returns (string memory) {
        if (v == 0) return "0";
        uint256 t = v; uint256 len;
        while (t != 0) { len++; t /= 10; }
        bytes memory b = new bytes(len);
        while (v != 0) { len--; b[len] = bytes1(uint8(48 + v % 10)); v /= 10; }
        return string(b);
    }
}
