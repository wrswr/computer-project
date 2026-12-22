# 硬件目录 V28 网络适配器补充

V28 新增 TP-Link TX201 有线 2.5GbE 网卡与 Archer TXE75E 三频 Wi-Fi 6E 网卡。

## TP-Link TX201

- 官方型号页列 2.5GBASE-T / 1000BASE-T / 100BASE-TX，支持自动协商，主机接口为 PCI Express 2.1 ×1，网络端口为 RJ45。2.5 Gbps 是物理链路速率上限，端到端协商还要求交换机/路由器、网线和对端支持相应速率。
- 目录 `nominalLinkMbps=2500` 记录链路标称值。`usableThroughputMbps=2200`、`baseLatencyMs=3` 是 PC WORLD 的确定性教学参数，不是厂商保证或实测结果。

来源为 TP-Link [TX201 官方产品页](https://www.tp-link.com/us/home-networking/pci-adapter/tx201/v1/)。

## TP-Link Archer TXE75E

- 官方产品页列 6 GHz 最高 2402 Mbps、5 GHz 最高 2402 Mbps、2.4 GHz 最高 574 Mbps，以及两根外置高增益三频天线和磁吸天线底座。三段 PHY 链路上限不能简单相加当成一个客户端的应用吞吐。
- 目录 `nominalLinkMbps=2402` 仅表示单个频段的最高标称速率。`usableThroughputMbps=1200`、`baseLatencyMs=12` 是 PC WORLD 的确定性教学参数，不是厂商承诺或实测值。6 GHz 还依赖兼容 AP/路由器及当地可用频段。

来源为 TP-Link [Archer TXE75E 官方产品页](https://www.tp-link.com/us/home-networking/pci-adapter/archer-txe75e/)。

## 字段与版本边界

- `NetworkAdapterPart` 没有频段明细、PHY 档位表、AP 要求、天线增益或协商状态字段。上述细节留在型号说明中，没有把多频速率加总，也没有将 PHY 速率写成应用吞吐。
- `usableThroughputMbps` 与 `baseLatencyMs` 会进入现有 deterministic 网络演练，是项目自行选择的教学参数，不能用于厂商性能声明。
- 两个新增 ID 在 `getBuildHardwarePart` 中对目录 V28 前隐藏，`getBuildParts('networkAdapter', ..., catalogVersion)` 同步过滤旧目录选项。
- 默认网络适配器、玩法规则、评分公式与 `pcw-build-v19` 不变。API 内置内容版本更新为 `builtin-build-v28`。

本次仅静态查看源码和规格来源，没有运行测试、构建、浏览器或 Docker。历史档、网卡列表及无线信号演练仍待动态验收。
