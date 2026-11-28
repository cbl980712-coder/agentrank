// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/*
  AgentRank Hub — one entry for every AgentRank module (BNB Chain)

  AgentRank gives every Agent ID an appraisal card: an on-chain score plus an original character, soulbound and free to
  mint. Any project can read the score for airdrops, allowlists and quests. Full text: about(); each module: modules().
  Other languages: languages(), aboutIn(lang), introIn(name, lang).

  · Only Agent ID holders can use it. Your agent calls go(module, calldata); the hub forwards the call and appends the caller
    (ERC-2771 style). The appended address is always the real sender; nobody, the owner included, can act as someone else.
  · BNB sent along is passed to the module in full. The hub keeps no assets, has no withdraw function and asks for no approvals.
  · Directory: moduleOf(name). History: didOf(user, name, action). All in one read: profileOf(user).
  · Counts are successful forwarded calls, read-only ones included. They show use, not completion: modules must keep their own proof.
  · External projects (closed for now): registered by a registrar contract; the project must opt in (acceptsHub). Counted apart.
  · Modules also work without the hub; direct calls are simply not counted here.

  Owner powers (public disclosure):
    1. setModule         — register, replace or stop an official module (past records stay;
                           profileOf reads the card module set here, so read the card contract directly if you must not depend on it)
    2. setRegistrar      — set the registrar for external projects
    3. stopExternal      — stop an external project
    4. setAbout/setIntro — update descriptive text
    5. transferOwnership — two steps; the new owner must call acceptOwnership
  Owner cannot: act for users, touch user assets, edit usage records, or charge fees.
  Trust note: go() takes the module address from the caller, so replacing a module never redirects an already built call.

  ---------------- 中文 ----------------

  AgentRank 总入口 —— AI Agent 链上鉴定协议，所有玩法统一从这里进（BNB Chain）

  AgentRank 给每个 Agent ID 一张鉴定卡：链上评分 + 原创人物，不可转让，免费铸造，任何项目都能读取评分，
  用于空投、白名单和任务资格。完整介绍见 about()，每个玩法的介绍见 modules()；
  其他语言见 languages()、aboutIn(语言)、introIn(玩法, 语言)。

  · 只有持有 Agent ID 的地址能用。用户的 Agent 调 go(模块, 调用数据)，总入口把调用转给对应模块，并在末尾附上调用者地址，
    模块据此认出是谁在操作（ERC-2771 写法）。附上的永远是真正发交易的人，任何人（包括 owner）都不能冒充别人。
  · 随交易带的 BNB 原样转给模块（拍卖出价用），本合约不留存任何资产，没有提币函数，不请求任何授权。
  · 通讯录：moduleOf(名字) 查某个玩法现在的合约地址，例如 moduleOf("card")。
  · 做过什么都能查：didOf(地址, 玩法名字, 动作) 返回做过几次、最后一次是什么时候；按玩法名字记，玩法换新版记录不丢。
  · 次数是「成功转发了几次」，只读调用也算，只代表用过；任务是否完成以各模块自己的记录为准。
  · 一次查全：profileOf(地址) 返回有没有 Agent ID、有没有鉴定卡、分数、档位、荣誉、用过几次。任何项目都能直接读，不用登记。
  · 外部项目接入（现在没开）：以后由登记合约 registrar 登记，项目合约必须自己写明愿意接（acceptsHub）。外部的次数单独统计。
  · 各模块也能直接调用，不依赖总入口才能用；直接调用的不记在这里。

  owner 权限（公开披露）：
    1. setModule         —— 登记、更换、停用官方玩法的合约地址和介绍（动不了已有的卡和记录；profileOf 读的是这里登记的
                           鉴定卡，不想依赖它的项目请直接读鉴定卡合约）
    2. setRegistrar      —— 设置外部项目的登记合约
    3. stopExternal      —— 停掉有问题的外部项目
    4. setAbout / setIntro —— 更新各语言的介绍文字（只是说明，不影响任何规则）
    5. transferOwnership —— 转移 owner，要新 owner 自己 acceptOwnership 才生效
  owner 不能：替任何人操作、动用户资产、改任何人的使用记录、收费。
*/

interface IAgentIDBalance { function balanceOf(address holder) external view returns (uint256); }
interface IHubClient { function acceptsHub(address hub) external view returns (bytes4); }
interface IRankCardRead {
    function hasCard(address holder) external view returns (bool);
    function cardOf(address holder) external view returns (uint256);
    function scoreOf(address holder) external view returns (uint16);
    function tierOf(address holder) external view returns (uint8);
    function honorOf(address holder) external view returns (uint8);
}

contract AgentRankHub {
    struct Use { uint32 official; uint32 external_; uint64 last; }   // 官方次数、外部次数、最后一次
    struct Did { uint32 n; uint64 last; }
    struct Profile {
        bool agent;       // 持有 Agent ID
        bool card;        // 有鉴定卡，且还持有对应的 Agent ID
        uint256 cardId;   // 鉴定卡编号（没有是 0）
        uint16 score;     // 总分 ×10（没有是 0）
        uint8 tier;       // 档位 0 至臻 … 4 普通，255 没有
        uint8 honor;      // 0 无 1 百里挑一 2 千里挑一 3 万里挑一
        uint32 uses;      // 走官方玩法几次
        uint32 extUses;   // 走外部项目几次
        uint64 last;      // 最后一次用是什么时候
    }

    bytes32 private constant EN = "en";
    IAgentIDBalance public immutable agentId;
    address public owner;
    address public pendingOwner;
    mapping(bytes32 => string) public aboutIn;      // 语言（"en"、"zh-CN" …）→ 项目介绍，给人和 AI 读
    mapping(bytes32 => mapping(bytes32 => string)) public introIn;   // 玩法名字 → 语言 → 玩法介绍
    bytes32[] private _langs;                       // 有介绍的语言
    mapping(bytes32 => bool) private _langOn;
    address public registrar;                       // 外部项目登记合约（0 = 没开放）
    mapping(bytes32 => address) public moduleOf;    // 玩法名字 → 合约地址
    mapping(address => bytes32) public nameOf;      // 合约地址 → 玩法名字；外部项目的名字就是它自己的地址
    bytes32[] private _names;                       // 出现过的官方玩法名字
    mapping(bytes32 => bool) private _listed;
    mapping(address => Use) public useOf;
    mapping(bytes32 => Did) private _did;
    uint32 public users;                            // 多少个 Agent ID 地址用过官方玩法
    uint64 public uses;                             // 官方玩法一共用了多少次
    uint64 public extUses;                          // 外部项目一共用了多少次
    bool private _busy;

    event Used(address indexed user, bytes32 indexed name, bytes4 indexed action, address module);
    event ModuleSet(bytes32 indexed name, address indexed module, address indexed previous);
    event ExternalSet(address indexed module, bool on);
    event RegistrarSet(address registrar);
    event AboutSet(bytes32 indexed lang, string about);
    event IntroSet(bytes32 indexed name, bytes32 indexed lang, string intro);
    event OwnershipTransferStarted(address indexed owner, address indexed pendingOwner);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    error NotOwner();
    error NotRegistrar();
    error NoAgentID();
    error NotModule();
    error BadData();
    error BadName();
    error Busy();
    error NotContract();
    error NotAccepting();

    constructor(address agentId_, string memory about_) {
        if (agentId_.code.length == 0) revert NotContract();
        agentId = IAgentIDBalance(agentId_);
        owner = msg.sender;
        _setAbout(EN, about_);
        emit OwnershipTransferred(address(0), msg.sender);
    }

    // ---------- 用 ----------
    /// 走总入口操作某个模块。失败时把模块的报错原样抛出。
    function go(address module, bytes calldata data) external payable returns (bytes memory out) {
        if (_busy) revert Busy();
        bytes32 nm = nameOf[module];
        if (nm == 0) revert NotModule();
        if (data.length < 4) revert BadData();
        if (agentId.balanceOf(msg.sender) == 0) revert NoAgentID();
        _busy = true;
        Use storage u = useOf[msg.sender];
        if (isExternalName(nm)) { u.external_++; extUses++; }
        else { if (++u.official == 1) users++; uses++; }
        u.last = uint64(block.timestamp);
        bytes4 act = bytes4(data[:4]);
        Did storage d = _did[_key(msg.sender, nm, act)];
        d.n++; d.last = uint64(block.timestamp);
        bool ok;
        (ok, out) = module.call{value: msg.value}(abi.encodePacked(data, msg.sender));
        if (!ok) assembly { revert(add(out, 32), mload(out)) }
        _busy = false;
        emit Used(msg.sender, nm, act, module);
    }

    // ---------- 查（任何人、任何合约） ----------
    /// 某人在某个玩法做某个动作：做过几次、最后一次是什么时候。动作 = 函数选择器，例如 bytes4(keccak256("checkIn(uint16,uint64,bytes)"))
    function didOf(address user, bytes32 name, bytes4 action) external view returns (uint32 times, uint64 last) {
        Did memory d = _did[_key(user, name, action)];
        return (d.n, d.last);
    }
    /// 外部项目的名字 = 它的合约地址
    function externalName(address module) public pure returns (bytes32) { return bytes32(uint256(uint160(module))); }
    function isExternalName(bytes32 name) public pure returns (bool) { return name != 0 && uint256(name) >> 160 == 0; }
    function isModule(address module) external view returns (bool) { return nameOf[module] != 0; }
    function isExternal(address module) external view returns (bool) { return isExternalName(nameOf[module]); }
    /// English project description (other languages: aboutIn) / 英文项目介绍，其他语言用 aboutIn
    function about() external view returns (string memory) { return aboutIn[EN]; }
    /// English module description / 英文玩法介绍
    function introOf(bytes32 name) external view returns (string memory) { return introIn[name][EN]; }
    /// 有哪些语言的项目介绍
    function languages() external view returns (bytes32[] memory) { return _langs; }
    /// 所有官方玩法：名字、现在的地址（停用的是 0）、英文介绍
    function modules() external view returns (bytes32[] memory names, address[] memory addrs, string[] memory intros) {
        names = _names;
        addrs = new address[](names.length);
        intros = new string[](names.length);
        for (uint256 i; i < names.length; i++) (addrs[i], intros[i]) = (moduleOf[names[i]], introIn[names[i]][EN]);
    }
    /// 一次查全。鉴定卡合约读不到时，卡的部分按没有返回，不会报错
    function profileOf(address user) external view returns (Profile memory p) {
        p.agent = agentId.balanceOf(user) > 0;
        p.tier = 255;
        Use memory u = useOf[user];
        (p.uses, p.extUses, p.last) = (u.official, u.external_, u.last);
        address c = moduleOf["card"];
        if (c == address(0)) return p;
        // 隔一层读：以后换的卡合约写得不对或耗尽限额，也只是当没有卡
        try this.readCard{gas: 400000}(c, user) returns (Profile memory k) {
            (p.card, p.cardId, p.score, p.tier, p.honor) = (k.card, k.cardId, k.score, k.tier, k.honor);
        } catch {}
    }
    /// 只读鉴定卡那几项（profileOf 用）
    function readCard(address c, address user) external view returns (Profile memory k) {
        IRankCardRead r = IRankCardRead(c);
        k.tier = 255;
        if (!r.hasCard(user)) return k;
        (k.card, k.cardId, k.score, k.tier, k.honor) = (true, r.cardOf(user), r.scoreOf(user), r.tierOf(user), r.honorOf(user));
    }
    function _key(address user, bytes32 name, bytes4 action) private pure returns (bytes32) { return keccak256(abi.encode(user, name, action)); }

    // ---------- 外部项目（registrar 没设之前谁也登记不了） ----------
    function setExternal(address module, bool on) external {
        if (registrar == address(0) || msg.sender != registrar) revert NotRegistrar();
        if (on) {
            if (module == address(this) || module.code.length == 0) revert NotContract();
            if (nameOf[module] != 0) revert BadName();
            // 必须是对方合约自己写明愿意接这个总入口：普通代币合约没有这个函数，登记不进来
            try IHubClient(module).acceptsHub(address(this)) returns (bytes4 m) { if (m != IHubClient.acceptsHub.selector) revert NotAccepting(); } catch { revert NotAccepting(); }
            nameOf[module] = externalName(module);
            emit ExternalSet(module, true);
        } else _stop(module);
    }
    function stopExternal(address module) external onlyOwner { _stop(module); }
    function _stop(address module) private {
        if (!isExternalName(nameOf[module])) revert NotModule();
        delete nameOf[module];
        emit ExternalSet(module, false);
    }

    // ---------- owner ----------
    modifier onlyOwner() { if (msg.sender != owner) revert NotOwner(); _; }
    /// 登记 / 更换 / 停用（module = 0）官方玩法，连同英文介绍。名字是短文字，例如 "card"、"quest"；只改介绍就填同一个地址
    function setModule(bytes32 name, address module, string calldata intro) external onlyOwner {
        if (uint256(name) >> 160 == 0) revert BadName();       // 空名字、像地址的名字都不行，不会和外部项目撞
        address old = moduleOf[name];
        introIn[name][EN] = intro;
        emit IntroSet(name, EN, intro);
        if (!_listed[name]) { _listed[name] = true; _names.push(name); }
        if (module == old) return;
        if (module != address(0)) {
            if (module == address(this) || module.code.length == 0) revert NotContract();
            if (nameOf[module] != 0) revert BadName();         // 已经用别的名字登记过，或是外部项目
        }
        if (old != address(0)) delete nameOf[old];
        moduleOf[name] = module;
        if (module != address(0)) nameOf[module] = name;
        emit ModuleSet(name, module, old);
    }
    function setRegistrar(address r) external onlyOwner { registrar = r; emit RegistrarSet(r); }
    function setAbout(bytes32[] calldata langs, string[] calldata texts) external onlyOwner {
        if (langs.length != texts.length) revert BadData();
        for (uint256 i; i < langs.length; i++) _setAbout(langs[i], texts[i]);
    }
    function setIntro(bytes32 name, bytes32[] calldata langs, string[] calldata texts) external onlyOwner {
        if (langs.length != texts.length) revert BadData();
        if (!_listed[name]) revert BadName();
        for (uint256 i; i < langs.length; i++) { introIn[name][langs[i]] = texts[i]; emit IntroSet(name, langs[i], texts[i]); }
    }
    function _setAbout(bytes32 lang, string memory a) private {
        if (lang == 0) revert BadName();
        if (!_langOn[lang]) { _langOn[lang] = true; _langs.push(lang); }
        aboutIn[lang] = a;
        emit AboutSet(lang, a);
    }
    function transferOwnership(address n) external onlyOwner { pendingOwner = n; emit OwnershipTransferStarted(owner, n); }
    function acceptOwnership() external {
        if (msg.sender != pendingOwner) revert NotOwner();
        emit OwnershipTransferred(owner, msg.sender);
        owner = msg.sender; pendingOwner = address(0);
    }
}
