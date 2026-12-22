# MSI PRO B650M-A WIFI 结构观察候选

独立原创教学模型，参考该型号公开布局。未替换游戏资产，未接入场景或更改硬件规则。它不是 MSI 官方 CAD，也不适合制造或真实接线。

## 文件

- `pro-b650m-a-wifi.blend` 为可编辑工程，按 PCB、插座、VRM、DIMM、PCIe、M.2、后置接口、排针和板载元件分集合。
- `pro-b650m-a-wifi.glb` 为仅模型的 glTF 二进制导出，保留命名网格和材质，包含倒角等应用后的几何。
- `build.py` 为程序建模、导出和摄影棚渲染脚本。Blender 5.2.6 使用后台模式和两线程运行。
- `front.png`、`back.png` 为正反面，`angle.png`、`back-angle.png` 为斜视，`io.png` 为接口方向视图。图片为 Blender 实渲。

## 尺寸与方向

官方规格为 micro-ATX，243.84 × 243.84 mm。脚本以毫米编写，工程和 GLB 以米计。板中心为原点，Blender 的 +Z 为正面，+Y 为 CPU 供电所在上边，-X 为后置 I/O。glTF 导出为 Y 向上，模型正面为 +Y，后置 I/O 为 -X。安装点与连接器的位置依据手册示意与产品图近似定位，不能当作毫米级机械图。

## 来源

- [MSI 官方规格](https://www.msi.com/Motherboard/PRO-B650M-A-WIFI/Specification) 提供板型、插槽与接口配置。
- [MSI 官方用户手册](https://download.msi.com/archive/mnu_exe/mb/PROB650M-AWIFI.pdf) 的组件总览与后置接口图用于布局和命名。
- [MSI 产品规格单页](https://storage-asset.msi.com/specSheet/us/mb/PRO%20B650M-A%20WIFI.pdf) 用于外观和散热块形态参考。

没有将厂商照片作为模型贴图。文字标记与几何由脚本生成，不使用真实品牌商标。

## 近似与限制

AM5 接触场、DIMM/PCIe/M.2 端子及背面焊盘采用示意阵列，不能据此判断真实针序。VRM 散热块、连接器壳体、安装孔和螺柱依据公开图估算。裸露 PCB 走线与小元件为原创示意，未复原电路网表和各层走线。后置端口内部、网口磁性器件、天线结构和塑料卡扣细节有简化；没有独立天线、CPU、内存或 SSD。M.2 上方散热片在 GLB 中保留为独立网格，移除时可查看插槽。

## 预算与接入边界

本次 GLB 为 5,398,180 字节，115,978 个三角面，207 个网格、16 种材质。SHA-256 为 `067b2417c69075b1bc8ab0e5eafcd614b164ca2ce0f7fe4f41036f532a390fde`。多网格与接触阵列会增加绘制成本，实际游戏帧率与拾取尚未测量。若后续接入，应先确定主板局部变换和分件映射，保留现有 ATX 模型与单件回退。该板为 micro-ATX，不能直接假定与标准 ATX 固定孔匹配。
