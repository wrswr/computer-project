# 显卡供电端头与独立线缆教学边界

更新日期：2026-12-22。V33 阶段先增加资料展示。V34 增加严格版本门控的 RTX 4070 SUPER Founders Edition 双 8-pin 转接器兼容路径。V34 只调整该路径，其它目录兼容、模拟和默认配置保持不变。

## 玩家可见信息

- 对少数有精确厂商资料的显卡显示卡端插座形式与数量。RX 6800 XT、RX 7800 XT 为两个显卡端 8-pin 插座；Arc A380 Challenger ITX OC、Sapphire Pulse RX 6600、MSI RTX 4060 Ventus 2X Black OC 各为一个显卡端 8-pin 插座。
- RTX 4070 SUPER Founders Edition 显卡本体为 16-pin PCIe Gen 5。NVIDIA 指南对随卡双 8-pin 转接器要求至少两根独立 PCIe 线缆。界面将该数量描述为转接器的 PSU 侧输入，避免和显卡本体接口混淆。
- 精确线束资料区分独立 PCIe 线缆与 6+2-pin（8-pin）端头。Corsair CV650 CP-9020236 记录为 1 根线、2 个端头；Corsair RM750x 2021 CP-9020199 记录为 2 根线，当前引用资料未确认端头总数；Seasonic FOCUS Plus Gold 750 SSR-750FX 记录为 2 根线、4 个端头。
- RTX 4070 SUPER FE 与 CV650 线束组合会提示 NVIDIA 要求至少两根独立线缆。两个分支端头不会被当作两根线。其它显卡只有在已知端头数少于其资料中的插座数时提示端头不足。AMD 双 8-pin 项没有被概括成必须使用两根独立线缆。
- 未映射的教学线束或真实 SKU 仅显示当前目录字段，并提示实体端头数量未知。显示数量不表示逐头接线、供电负载、电源线兼容或安全检查已经通过。

## V34 兼容路径

V34 仅在精确 GPU ID `gpu-rtx-4070-super-fe` 上评估双 8-pin 转接器。原生 12VHPWR 连接继续走 V33 已有检查。没有原生接口时，转接路径须证明 PSU 有 PCIe 8-pin 输出、至少 2 根独立线缆、至少 2 个 8-pin 端头，并匹配精确 PSU cable family。

- `BUILD-POWER-001` 等明确选择线束的挑战，依据所选精确线束 SKU 的已核实拓扑，并同时检查其 `compatiblePsuCableFamilies` 与 PSU 的 `cableFamily`。未列入来源白名单、字段与来源不一致或家族不匹配，一律不放行。
- 不单独选择线束的挑战，不读取休眠的默认线束字段，而从精确 PSU SKU 的厂商原配线材资料取证。已核实 Seasonic SSR-750FX 为 2 根线/4 个端头，可支持此拓扑；Corsair CV650 为 1 根线/2 个端头，不满足两根独立线；Corsair RM750x 2021 虽记录 2 根线，但端头数未知，不放行。其它 PSU SKU 没有原配线材白名单资料时不放行。
- 目录原有的虚构教学 PSU/线束不会因接口类别或 `dedicatedGpuCables` 数值而获得该真实 SKU 路径。对任何显卡都不把双端头等同双线。
- V34 及后续可使用此转接支持。`hardwareCatalogVersion` 为 33 或更早时，转接路径不可用，所有旧评价仍按原生接口旧规则重算。默认装机配置不变。

## 规格来源

- AMD [Radeon RX 6800 XT](https://www.amd.com/en/products/graphics/desktops/radeon/6000-series/amd-radeon-rx-6800-xt.html) 与 [Radeon RX 7800 XT](https://www.amd.com/en/products/graphics/desktops/radeon/7000-series/amd-radeon-rx-7800-xt.html) 官方产品页。
- ASRock [Intel Arc A380 Challenger ITX 6GB OC](https://www.asrock.com/Graphics-Card/Intel/Intel%20Arc%20A380%20Challenger%20ITX%206GB%20OC/)；SAPPHIRE [PULSE Radeon RX 6600](https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-6600-8g-gddr6)；MSI [GeForce RTX 4060 VENTUS 2X BLACK 8G OC](https://www.msi.com/Graphics-Card/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC/Specification)。
- NVIDIA [GeForce RTX 4070 SUPER User Guide](https://www.nvidia.com/content/geforce-gtx/GEFORCE_RTX_4070_SUPER_User_Guide_Rev1.pdf)。该指南说明使用随附 16-pin 适配器时，至少连接两根独立 PCIe 8-pin 线缆。
- Corsair [CV650 CP-9020236](https://www.corsair.com/us/en/p/psu/cp-9020236-na/cv-series-cv650-650-watt-80-plus-bronze-certified-psu-cp-9020236-na) 产品资料列出一根 PCIe 6+2-pin 线缆并带两个连接器；[RMx 2021 快速指南](https://assets.corsair.com/image/upload/corsairmedia/sys_master/productcontent/WW_RMx_Series_2021_QSG_Web_AD.pdf)列出 RM750x 对应两根 PCIe 线缆，但本页不从该指南推断总端头数。
- Seasonic [FOCUS GX/FX 官方规格 PDF](https://seasonic.com/wp-content/uploads/2024/04/FOCUS-GX-FX.pdf)列出 SSR-750FX 旧版对应四个 PCIe 6+2-pin 端头、两根线缆。产品代际和线束家族限制见[V30 PSU 说明](hardware-catalog-v30-psu-cables.md)。

## 实现与验收边界

展示组件位于 `src/components/BuilderGpuPowerTopology.tsx`，共享 V34 判定位于 `src/simulation/build-gpu-power.ts`，由 `src/simulation/build-compatibility.ts` 统一用于客户端预览与服务端提交/回放验分。V34 规则版本为 `pcw-build-v34`，API 内置构建内容版本为 `builtin-build-v34`。API 回放验证对 V19 规则标签保留显式 `hardwareCatalogVersion` 19–33，以让 V33 及此前存档使用各自的目录规则；新 V34 记录要求目录版本 34。真实接线、逐头连接、电源负载及装配安全仍须按显卡和 PSU 手册核对。

本次项目测试暂停，仅作源码与文档静态核对。未运行构建、测试、浏览器、资产 QA 或 Docker；键盘/读屏可达性、实际布局及选择组合反馈待恢复测试后验证。
