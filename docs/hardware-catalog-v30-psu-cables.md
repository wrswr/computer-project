# V30 Seasonic 电源与线束规格边界

核对日期：2026-12-22。V30 仅扩充真实硬件目录，不改变装机规则、评分公式、验分或默认配置。

## 新增目录项

| 目录 ID | 厂商型号 | 已核实信息 | 本游戏中的表示 |
| --- | --- | --- | --- |
| `psu-seasonic-focus-plus-gold-750-ssr750fx` | FOCUS Plus Gold 750 / SSR-750FX（旧版；后续部分渠道写作 FOCUS GX-750） | 750 W、ATX、全模组；规格列出 4 个 6+2-pin 端头、2 根 PCIe 线缆 | 不得与当前 FOCUS GX ATX 3.1 混同；专属线束 ID `power-cables-seasonic-focus-plus-gold-750-ssr750fx`，模组家族唯一匹配 |

Seasonic 当前 FOCUS GX ATX 3.1 页面描述的是带 12V-2×6 的新系列，和本目录的旧版 `SSR-750FX` 不同代。V30 不将 12V-2×6 映射为 `12VHPWR`，也不为该 SKU 添加这两种接口。

## 来源

- Seasonic [FOCUS GX / FX 官方规格 PDF](https://seasonic.com/wp-content/uploads/2024/04/FOCUS-GX-FX.pdf)：750 W FOCUS 系列表格列明 4 个 PCI-E 8/6-pin 端头、2 根线缆、全模组设计和尺寸；结合 [FOCUS Plus Gold 750 SSR-750FX 型号资料](https://www.bhphotovideo.com/c/product/1349722-REG/seasonic_electronics_ssr_750fx_focus_plus_750w_80.html)，限定到该旧版 SKU。
- Seasonic [官方模组线兼容矩阵 PDF](https://seasonic.com/wp-content/uploads/2024/09/Pinouts-V2.pdf)：将 `SSR-750FX` 列在旧 FOCUS Plus 系列，并区分较新的 FOCUS GX ATX 3.x 代际。
- Seasonic [模组线缆兼容指南](https://seasonic.com/cable-compatibility/)：模组线不能只凭插头外观判断兼容性；接口外观相同不保证 PSU 侧针脚相同。

未纳入项：S12III-650 SSR-650GB3 的 Seasonic 页面线缆图表与公开系列规格表对 PCIe 端头总数存在不一致；未找到足以消除歧义的稳定厂商版本说明，因此 V30 不发布该 PSU 或其线束条目。

两款产品的 80 PLUS Bronze / Gold 属于认证信息，不是游戏中的性能、稳定性或效率分数。目录不把认证等级代入任何确定性计算。

## 规则与验收边界

- `PsuPart.connectors` 只支持 `8-pin` 等类别，不承载每根线缆及端头数量；准确端头/线缆数保留在产品说明和本页。
- `PowerCablingPart.dedicatedGpuCables` 表示教学模型使用的 PCIe 线缆数，不是已连端头数。现有玩法校验接口类别、线束家族及线束选项，不检查某个 6+2-pin 端头是否确实插入显卡。
- 固定线材不得拆下移植；全模组线材须匹配指定线缆家族。不能仅凭插头形状跨型号复用。
- 新 PSU 与线束 ID 在 V30 前均由历史目录解析拒绝；`getBuildParts` 通过现有版本化解析筛除旧版本选项。
- 本次仅静态核对源码、来源与差异；目录选择、旧版本回放、兼容组合及实际端头操作仍未动态验收。
