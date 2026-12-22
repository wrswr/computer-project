# 显卡供电端头与独立线缆教学边界

更新日期：2026-12-22。此功能只在整机挑战选中显卡时显示目录资料，不改变兼容评分、模拟、存档、历史规则或默认配置。

## 玩家可见信息

- 对少数有精确厂商资料的显卡显示卡端插座形式与数量。RX 6800 XT、RX 7800 XT 为两个显卡端 8-pin 插座；Arc A380 Challenger ITX OC、Sapphire Pulse RX 6600、MSI RTX 4060 Ventus 2X Black OC 各为一个显卡端 8-pin 插座。
- RTX 4070 SUPER Founders Edition 显卡本体为 16-pin PCIe Gen 5。NVIDIA 指南对随卡双 8-pin 转接器要求至少两根独立 PCIe 线缆。界面将该数量描述为转接器的 PSU 侧输入，避免和显卡本体接口混淆。
- 精确线束资料区分独立 PCIe 线缆与 6+2-pin（8-pin）端头。Corsair CV650 CP-9020236 记录为 1 根线、2 个端头；Corsair RM750x 2021 CP-9020199 记录为 2 根线，当前引用资料未确认端头总数；Seasonic FOCUS Plus Gold 750 SSR-750FX 记录为 2 根线、4 个端头。
- RTX 4070 SUPER FE 与 CV650 线束组合会提示 NVIDIA 要求至少两根独立线缆。两个分支端头不会被当作两根线。其它显卡只有在已知端头数少于其资料中的插座数时提示端头不足。AMD 双 8-pin 项没有被概括成必须使用两根独立线缆。
- 未映射的教学线束或真实 SKU 仅显示当前目录字段，并提示实体端头数量未知。显示数量不表示逐头接线、供电负载、电源线兼容或安全检查已经通过。

## 规格来源

- AMD [Radeon RX 6800 XT](https://www.amd.com/en/products/graphics/desktops/radeon/6000-series/amd-radeon-rx-6800-xt.html) 与 [Radeon RX 7800 XT](https://www.amd.com/en/products/graphics/desktops/radeon/7000-series/amd-radeon-rx-7800-xt.html) 官方产品页。
- ASRock [Intel Arc A380 Challenger ITX 6GB OC](https://www.asrock.com/Graphics-Card/Intel/Intel%20Arc%20A380%20Challenger%20ITX%206GB%20OC/)；SAPPHIRE [PULSE Radeon RX 6600](https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-6600-8g-gddr6)；MSI [GeForce RTX 4060 VENTUS 2X BLACK 8G OC](https://www.msi.com/Graphics-Card/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC/Specification)。
- NVIDIA [GeForce RTX 4070 SUPER User Guide](https://www.nvidia.com/content/geforce-gtx/GEFORCE_RTX_4070_SUPER_User_Guide_Rev1.pdf)。该指南说明使用随附 16-pin 适配器时，至少连接两根独立 PCIe 8-pin 线缆。
- Corsair [CV650 CP-9020236](https://www.corsair.com/us/en/p/psu/cp-9020236-na/cv-series-cv650-650-watt-80-plus-bronze-certified-psu-cp-9020236-na) 产品资料列出一根 PCIe 6+2-pin 线缆并带两个连接器；[RMx 2021 快速指南](https://assets.corsair.com/image/upload/corsairmedia/sys_master/productcontent/WW_RMx_Series_2021_QSG_Web_AD.pdf)列出 RM750x 对应两根 PCIe 线缆，但本页不从该指南推断总端头数。
- Seasonic [FOCUS GX/FX 官方规格 PDF](https://seasonic.com/wp-content/uploads/2024/04/FOCUS-GX-FX.pdf)列出 SSR-750FX 旧版对应四个 PCIe 6+2-pin 端头、两根线缆。产品代际和线束家族限制见[V30 PSU 说明](hardware-catalog-v30-psu-cables.md)。

## 实现与验收边界

展示映射位于 `src/components/BuilderGpuPowerTopology.tsx`，由 `BuilderChallenge.tsx` 在显卡目录信息区接入，样式限于 `BuilderChallenge.css`。信息不用于兼容检查器或服务端验分。历史 V33 及以前规则与结果保持原样，不新增 V34 规则或目录版本。真实接线、卡端插座匹配、线束家族、电源功率及具体装配安全仍须按对应显卡和 PSU 手册核对。

本次项目测试暂停，仅作源码与文档静态核对。未运行构建、测试、浏览器、资产 QA 或 Docker；键盘/读屏可达性、实际布局及选择组合反馈待恢复测试后验证。
