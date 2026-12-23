# C · Shop / Wallet — 数据驱动商店、货币与交易核心

> task-64 · 阶段 C「玩法系统全部上线」· 2026-12-20 · owner `c-shop`
> 交付（**全部新文件**）：`src/gameplay/wallet.ts`、`src/gameplay/shop.ts`、`tests/unit/shop.test.mjs`、本文件。
> 状态：**核心实现 + 44 单测全绿**；未改任何既有文件（未动 `src/gameplay/index.ts`、`package.json`、`app.ts` 等）；**未执行任何 git 操作**。
> 输入：`docs/development-plan.md`（C 阶段「经济与商店」、§5.1 单测层）；`docs/plans/C-gameplay-core.md`（Condition/Effect/GameplayRuntime 契约、`openShop` 落点）；`docs/plans/C-slice-integration.md`（`SaveStateV1.gameplay` 快照）；task-64。

## 1. 结论（TL;DR）

- 新增 2 个零依赖纯 TS 模块（无 DOM / 渲染 / 计时器 / 随机 / 网络；只 import 已有的 `EventBus` 与 gameplay 核心的 types + 校验函数）：
  - `wallet.ts` — 多币种钱包 + 余额读取 helper + `addCounter` Effect 构造 + `WalletService`（带 host 时可原子 `credit()` / `debit()`）；
  - `shop.ts` — `ShopContent` 数据契约、`validateShopContent`、`ShopService`（shop/offer 条件门、有限库存、单次上限、限购、买/卖事务、视图模型、shop 局部事件）。
- **不改 `GameplayState` schema**：钱包余额存 `state.counters["wallet.<currency>"]`，购买计数存 `state.counters["shop.bought.<shopId>.<offerId>"]`。`counters` 已在 `snapshotState()` / `SaveStateV1.gameplay` 里 → 钱包与库存随存档走，零存档层改动。保留命名空间见 §4。
- **复用现有条件 / 效果**：门条件直接走 `runtime.conditionsMet()`（flag / item / counter / stamp / codex / talked / quest / objective / time / weather 与 all / any / not 全套）；每次交易是**一次 `runtime.applyEffects`**：钱包 `addCounter`、`giveItem` / `takeItem`、`shop.bought` 计数、`onBuy` / `onSell` effects → 沿用 GameplayRuntime 的事务、回滚、事件缓冲与任务推进（`giveItem` 会自动产生 collect 目标进度）。没有改 `conditions.ts` / `runtime.ts` 任何一行。
- **`openShop` 落点已接上**：`ShopDef.requireOpen: true` 要求 `state.shops` 含该 shopId；现有 `openShop` effect / `kind:'shop'` interaction 的解锁直接生效。`shop.opened` 仍由现有 runtime 发出，本模块不重复造。
- **交易语义**：`checkBuy` / `checkSell` 纯读预检（`ok` / `reason` / `hint` / `total` / `maxQty`）→ `buy` / `sell` 命令一个事务提交 → 失败返回结构化 `reason`（14 种）与中文默认 hint（条件门用内容 `disabledHint` 覆盖）→ 成功发 `shop.buy` / `shop.sell`，失败发 `shop.denied`。**任何失败都不改状态、不发 runtime 事件**（包括 `onBuy` / `onSell` 中途失败的整体回滚）。
- **数据驱动**：核心源码不含任何 fixture 内容 ID（有单测守卫）；`validateShopContent()` 校验结构、重复 id、悬空引用，并复用 `validateConditions` / `validateEffects`。
- **证据**：`node --experimental-strip-types --test tests/unit/shop.test.mjs` → **44 tests / 44 pass / 0 fail**（约 0.17 s）；`npx tsc --noEmit` → 0 error；`shop + gameplayCore + gameplaySlice + core` 合跑 → **123 pass / 0 fail**；既有 `npm run test:unit`（18 个文件，未含本测试）→ **315 pass / 0 fail**。
- **未做（边界）**：app / UI 接线、正式文案 / 数值、日切补货、折扣 / 动态定价、多物品 bundle、`shops` 并进 `validateGameplayContent`（要改既有文件，未动）、`index.ts` 导出（只新文件约束）——见 §13、§14、§15。

## 2. 任务要求 → 实现 → 证据

| 要求（task-64） | 实现 | 单测证据（`tests/unit/shop.test.mjs`） |
|---|---|---|
| 数据驱动 shop | `ShopContent` / `ShopDef` / `ShopOfferDef` 纯数据；`validateShopContent`；核心无硬编码 id | `shop validation: ...`（5 个）、`data-driven: ...` |
| 买 | `ShopService.checkBuy` + `buy`：条件门 → 价格 → 库存 / 限购 / 余额 → 一次 `applyEffects` | `buy: ...`（12 个） |
| 卖 | `ShopService.checkSell` + `sell`：条件门 → `sellPrice` → 持有数 / 单次上限 → 一次 `applyEffects` | `sell: ...`（7 个） |
| 库存 | 有限 `stock`（`shop.bought` 计数扣减）、`stockLeft`、`purchased`、`maxBuy` / `maxSell`、玩家 `inventory` 持有检查 | `buy: finite stock ...`、`sell: ... insufficient items`、`shop checks: maxQty ...` |
| 条件 | shop `conditions` + offer `conditions` 走 `runtime.conditionsMet`；`requireOpen` 读 `state.shops`（openShop）；time / weather 经 `runtime.setTime/setWeather` | `shop gates: ...`、`offer conditions: ...`、`buy: runtime setTime/setWeather ...` |
| wallet | `wallet.<currency>` 计数器；`WalletService` 多币种 `balance/canAfford/snapshot/credit/debit`；`walletEffect` addCounter | `wallet: ...`（8 个） |
| 接现有 GameplayRuntime 条件 / 效果 | `ShopHost` 结构子集（`state` / `conditionsMet` / `applyEffects` / `content`）；`onBuy` 的 `startQuest` / `unlockCodex` / `addStamp` / `setFlag` 全部走 runtime | `integration: onBuy startQuest + collect ...`、`buy: onBuy effects ...` |
| 事务 / 回滚 | 每次 trade 一次 `runtime.applyEffects`，失败整体回滚且不发事件；`check` 纯读 | `buy: an onBuy failure rolls back ...`、`sell: onSell ... failure rolls back ...`、`buy: insufficient funds ...` |
| 存档续玩 | 余额 / 购买计数在 `counters` → `snapshotState`；`replaceState` 原地恢复后旧 `ShopService` 仍有效 | `wallet: balances persist ...`、`buy: lifetime buyLimit ... persists ...`、`integration: snapshot JSON restores ...`、`integration: ... replaceState ...` |
| 新文件 only / 不 git | 4 个新文件；既有文件零改动；未执行 git | 文件清单与哈希见 §15 |
| test + doc | 本文件 + 44 个 `node:test` 用例 | §11 |

## 3. 模块图 / 依赖

```text
src/gameplay/
  wallet.ts   276 行   WalletService / CurrencyDef / wallet helper / validateCurrencies
  shop.ts     936 行   ShopContent 类型 + 校验 + ShopService（check / buy / sell / view / events）
tests/unit/
  shop.test.mjs  1667 行   44 个 node:test 用例 + 内嵌设计级 fixture
```

依赖方向（其余全部 `import type`，无运行时循环）：

```text
wallet.ts  -> conditions.ts (type: Effect, EffectReport), state.ts (type: GameplayState)
shop.ts    -> wallet.ts (value: WalletService, walletEffect, validateCurrencies)
           -> conditions.ts (value: validateConditions, validateEffects; type: Condition, Effect, EffectReport)
           -> state.ts (type), core/eventBus.ts (value: EventBus)
           -> runtime.ts 不 import；ShopHost 结构兼容由调用方保证
```

- **现有文件零改动**：`GameplayRuntime` / `validateGameplayContent` 不知道 shop / wallet 的存在；调用方在构造 runtime 之后再 `new ShopService(runtime, shopContent)` 即可（§12）。
- `ShopHost` 是 `GameplayRuntime` 的结构子集：`{ state, conditionsMet?, applyEffects, content? }`。已用临时 tsc 断言验证 `const host: ShopHost = runtime` 与 `const wh: WalletHost = runtime` 编译通过（临时文件已删除）。
- `ShopService` 只读 `runtime.state` / `runtime.content`，仅通过 `runtime.conditionsMet()` / `runtime.applyEffects()` 与 runtime 交互。

## 4. 持久化契约：只借用既有 counters / shops

持久化后一个 `GameplayState` 片段示例（全部是已有字段，无 schema 变化）：

```json
{
  "counters": {
    "wallet.coin": 14,
    "wallet.token": 5,
    "shop.bought.shop.tea.tea": 2,
    "shop.bought.shop.tea.giftbox": 1,
    "market.visits": 3
  },
  "shops": ["shop.tea"],
  "inventory": { "item.tea": 2, "item.giftbox": 1 },
  "flags": { "market.open": true, "market.gift.bought": true }
}
```

| state 位置 | 键 | 语义 |
|---|---|---|
| `state.counters` | `wallet.<currency>` | 该币种余额（整数 >= 0；缺省 0；负 / 非有限数读取时夹到 0，小数截断） |
| `state.counters` | `shop.bought.<shopId>.<offerId>` | 该 offer 已购数量（持久）；`stock` 剩余 = `max(0, stock − purchased)`；`buyLimit` 剩余 = `max(0, buyLimit − purchased)` |
| `state.shops` | shop id | 现有 `openShop` effect 写入；`requireOpen: true` 时作为解锁门 |
| `state.inventory` | itemId | 现有库存；买入 `giveItem`、卖出 `takeItem` 由 runtime 维护 |
| `state.flags` / `quests` / … | 内容命名空间 | 只作 Condition 条件读，本模块不写 |

- **保留命名空间**：内容侧不要手写 `wallet.*` 或 `shop.bought.*` 计数器；与 C-gameplay-core 的 `interaction.used.*` 保留 flag 同理。
- **存档**：C 切片现有路径 `runtime.snapshotState()` → JSON 放进 `SaveStateV1.gameplay`（`src/core/saveService.ts` 已有）即可，钱包与库存自动包含；读档 `normalizeGameplayState(raw)` 后新 runtime / 新 `ShopService` 即恢复。**不要用 `toSaveFields()` 的四字段 v1 子集**——它只带 flags / stamps / inventory / quests，会丢 `counters`（与 C-gameplay-core §13.5 的已知边界一致）。
- **`replaceState` 原地恢复**：`runtime.replaceState(snapshot)` 不换 state 对象，已有的 `ShopService` / `WalletService` 仍指向同一对象，可继续用（有单测）。
- **容错**：负数 / 非有限 / 负数购买计数按 0 处理，不抛（有单测）。

## 5. 数据契约

### 5.1 `ShopContent`（独立表，不塞进 `GameplayContent`）

```json
{
  "$comment": "design-level shop table (optional)",
  "currencies": [
    { "id": "coin", "name": "铜钱", "symbol": "文" },
    { "id": "token", "name": "香火券", "symbol": "券" }
  ],
  "shops": [ /* ShopDef[]，至少 1 条，见 5.2 */ ]
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `shops` | `ShopDef[]` | 必填，可为空数组（商店表无内容）；每项 id 全局唯一 |
| `currencies` | `CurrencyDef[]` | 可选；`{ id, name?, symbol?, description? }`，id 唯一；缺省时用隐式币种 |
| `$comment` / `$schema` | string | 可选，作者注释 / schema 指向（校验放行） |

> 为什么独立表：`validateGameplayContent()` 对未知顶层字段报错，且本任务约束「只新文件」。因此 `ShopContent` 由 `validateShopContent(content, runtime.content)` 单独校验（引用用 `runtime.content` 的 items/quests/stamps/codex 当目录）。以后要并入 `GameplayContent` 才需要改 `validate.ts`。

### 5.2 `ShopDef` / `ShopOfferDef`（示例，设计级）

```json
{
  "id": "shop.tea",
  "name": "红门茶肆",
  "description": "卖茶，也收茶。",
  "currency": "coin",
  "requireOpen": true,
  "conditions": [{ "type": "flag", "id": "market.open" }],
  "disabledHint": "茶肆还没开张",
  "maxPerTrade": 5,
  "offers": [
    { "id": "tea", "itemId": "item.tea", "buyPrice": 6, "sellPrice": 2, "stock": 5, "maxPerTrade": 3 },
    {
      "id": "giftbox", "itemId": "item.giftbox",
      "buyPrice": 15, "sellPrice": 5, "stock": 2, "buyLimit": 1,
      "onBuy": [
        { "type": "unlockCodex", "id": "codex.tea" },
        { "type": "setFlag", "id": "market.gift.bought" }
      ]
    },
    {
      "id": "dawn_tea", "itemId": "item.tea", "buyPrice": 4,
      "conditions": [{ "type": "time", "from": "05:00", "to": "07:00" }],
      "disabledHint": "清晨才供应的早茶"
    }
  ]
}
```

**ShopDef**：

| 字段 | 类型 | 默认 / 要求 | 说明 |
|---|---|---|---|
| `id` | string | 必填、唯一 | 同时作为 `state.shops` 解锁 key（`requireOpen`） |
| `name` | string | 必填 | 显示名 |
| `description` | string | 可选 | 显示说明 |
| `currency` | string | 可选 → 钱包默认币种（首个声明币种，否则 `coin`） | 该店所有 offer 共用；币种定义见 5.1 |
| `conditions` | `Condition[]` | 可选 | 整个店的 Condition 门（runtime.conditionsMet） |
| `disabledHint` | string | 可选 | `shop-locked` 时的提示（缺省「商店暂未开放」） |
| `requireOpen` | boolean | 默认 false | true 时还要求 `state.shops.includes(shop.id)`（现有 openShop effect 解锁） |
| `maxPerTrade` | integer >= 1 | 可选 | 全店默认单次数量上限；offer 自己的 `maxPerTrade` 覆盖它 |
| `offers` | `ShopOfferDef[]` | 必填、非空 | offer id 店内唯一 |

**ShopOfferDef**：

| 字段 | 类型 | 默认 / 要求 | 说明 |
|---|---|---|---|
| `id` | string | 必填、店内唯一 | 交易 / 计数 / 事件用 |
| `itemId` | string | 必填；有目录时必须存在 | 买入 `giveItem` / 卖出 `takeItem` 的 item |
| `name` / `description` | string | 可选 | 缺省取 item 目录的 name / description，再缺省取 itemId |
| `buyPrice` | integer >= 0 \| null | 可缺省；`null`/缺省 = 不出售 | 每件买入价（0 合法 = 免费） |
| `sellPrice` | integer >= 0 \| null | 可缺省；`null`/缺省 = 不收购 | 每件卖出所得（0 合法） |
| `stock` | integer >= 0 \| null | 缺省 = 无限 | 有限库存；按已购计数扣减；`0` = 开售即售罄 |
| `maxPerTrade` | integer >= 1 | 可选；缺省用 shop.maxPerTrade | 单次交易上限 |
| `buyLimit` | integer >= 1 \| null | 缺省 = 不限 | 每存档累计限购（与 stock 同时生效） |
| `conditions` | `Condition[]` | 可选 | offer 可用条件，**买与卖共用** |
| `disabledHint` | string | 可选 | `offer-locked` 时的提示（缺省「此商品暂不可交易」） |
| `onBuy` / `onSell` | `Effect[]` | 可选 | 成功交易后追加的现有 Effect；**每笔交易只执行一次**（不乘 qty）；失败整体回滚 |

- **至少一个价格**：`buyPrice` 与 `sellPrice` 不能同时缺省 / null，否则校验报错。
- **价格单一来源**：不读 `ItemDef.price`（C-gameplay-core 说它只声明未强制）；商店表是唯一价格来源，避免隐式回退。
- **无脚本**：条件 / 效果仍是封闭 JSON 标签（沿用 Condition/Effect DSL，无 eval）；本模块没有新增任何条件 / 效果类型。

## 6. 条件门、检查顺序与失败原因

### 6.1 检查顺序（`ShopService.check*` 与 `buy/sell` 共用同一 `evaluate`）

1. 未知 shop → `unknown-shop`；未知 offer → `unknown-offer`。
2. **shop 门**：`requireOpen === true && !state.shops.includes(shop.id)` → `shop-locked`；然后 `!runtime.conditionsMet(shop.conditions)` → `shop-locked`。hint = `shop.disabledHint ?? '商店暂未开放'`。
3. **offer 门**：`!runtime.conditionsMet(offer.conditions)` → `offer-locked`。hint = `offer.disabledHint ?? '此商品暂不可交易'`。
4. **方向可用性**：`buyPrice` / `sellPrice` 缺省或 null → `not-for-sale` / `not-buying`。
5. **数量合法性**：必须是 safe integer >= 1 且 `unitPrice * qty` 为 safe integer → 否则 `bad-quantity`。
6. **buy**：`qty > perTrade` → `per-trade-limit` → `stock === 0` → `sold-out`；`qty > stock` → `insufficient-stock`；`qty > buyLimit 剩余` → `buy-limit`；`total > balance` → `insufficient-funds`。
   **sell**：`qty > perTrade` → `per-trade-limit`；`qty > owned` → `insufficient-items`。
7. 全过 → `ok: true`。

- 优先级按上表：例如售罄且限购也已到顶时返回 `sold-out`；单次超限优先于库存 / 余额。`unknown-*` / 条件门优先于数量错误，UI 可先显示“未开放”。
- **`maxQty`**：与传入 qty 无关的「当前最多可成交件数」。门未过 / 无价 = 0；否则取各上限最小值（perTrade、stock 剩余、buyLimit 剩余、`floor(balance / unitPrice)`；sell 是 owned）；全部无上限时为 `null`（无实际上限）。`shopView()` 用 `check(...,1)` 得到 `canBuy` / `maxBuy` 等。
- **纯读**：`check` / `shopView(s)` 只调用 `conditionsMet` 与读 state，不改任何字段（有快照相等断言）。
- `runtime.setTime()` / `setWeather()` / `applyEffects()` 之后立即生效（无缓存；有测试）。

### 6.2 `ShopReason` 与默认 hint

| reason | 触发 | 默认 `hint`（无内容覆盖时） |
|---|---|---|
| `unknown-shop` | shopId 不存在 | 未知商店 |
| `unknown-offer` | offerId 不存在 | 未知商品 |
| `bad-quantity` | qty 非正整数 / 溢出 | 数量必须是正整数 |
| `shop-locked` | `requireOpen` 未解锁 或 `shop.conditions` 未过 | `shop.disabledHint ?? '商店暂未开放'` |
| `offer-locked` | `offer.conditions` 未过 | `offer.disabledHint ?? '此商品暂不可交易'` |
| `not-for-sale` | buy 方向无 `buyPrice` | 此商品暂不出售 |
| `not-buying` | sell 方向无 `sellPrice` | 此处不收此物 |
| `per-trade-limit` | qty > perTrade | 单次最多 N 件 |
| `sold-out` | 有限库存剩余 0 | 已售罄 |
| `insufficient-stock` | 0 < 剩余 < qty | 库存不足，仅剩 N 件 |
| `buy-limit` | 超过累计限购 | 限购 N 件，已购 M 件 |
| `insufficient-funds` | total > 余额 | 余额不足，还差 N <币种单位> |
| `insufficient-items` | 卖出数量 > 持有 | 持有不足（需要 N，只有 M） |
| `effect-failed` | 交易 effects 被 runtime 回滚 | `report.error ?? '交易未能完成'` |

`disabledHint` 只用于条件门（shop-locked / offer-locked）；其余动态类 hint 由核心生成（例：`余额不足，还差 5 文`，币种单位 = symbol → name → id）。`TradeResult.error` 仅在 `effect-failed` 时带 runtime 错误文本；`report` 也只在真正提交过 effects 时出现。

### 6.3 与现有 Condition DSL 的接法

`ShopService` 不重新实现条件，仅把 `shop.conditions` / `offer.conditions` 原样交给 `runtime.conditionsMet(conditions)`（→ `evaluateConditions`，`ConditionContext` 里带 state + time + weather）。单测覆盖：

| 条件 | 例子 | 改变方式 |
|---|---|---|
| `flag` | `{ type: 'flag', id: 'market.member' }` | `runtime.applyEffects([{ type: 'setFlag', ... }])` |
| `time` | `{ type: 'time', from: '05:00', to: '07:00' }`（[from,to)） | `runtime.setTime({ minuteOfDay: 360 })` |
| `weather` | `{ type: 'weather', anyOf: ['rain'] }` | `runtime.setWeather('rain')` / `undefined` |
| `quest` | `{ type: 'quest', questId: 'quest.market', status: 'active' }` | `runtime.startQuest(...)` / 任务完成后自动锁回 |
| `item` | `{ type: 'item', id: 'item.postcard', min: 1 }` | `applyEffects([{ type: 'giveItem', ... }])` |
| `counter` | `{ type: 'counter', id: 'market.visits', min: 3 }` | `applyEffects([{ type: 'addCounter', ... }])` |

其余条件类型（stamp / codex / talked / objective / all / any / not）由 `evaluateConditions` 统一支持，shop 只是转交——没有重复实现，也就不会漂移。

## 7. 交易语义：一次交易 = 一次 GameplayRuntime 事务

### 7.1 `buy(shopId, offerId, qty = 1)`

通过 `evaluate` 预检后构造 effects（顺序固定）：

```ts
const effects: Effect[] = []
if (total > 0) effects.push(walletEffect(-total, currency))            // addCounter wallet.<currency>
effects.push({ type: 'giveItem', id: offer.itemId, count: qty })      // 触发 quest collect 目标
effects.push({ type: 'addCounter', id: 'shop.bought.<shop>.<offer>', count: qty })
if (offer.onBuy?.length) effects.push(...offer.onBuy)                  // 现有 Effect[]
const report = runtime.applyEffects(effects, 'shop:buy:<shopId>:<offerId>:<qty>')
```

### 7.2 `sell(shopId, offerId, qty = 1)`

```ts
const effects: Effect[] = [{ type: 'takeItem', id: offer.itemId, count: qty }]
if (total > 0) effects.push(walletEffect(total, currency))            // addCounter wallet.<currency>
if (offer.onSell?.length) effects.push(...offer.onSell)
const report = runtime.applyEffects(effects, 'shop:sell:<shopId>:<offerId>:<qty>')
```

- 价格 0 时**不**生成钱包 `addCounter`（`total === 0` 省略）；`giveItem` / `takeItem` 与 `shop.bought` 计数仍执行。
- `onBuy` / `onSell` 在**同一事务**内、内置 effects 之后执行；`onBuy` 里的 `startQuest` / `unlockCodex` / `addStamp` / `setFlag` / `giveItem` / `addCounter` 等全走 runtime；**每笔交易执行一次**（不乘 qty）。若要“买 N 件送 N 份”，用条件 / 多次交易表达（或后续加 perUnit 效果）。
- **失败回滚**：`runtime.applyEffects` 任一 effect 抛错 → 整个 state 原地回滚、缓冲事件全丢、`report.ok === false`。例：`onBuy: takeItem(item.tea, 99)` 失败 → 钱包扣款、`giveItem`、`shop.bought` 计数全撤销，`shop.denied { reason: 'effect-failed' }`，无任何 runtime 事件（测试用整份 `snapshotState()` JSON 相等断言）。
- `takeItem` 的持有检查在 `evaluate` 已经先做（`insufficient-items`），只有 `onSell` / 其他 side effect 的失败才会走到 `effect-failed`；但即使预检漏掉，runtime 回滚仍是最后防线。

### 7.3 `TradeResult`

```ts
{
  ok: boolean, action: 'buy' | 'sell', shopId, offerId, qty,
  itemId?, unitPrice?, total?, currency, balance,
  owned?, stock?: number | null,      // null = 无限；undefined = 未知 offer
  reason?: ShopReason, hint?: string, error?: string,
  report?: EffectReport,               // 真正提交过 effects 时（成功 / effect-failed）
}
```

- `balance` 始终有：失败时是未变的当前余额（或未知 shop 的默认币种余额）。成功后 `balance/owned/stock` 是**提交后**的值。
- `stock`：成功或已知 offer 失败时给出剩余库存（null = 无限）；未知 offer 时省略。
- `qty` 保留调用方传入值（含非法值），便于 UI 对照；`bad-quantity` 时 `unitPrice/total` 可以为 null。

### 7.4 事件

**runtime 事件照旧**（通过 `runtime.events`，`GameplayEvents` 未改）：`counter.changed`（钱包 + `shop.bought` 计数）、`item.changed`、`flag.changed`、`codex.unlocked`、`stamp.collected`、`quest.started` / `quest.objective` / `quest.stage` / `quest.completed`、`shop.opened`（`openShop` effect）……

**shop 局部事件**（`ShopService.events: EventBus<ShopEvents>`，可注入共享 bus；默认私有）：

```ts
interface ShopEvents {
  'shop.buy': ShopTradeEvent
  'shop.sell': ShopTradeEvent
  'shop.denied': ShopDeniedEvent
}
interface ShopTradeEvent {
  shopId, offerId, itemId, qty, unitPrice, total, currency,
  balance, owned, stock: number | null
}
interface ShopDeniedEvent { action: 'buy' | 'sell', shopId, offerId, qty, reason: ShopReason }
```

- 成功事件在 `applyEffects` **提交并发布完 runtime 事件之后**同步发出；payload 是提交后的值。
- `shop.denied` 对**所有**失败都发（含 unknown id / bad-quantity / 条件门 / 余额 / effect-failed）；`effect-failed` 在 runtime 回滚后发。
- 未扩展 `GameplayEvents`（`events.ts` 既有文件未动）；因此 `shop.buy` 等在独立 `ShopService.events` 上，`shop.opened` 仍是 runtime 的现有事件，语义不混。

### 7.5 任务联动（已有能力，直接得到）

- `giveItem` 的 qty 会作为一条 collect 通知（`enqueueObjective({ kind: 'collect', target: itemId, count: qty })`）→ 买 2 件可一次推进 collect 目标 2；买够即触发 `onComplete` / `onComplete` effects。测试：`starter_pack.onBuy: startQuest(quest.market)` → `quest_tea` 条件解锁 → 一次买 2 件 → 任务推进 2 → `quest.completed` → 再锁回（status 不再 active）。
- `onBuy` 可以 `unlockCodex` / `addStamp` / `setFlag` / `giveItem` / `startQuest` / `advanceStage` / `setObjective` / `completeQuest` / `addCounter` 等任意现有 Effect；`onSell` 同理（测试有 `addCounter` 与失败回滚）。
- 交互侧：`{ kind: 'shop' }` interaction 的 `effects: [{ type: 'openShop', id: 'shop.tea' }]` → `runtime.useInteraction()` 成功后 `state.shops` 含 id 并发出 `shop.opened` → `requireOpen: true` 的店即可交易（测试 `shop gates: ...`）。

## 8. 视图模型（UI 只读）

```ts
shopView(shopId): ShopView | null
shopViews(): ShopView[]           // 声明顺序
checkBuy(shopId, offerId, qty=1): TradeCheck
checkSell(shopId, offerId, qty=1): TradeCheck
check(action, shopId, offerId, qty=1): TradeCheck
```

`ShopView`: `{ id, name, description?, currency, open, reason?, hint?, offers: ShopOfferView[] }`。`open=false` 时 offers 仍全部列出，逐项 `canBuy=false, buyReason='shop-locked'`、`maxBuy=0`，方便 UI 置灰 + 统一提示。

`ShopOfferView`:

| 字段 | 说明 |
|---|---|
| `id` / `shopId` / `itemId` / `name` / `description?` | 显示身份；name/description 回退 order: offer 覆盖 → item 目录 → itemId |
| `buyPrice` / `sellPrice` | `number \| null`（方向是否可交易） |
| `stock` / `initialStock` | 剩余（null=无限）/ 作者声明库存（null=无限） |
| `purchased` / `buyLimit` | 已购计数 / 限购（null=不限） |
| `owned` | 当前持有 item 数 |
| `maxPerTrade` | 生效的单次上限（offer → shop → null） |
| `canBuy` / `buyReason?` / `buyHint?` | 以 qty=1 预检的结果 |
| `canSell` / `sellReason?` / `sellHint?` | 同上 |
| `maxBuy` / `maxSell` | 当前最大可成交件数（0=不可；null=无实际上限） |

`TradeCheck`: `{ ok, action, shopId, offerId, itemId?, qty, unitPrice: number|null, total: number|null, currency, balance, maxQty: number|null, reason?, hint? }`。

## 9. 静态校验：`validateShopContent(content, context?)`

```ts
validateShopContent(content: unknown, context: ShopValidationContext = {}): string[]
```

- **永不抛**（不可信 JSON 直接进）；返回人类可读错误数组，空 = 合法。`new ShopService(rt, content)` 会调用它并在有错时抛 `ShopContentError`（`.errors` 数组 + 标准 message），与 `GameplayContentError` 同模式。
- `ShopService` 的校验 context = `options.context ?? runtime.content ?? {}`；用真 `GameplayRuntime` 时自动带上 items/quests/stamps/codex 目录 → 启用悬空引用检查 + item 名称/描述回退。没有目录（fake host / 单测）时结构检查仍全量执行，引用检查跳过。

检查项：

| 类别 | 检查 |
|---|---|
| 顶层 | 必须是 object；未知顶层字段报错；只允许 `shops` / `currencies` / `$comment` / `$schema` |
| shop | id 必填且全局唯一；name 必填；description / disabledHint string；currency 非空且（有币种表时）必须声明；`requireOpen` bool；`maxPerTrade` >= 1；`conditions` 走 `validateConditions`；`offers` 非空数组 |
| offer | id 店内唯一；itemId 必填（有目录时须存在）；价格 integer >= 0 / null；两个价格不能同时缺省；stock integer >= 0 / null；maxPerTrade / buyLimit 范围；conditions 走 `validateConditions`；onBuy / onSell 走 `validateEffects`；未知字段报错 |
| currencies | `validateCurrencies`：数组、唯一 id、未知字段、string 字段类型 |
| 引用（有 context） | `itemId`；条件里的 item / stamp / codex / quest / objective；quest 的 stage / minStage / maxStage 越界；效果里的 giveItem/takeItem / unlockCodex / addStamp / startQuest/advanceStage/setObjective/completeQuest（含 objective 与 quest） |

样例错误（测试断言的原文）：`shops[0].offers[0].itemId: unknown item "item.nope"`、`shops[0].offers[0]: offer must define buyPrice and/or sellPrice`、`shops[0].offers[0].onBuy[0]: unknown effect type "nope"`、`shops[0].conditions[0]: unknown condition type "nope"`、`duplicate offer id "postcard" in shop`、`shops[0].offers[0].itemId: unknown item "item.cslice.nope"`（真 c-street-slice 目录）。

## 10. API 一览

### `src/gameplay/wallet.ts`

```ts
// constants
WALLET_COUNTER_PREFIX = 'wallet.' ; DEFAULT_CURRENCY = 'coin'
// types: CurrencyDef {id,name?,symbol?,description?}, WalletHost {state, applyEffects}, WalletOptions {currencies?, defaultCurrency?}
walletCounterId(currency = 'coin'): string         // → 'wallet.<currency>'；空串抛 RangeError
walletCurrencyOfCounter(counterId): string | null  // 'wallet.coin' → 'coin'
isWalletCounterId(counterId): boolean
walletBalance(state, currency = 'coin'): number     // 缺省/非法 → 0
walletBalances(state): Record<currency, number>
walletEffect(delta: number, currency = 'coin'): Effect   // { type:'addCounter', id:'wallet.<c>', count: delta }
validateCurrencies(currencies, path = 'currencies'): string[]

new WalletService(stateOrRuntime, { currencies?, defaultCurrency? })
  .state; .defaultCurrency; .currencies; .canMutate
  .balance(currency?)          .canAfford(amount, currency?)
  .snapshot()                  .currencyDef(id?)   .currencyLabel(id?)
  .creditEffects(amount, currency?)   // Effect[]（金额必须正整数）
  .debitEffects(amount, currency?)
  .credit(amount, currency?, source?)  // 需 host（GameplayRuntime）；走 applyEffects
  .debit(amount, currency?, source?)   // 需 host；余额不足 → ok:false report（不改状态）
```

`WalletService(runtime)` 同时得到 `ShopService` 里的 `shop.wallet`；`WalletService(state)` 是纯读 / effect builder，`credit()/debit()` 在无 host 时抛错（防止绕过事务直接改 state）。

### `src/gameplay/shop.ts`

```ts
// content types: ShopContent, ShopDef, ShopOfferDef, CurrencyDef(来自 wallet)
// view/result: ShopView, ShopOfferView, TradeCheck, TradeResult
// events: ShopEvents, ShopTradeEvent, ShopDeniedEvent
// host options: ShopHost, ShopServiceOptions { events?, context?, defaultCurrency? }
ShopContentError { errors: string[] }
validateShopContent(content, context?): string[]

new ShopService(runtime, content, { events?, context?, defaultCurrency? })
  .runtime .wallet .events .content
  .listDefs() .getShop(id) .getOffer(shopId, offerId)
  .balance(currency?) .owned(itemId) .purchased(shopId, offerId) .stockLeft(shopId, offerId)
  .check(action, shopId, offerId, qty=1) .checkBuy(...) .checkSell(...)
  .buy(shopId, offerId, qty=1): TradeResult
  .sell(shopId, offerId, qty=1): TradeResult
  .shopView(shopId): ShopView | null   .shopViews(): ShopView[]
  static ShopService.purchaseCounterId(shopId, offerId)  // 'shop.bought.<shop>.<offer>'
```

## 11. 单测证据

```text
cd openworld
node --experimental-strip-types --test tests/unit/shop.test.mjs
#  ->  tests 44 / pass 44 / fail 0   (Node v24.15.0, Windows; ~0.17 s)

npx tsc --noEmit
#  ->  exit 0, 0 error

node --experimental-strip-types --test tests/unit/shop.test.mjs tests/unit/gameplayCore.test.mjs tests/unit/gameplaySlice.test.mjs tests/unit/core.test.mjs
#  ->  tests 123 / pass 123 / fail 0

npm run test:unit
#  ->  tests 315 / pass 315 / fail 0   (18 个既有测试文件；package.json 未改，未包含 shop.test.mjs)
```

| 组 | 数量 | 覆盖要点 |
|---|---:|---|
| wallet helpers + WalletService | 8 | 前缀/计数器 id、余额夹取、`walletEffect`、`validateCurrencies`、默认币种/快照/label、host `credit/debit` 原子性 + `counter.changed`、快照持久化、多币种独立 |
| `validateShopContent` | 6 | 合法 fixture、顶层 / shop / offer 结构、重复 id、数值范围、conditions/effects 校验、悬空引用（item/quest/objective/stamp/codex）、`ShopContentError` |
| 视图 + 条件门 | 5 | `ShopView` / `ShopOfferView` 全字段、未知 id 安全、check 纯读、requireOpen+openShop 交互路径、flag/time/weather/quest/item/counter 条件、`maxQty` |
| buy | 13 | 成功提交/事件序、余额不足、非法 qty / 未知 id、单次上限、有限库存→售罄、限购+读档、0 价、`onBuy` effects、**onBuy 失败整体回滚**、startQuest+collect 任务链、setTime/setWeather、多币种、EventBus 注入 / 默认 qty |
| sell | 7 | 成功提交/事件序、持有不足 / 非法 qty、not-buying / not-for-sale、单次上限、条件门、`onSell` effects + **失败回滚**、卖最后一件删 key / 0 价 |
| 持久化 + 集成 + 健壮性 | 5 | 快照 JSON 读档后继续交易、真 `c-street-slice.content.json` 接 shop 表、畸形 counter 夹取、数据驱动守卫（源码无 fixture id）、`runtime.replaceState` 后旧 ShopService 仍有效 |

几个关键断言（详见测试）：

- **事件序**（`buy: commits ...`）：`counter.changed(wallet)` → `item.changed` → `counter.changed(shop.bought)`，再 `shop.buy`；`onBuy` 的 `codex.unlocked` / `stamp.collected` / `flag.changed` 按 effects 顺序出现。
- **失败零副作用**（`buy: insufficient funds ...` / `buy: an onBuy failure ...` / `sell: onSell ... failure ...`）：整份 `JSON.stringify(runtime.snapshotState())` 前后相等；runtime 事件日志 `[]`；只发一条 `shop.denied`。
- **任务联动**（`integration: onBuy startQuest + collect ...`）：`starter_pack` 的 `onBuy.startQuest` → `quest_tea` 解锁 → 买 2 件 → `o.collect.tea` 从 0 到 2 → `quest.completed` → `market.tea.done` / `market.done` flag → `quest_tea` 重新锁回。
- **真内容兼容**（`integration: the real C street-slice content ...`）：用 `world-src/gameplay/c-street-slice.content.json` 的 `items` 作为目录，shop 表引用 `item.cslice.tea` / `item.cslice.postcard`；`validateShopContent(..., slice)` 通过；经 `runtime.applyEffects` 的 `openShop` + flag 解锁后买 2 / 卖 1，库存/余额/计数全部符合预期；改一个 `itemId` 会报 `unknown item "item.cslice.nope"`。
- **数据驱动守卫**（`data-driven: ...`）：`shop.ts` / `wallet.ts` 源码不含任何 fixture 内容 id（`item.tea`、`shop.tea`、`quest.market`、`market.open` … 全部为 0 命中）。

## 12. 接线指南（不要求改 app；以下是 lead 接 UI 时的最小路径）

```ts
import { GameplayRuntime, normalizeGameplayState } from './gameplay/index.ts'
import { ShopService } from './gameplay/shop.ts'

// 1) 现有 runtime 原样构造（不动）
const runtime = new GameplayRuntime({ content: gameplayContent, state, autoStart: true })
// 2) 商店表是独立 JSON 表（ShopContent）；构造时校验，坏内容抛 ShopContentError
const shopContent = await (await fetch('/data/gameplay/cslice.shops.json')).json()
const shops = new ShopService(runtime, shopContent)

// 3) 打开商店：内容里 kind:'shop' 的 interaction 带 openShop effect
//    { id:'int.cslice.tea.trade', kind:'shop', label:'茶肆', effects:[{ type:'openShop', id:'shop.cslice.tea' }] }
const used = runtime.useInteraction('int.cslice.tea.trade')
if (used.ok) {
  const view = shops.shopView('shop.cslice.tea') // open 取决于 requireOpen + conditions
  // 渲染 view.offers：offer.canBuy / buyPrice / maxBuy / buyHint ...
}

// 4) 交易（UI 按钮直接调命令；失败拿 reason/hint）
const result = shops.buy('shop.cslice.tea', 'tea', 1)
if (!result.ok) toast(result.hint ?? result.reason)
const sold = shops.sell('shop.cslice.tea', 'tea', 1)

// 5) 初始钱 / 奖励：用现有 addCounter effect（或 wallet.creditEffects 生成）
runtime.applyEffects(shops.wallet.creditEffects(20, 'coin'), 'new-game')
//   也可写在内容里：{ type: 'addCounter', id: 'wallet.coin', count: 20 }
//   ShopService 不会自动发开局钱（纯核心，初始值由内容 / 调用方决定）

// 6) 存档 / 读档：C 切片已有 SaveStateV1.gameplay = runtime.snapshotState()
const saved = runtime.snapshotState() // 已含 wallet.* / shop.bought.* / shops
// 读档后：
runtime.replaceState(normalizeGameplayState(save.state.gameplay)) // 原地恢复；shops 实例继续有效
// 或 new GameplayRuntime({ content, state }) + new ShopService(runtime, shopContent)

// 7) 监听
runtime.events.on('counter.changed', (e) => { if (e.id.startsWith('wallet.')) hud.setBalance(e.id, e.value) })
shops.events.on('shop.buy', (e) => toast(`-${e.total} ${e.currency}`))
shops.events.on('shop.denied', (e) => console.log('blocked:', e.reason))
runtime.events.on('shop.opened', (e) => console.log('unlocked', e.id)) // 现有 openShop 事件
```

- **`shops` 表放哪**：作为新的数据文件（例如 `world-src/gameplay/cslice.shops.json`）由内容管线加载；不要把它塞进 `GameplayContent`（`validateGameplayContent` 会报 unknown top-level field）。
- **UI 只读**：`shopView()` / `checkBuy()` / `checkSell()` 是只读；不要直接改 `state.inventory` / `counters`，买卖一律走 `buy` / `sell`（或 `wallet.credit/debit`）。
- **同 `GameplayRuntime` 的 `time/weather`**：`runtime.setTime(...)` / `setWeather(...)` 后 `time` / `weather` 条件自动生效（c-time-weather 接入后无需额外接线）。
- **`shop.opened`**：仍由现有 `openShop` effect 在 `runtime.events` 发出；`shop.denied` / `shop.buy` / `shop.sell` 在 `shops.events` 上。
- **导出**：没有改 `src/gameplay/index.ts`，所以要写 `import { ShopService } from './gameplay/shop.ts'`（或由 lead 在 index.ts 追加两行 `export * from './wallet.ts'` / `export * from './shop.ts'`，非本任务改动）。

## 13. 设计决定、与计划的偏差、已知边界

| # | 决定 | 理由 / 影响 |
|---|---|---|
| D1 | 钱包 = `counters["wallet.<currency>"]`；购买 = `counters["shop.bought.<shop>.<offer>"]` | 不改 `GameplayState` / save；自动随 `snapshotState()`。与 `counters` 同边界：只走 `toSaveFields()` 会丢（C-gameplay-core D7 已有说明）。 |
| D2 | 商店表 `ShopContent` 独立，`validateShopContent` 自带校验 | `validateGameplayContent` 拒未知顶层字段且「只新文件」不能改；引用检查复用 runtime.content 目录。 |
| D3 | `requireOpen` 为 opt-in（默认 false） | 有的店常开（`shop.stall` / `shop.curio`），有的靠 `openShop` 解锁（`shop.tea`）；不强制所有店都要先 unlock。 |
| D4 | 币种是字符串 id；`currencies` 可选；默认币种 = 首个声明币种，否则 `coin` | 多币种 / 单币种都能用；未声明的币种也能按 id 工作（label 回退 id）。shop 级 `currency`，不做 offer 级。 |
| D5 | 有限 `stock` 与 `buyLimit` 共用已购计数 | 语义均为「本存档累计购买」：剩余 = 原始 − 已购。**不自动补货**；卖东西不补库存；无 sellLimit / 每日重置。要做日切补货需另增 restock 计数 / API（未做）。 |
| D6 | `onBuy` / `onSell` 每笔**交易**一次（不乘 qty），排在内置 effects 之后 | 现有 Effect 无单件语义；一次交易是原子单元。要按件送礼可改内容或用多次交易；文档已明示。 |
| D7 | `disabledHint` 只覆盖条件门（shop-locked / offer-locked） | 其它动态原因（余额/库存/限购/数量）由核心生成 zh hint；UI 也可以只看 `reason` 自己写文案。 |
| D8 | 所有失败都发 `shop.denied`（包括 unknown id / bad-qty） | 可观测性；状态绝不改。成功不发 denied。 |
| D9 | `check` / `shopView` 无缓存 | `setTime` / `setWeather` / effects 后立刻反映；纯读成本很低。 |
| D10 | 构造即校验（非法直接 `ShopContentError`，不产生半残 service） | 与 GameplayRuntime 构造 validate 一致；单测覆盖错误列表。 |
| D11 | 不读 `ItemDef.price`；价格只来自 shop 表 | 显式、可多店不同价；`item.price` 只是内容层元数据（C-gameplay-core 未强制）。 |
| D12 | 0 价合法；0 价交易不生成钱包 addCounter | 免费试饮 / 回收；仍走 `giveItem` / `takeItem` 与计数，事件只发实际变化（`addCounter 0` 会无事件，故直接省略）。 |
| D13 | 不支持：折扣/动态定价、多物品 bundle、多币种 offer、每 offer 货币、买/卖分开条件、一次性抽奖/随机、`stackLimit` 强制 | C 阶段核心范围；都能在不改变本契约前提下后续扩展（新增可选字段）。 |
| D14 | 不认识的 `Condition` / `Effect` 由现有 validator 拒绝；shop 不新增标签 | 保持封闭 DSL、无 eval / Function；避免和 C-gameplay-core 分叉。 |

**未做 / 边界**：app 接线（`GameplayController` / HUD / 商店 UI / 对话里「打开商店」的按钮）未做（任务约束只新文件）；正式商店内容表 / 文案 / 数值未写（fixture 标为设计级）；`package.json` 的 `test:unit` 未加本测试；`src/gameplay/index.ts` 未导出；`validateGameplayContent` 不识别 `shops`；日切补货 / 折扣 / bundle 未做；没有动 `app.ts` / `saveService.ts`。

## 14. 复现 / 待办

```text
# 1) 单测（44 pass）
cd D:\project\opensource\shuyou-taishan\openworld
node --experimental-strip-types --test tests/unit/shop.test.mjs

# 2) 类型检查（0 error）
npx tsc --noEmit

# 3) 回归：新 + 既有 gameplay 核心（123 pass）
node --experimental-strip-types --test tests/unit/shop.test.mjs tests/unit/gameplayCore.test.mjs tests/unit/gameplaySlice.test.mjs tests/unit/core.test.mjs

# 4) 全套既有单测（315 pass；package.json 未含 shop 测试）
npm run test:unit
```

**Lead 待办（本任务未做，因为「只新文件」）**：
1. 把 `tests/unit/shop.test.mjs` 加进 `package.json` 的 `test:unit`（该脚本目前是写死的文件清单）。
2. 若要桶导出：在 `src/gameplay/index.ts` 追加 `export * from './wallet.ts'`、`export * from './shop.ts'`。
3. 若接 UI：按 §12 建 `ShopService`；加 `kind:'shop'` 的 interaction + `openShop` effect；加载一个 `ShopContent` JSON；从 `shopViews()` 渲染、从 `buy/sell` 的命令结果取 `reason/hint`。
4. 若做 C 阶段内容：给商店表补正式价格 / `disabledHint` / 初始钱包（`addCounter wallet.coin`）；当前只有设计级 fixture。
5. 日切补货 / 折扣 / bundle 需要新语义，另行开任务；`C-shop` 未做。

## 15. 新增文件清单

| 文件 | 行数 | SHA-256 | 说明 |
|---|---:|---|---|
| `src/gameplay/wallet.ts` | 276 | `35ff513c422c4878dfd6d20d4e2c4bcbbb09ce3acba67bc19319ae1b2b39d36b` | 钱包 / 币种 / effect builder / `WalletService` / `validateCurrencies` |
| `src/gameplay/shop.ts` | 936 | `3f69981b40f3d553634c35050a92eab09f1d0efe9d371b6659796145d35d26e7` | 商店数据契约 / 校验 / `ShopService` / 视图 / 事件 |
| `tests/unit/shop.test.mjs` | 1667 | `0e6f81e6e924773f293d5355c755f86da152258d6cfa05c0f84fe167ec6cc69d` | 44 个 node:test 用例（内嵌设计级 fixture，无额外 fixture 文件） |
| `docs/plans/C-shop.md` | 本文件 | — | 设计 / 契约 / 证据 / 接线 |

未编辑任何既有文件（`src/gameplay/index.ts`、`package.json`、`app.ts`、`saveService.ts`、`validate.ts` 等全部保持原样）；未执行 `git` 任何命令。

---
_状态：已实现并自测（44/44）；待 lead 接入 app / UI / 内容表与 `package.json` test:unit。2026-12-20。_

