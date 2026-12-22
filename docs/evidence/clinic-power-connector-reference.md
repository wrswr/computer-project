# 门诊供电接口结构参照接入记录

## 切片范围

在 `ClinicScanCloseup` 和 `ClinicRepairCloseup` 中，ATX 24-pin、CPU/EPS 4+4 与 GPU PCIe 6+2 近景新增折叠的「可选：查看通用供电接口 3D 对照」入口。范围随既有接口近景显示，不依赖病例 ID 或根因；12V-2×6 作为第四类对照接口显示在同一通用样件中。

用户需主动展开该区，再按既有 3D 近看入口打开模型。四类接口样件在模型菜单中预选，不自动播放动画或突出任何病例部件。可拖动旋转、滚轮缩放；接口按钮、清除按钮与详情折叠条支持键盘操作。Atlas 模型资源只在外层折叠打开且玩家打开 3D 近看后加载，避免未使用时额外请求或创建 Canvas。维修近景切换到通用对照时，原先单接口的锁止/分离 Canvas 收起，避免两组 3D 场景同时渲染。

## 状态隔离

`ClinicPowerConnectorReference` 不接收病例 ID、根因、诊断选择、维修动作或扫描结果，也不写入门诊状态。父级现有近景说明、`ClinicPowerConnectorLabels`、锁止/分离视图及维修流程保持原样。新交互仅更新 `AtlasModelViewer` 的本地观察选择。诊断结果仍只能由原病例流程决定。

模型加载失败时沿用 Atlas 通用结构回退与重试信息。外层关闭会卸载近看组件，复用现有模型加载器清理逻辑。模型是通用教学样件，不是病例设备实物，也不判断插头接触、导通、电压或模组线匹配。

## 依据与限制

- [Intel ATX12VO Desktop Power Supply Design Guide](https://cdrdv2-public.intel.com/613768/613768_2.11.pdf#page=17) 对 CPU 与 PCIe 供电接口的用途与不同键位作说明。
- [Intel 主板 ATX 主供电布局说明](https://www.intel.com/content/dam/www/public/us/en/documents/design-guides/resellers-power-supply-design-guide-changes.pdf#page=33) 用于 24-pin 主供电用途。
- [Molex 5557 系列资料](https://www.molex.com/en-us/products/series-chart/5557) 用于通用双排壳体形态参考。
- 模组 PSU 的线缆不能只凭插头外形互换。模型不含针序和电源端线序，也不代表所有 PSU/线缆兼容组合。

## 静态核对边界

本轮只做源码静态核对。未运行游戏测试、项目构建、浏览器、Docker 或性能验收；实际 3D 命中体验与加载失败现场仍待恢复 QA 后确认。
