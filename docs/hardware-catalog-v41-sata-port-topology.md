# V41 双盘挑战 SATA 端口拓扑与回放边界

## 实物拓扑

ASUS ROG STRIX B550-F GAMING 官方规格说明，安装 M.2_2 Socket 3 设备后，SATA6G_5/6 端口会禁用。两者是物理端口标签，不等同于旧训练板中的抽象 SATA_2 端口。V41 目录将该板拓扑记为 `m2Slot2DisablesSataPorts: [5, 6]`。在双盘挑战当前模型中，扩展 M.2 NVMe 安装到 M.2_2，原 SATA 盘的实际连接端由玩家显式选择。

## 玩家操作与反馈

- V41 双盘挑战让玩家选择 SATA_1 至 SATA_6，且不预选任何端口。操作提示要求玩家按主板接口丝印或设备记录确认真实端口；未知时必须先检查，不能假设 SATA_2。
- 若系统盘接 SATA_5 或 SATA_6，且选择了装到 M.2_2 的 NVMe，模拟报告该 SATA 端口被禁用，并要求改接未禁用端口或调整存储布局。选 SATA_1 至 SATA_4 时不会触发 B550-F 的这项冲突。
- 现有虚构训练板的 `m2Slot2DisablesSataPorts: [2]` 仍按 SATA_2 冲突规则工作。选择端口的通用输入能在相同练习中对比已知主板拓扑。
- `primarySataPort` 随 BuildSelection 持久化并发送至服务端。V41 排位复算使用相同端口选择，缺少选择时产生未完成的要求。没有自动检测系统盘线缆接到了哪一个实体接口。
- UI 使用可点击的六端口教学示意代替下拉菜单；每个端口都是原生按钮，支持 Tab 与 Enter/空格，并通过 `aria-pressed` 和实时状态播报当前记录。示意图只表现端口编号和选择状态，不代表 B550-F 或其他主板的真实端口方位，也不检测线缆。所示“已记录”仅表示玩家确认了位置，不等于程序验证连接。

## 版本隔离

当前硬件目录、内置规则和内容版本为 V41 / `pcw-build-v41` / `builtin-build-v41`。V41 在 `getHardwarePart` 中加入 B550-F 的 `[5, 6]` 共享字段。读取 V40 及更早目录时会剥离此字段。只有 V41+ 且挑战显式带 `primarySataPortOptions` 时才从 BuildSelection 使用所选端口；旧挑战仍读取固定 `challenge.primarySataPort`。因此 V40 双盘训练挑战继续使用 SATA_2，原有训练板行为和历史规则数据不变。

## 当前抽象边界

- 主板当前字段仅表达 M.2_2 禁用哪些 SATA 端口，不能表示禁用是否受 M.2 设备协议模式影响。B550-F 说明按厂商 footnote 记录“槽位填入设备时禁用 SATA6G_5/6”，该双盘挑战只提供 NVMe 扩展盘，所以本路径准确覆盖本挑战使用的 NVMe 场景。
- `StoragePart` 不单独表示 M.2 SATA 设备；挑战不宣称覆盖此设备类型。
- 目录模型仍用一个 `m2PcieGeneration` 描述 M.2 教学链路，不区分 M.2_1 与 M.2_2 的独立协议和 CPU/芯片组协商速度。
- 玩家输入错误的真实端口仍会得到不可靠结论。题面要求按实体标记或记录确认，并明确未知时不能猜测。实物端口丝印、线缆插接与 BIOS 枚举需真实装机核验。

## 官方来源与验收状态

- [ASUS ROG STRIX B550-F GAMING 技术规格](https://rog.asus.com/motherboards/rog-strix/rog-strix-b550-f-gaming-model/spec/)
- [ASUS ROG STRIX B550-F GAMING 用户支持页](https://rog.asus.com/us/motherboards/rog-strix/rog-strix-b550-f-gaming-model/helpdesk_cpu/)

源码变更只扩大 V41 拓扑输入与挑战反馈，V40 及更早重放继续使用固定端口。该 V41 行为影响双盘挑战评分。未运行构建、游戏测试、浏览器或服务端验分。用户暂停的动态验收恢复后，需要验证 SATA_1–6 选择、B550-F SATA_5/6 冲突、训练板 SATA_2 冲突、提交结果持久化与 V40 历史重放。
