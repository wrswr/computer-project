# Corsair Vengeance DDR5 双条候选

## 依据

- [Corsair CMK32GX5M2B6000C36 官方产品页](https://www.corsair.com/ww/en/p/memory/cmk32gx5m2b6000c36/vengeance-32gb-2x16gb-ddr5-dram-6000mhz-c36-memory-kit-black-cmk32gx5m2b6000c36)
- [官方双条外观参考图](https://assets.corsair.com/image/upload/c_pad%2Cq_85%2Ch_1920%2Cw_1920%2Cf_auto/products/Memory/vengeance-ddr5-blk-config/Gallery/Vengeance-DDR5-2UP-16GB-BLACK_01.webp)
- 官方规格为 2 × 16 GB、DDR5 UDIMM、288 针、铝散热片，XMP 测试档 6000 MT/s、CL36。超频档能否运行取决于平台。
- 外壳轮廓、中央拉丝区域和三角纹参考官方图片。PCB、颗粒、缺口、内部间隙与印字为教学近似，非厂商机械图或电路复刻。原照片未嵌入资产。

## 交付与接入

- `vengeance-ddr5.blend` 为分件可编辑工程，`build.py` 为生成与导出脚本。
- `angle.png`、`edge.png` 为双线程离线渲染。
- 游戏资源 `public/models/corsair-vengeance-ddr5-preview/memory.glb`，754228 字节。
- SHA-256 `C6FA555ACC78CA2D7EB031DBD213A71A414318C17BCC660BB9E29C8728901DF2`。
- 仅目录 ID `memory-corsair-cmk32gx5m2b6000c36` 使用此资源。导出采用原 V4.2 DIMM 局部轴向与 6.35 场景比例，GLB 按单条与材质分节点，现有 memory 部件统一拾取与装拆。其他型号维持原加载逻辑，候选失败回退标准内存。
- 触点数量与排列用于外观教学，缺口、双条间距和插槽配合沿用现有场景近似；实际插槽贴合、拾取和游戏画面性能待实机验证。未运行游戏测试、构建、浏览器或 Docker。
