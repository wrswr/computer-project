# WD Blue SN580 1TB 装配预览候选

## 依据

- [WD 产品规格表](https://documents.sandisk.com/content/dam/asset-library/en_us/assets/public/western-digital/product/internal-drives/wd-blue-ssd/product-brief-wd-blue-sn580-nvme-ssd.pdf)列出 WDS100T3B0E、长度 80 ± 0.15 mm、高度 2.38 mm。
- [ServeTheHome 实物拆解及正反面照片](https://www.servethehome.com/wd-blue-sn580-1tb-pcie-gen4-nvme-ssd-review/)用于核对单面芯片、标签与背面布局。
- [M.2 2280 规格说明](https://www.shi.com/product/46736071/WD-Blue-SN580-WDS100T3B0E)确认 2280 规格。建模名义板宽 22 mm。

照片仅用于观察，没有作为贴图或随游戏资源发布。模型为原创近似，标签使用简化文字，没有复刻序列号、认证图标或厂商图形。不同批次的封装与标签可能变化，芯片尺寸、走线、焊点和触点排列为教学示意，未获厂家机械图逐项确认。无独立散热片。

## 文件与预算

- `sn580.blend` 可编辑源，`build.py` 生成、导出与渲染脚本。Blender 5.2.6，CPU 两线程。
- `front.png`、`angle.png`、`back.png` 为离线渲染。
- 游戏资源 `public/models/wd-sn580-preview/storage.glb`，977,188 字节，11 个合并材质网格，约 20,104 个三角面。
- SHA-256 `2149A46A352CDDDE1CAB0C77283A4102F2F791E8CAF7DD36969098E5E3943A43`。

## 接入与限制

仅 `storage-wd-sn580-1tb` 在 V4.2 标准资源集下自动选择此模型。源工程以米建模，长轴为 X，接触端在 -X，固定端在 +X，器件面朝 +Z。导出沿用现有 M.2 资源的轴变换和 6.35 场景比例。装配位置、storage 拾取、装拆动画与标准 M.2 共用；不会采用 870 EVO 的机箱盘位和专用路径。候选失败时由现有资源边界回退标准 M.2，显示恢复提示。其他型号和标准资源保持原路径。

本轮仅离线建模渲染和静态接线。实际游戏中的插槽对齐、遮挡、拾取、动作避障与性能仍需授权后实机确认。
