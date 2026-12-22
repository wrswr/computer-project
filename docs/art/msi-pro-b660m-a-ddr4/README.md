# MSI PRO B660M-A DDR4 独立观察候选

参考非 Wi-Fi 版，采用公开尺寸与布局制作原创教学模型。未接入默认 ATX 场景，未修改硬件规则。

## 文件

- `pro-b660m-a-ddr4.blend` 为可编辑分件工程，`build.py` 为建模、导出和渲染脚本。
- `pro-b660m-a-ddr4.glb` 为高精分件导出。
- `angle.png`、`front.png`、`back.png`、`back-angle.png`、`io.png` 为 Blender 实渲。
- `export_lod.py` 从源工程生成 `public/models/msi-pro-b660m-a-ddr4-preview/motherboard.glb`，按材质合批。

## 规格与差异

官方标注 micro-ATX 244 × 244 mm、LGA1700、四条 DDR4、两条 M.2、四个 SATA。PCI_E1 为 PCIe 4.0 x16，PCI_E3 为物理 x16、工作于 PCIe 3.0 x4。M2_2 使用 SATA SSD 时 SATA8 不可用。

相较 B650M-A WIFI，本模型采用长方形 LGA1700 压框、DDR4 防呆位置、不同的扩展区和较小的芯片组散热块。后置接口按非 Wi-Fi 版处理，无无线天线座。模型使用米制，glTF Y 向上，-X 为后置接口。

## 来源

- [MSI 官方规格](https://www.msi.com/Motherboard/PRO-B660M-A-DDR4/Specification)
- [MSI 官方手册](https://download-2.msi.com/archive/mnu_exe/mb/PROB660M-AWIFIDDR4_PROB660M-ADDR4.pdf) 第 11 页组件布局
- [MSI 官方规格单页](https://storage-asset.msi.com/datasheet/mb/us/PRO-B660M-A-DDR4.pdf) 产品外观
- [Tom's Hardware 实物评测](https://www.tomshardware.com/reviews/msi-pro-b660ma-review) 外观参考

## 预算

高精 GLB 为 118,226 三角面、192 网格、5,522,604 字节，SHA-256 为 `bf6c1255f90ae15e5ef4ff35691b57730d10f6646de25b65165f881b5df25c81`。

整体观察 LOD 为 93,195 三角面、16 网格、16 材质、16 primitive、4,323,416 字节，SHA-256 为 `dbc0717257bfb7f9dd6f4179c0ed56a1d87b1092034099ba56b38a8387585588`。

## 限制

布局、散热块、触点场与接口形状依据公开资料近似。未获得机械 CAD、完整布线和针序，背面焊盘与小元件是教学示意。高精工程保留分件；整体 LOD 合批后不能直接逐件拆装。未测游戏内性能、拾取与装配。Blender 5.2.6 后台两线程生成。
