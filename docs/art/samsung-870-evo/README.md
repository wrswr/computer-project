# Samsung 870 EVO 1 TB 装配候选

## 参考与范围

- [Samsung 产品页](https://www.samsung.com/au/memory-storage/sata-ssd/870-evo-1tb-sata-3-2-5-ssd-mz-77e1t0bw/)
- [Samsung 870 EVO 数据表](https://download.semiconductor.samsung.com/resources/data-sheet/Samsung_SSD_870_EVO_Data_Sheet_Rev1.1_230509_10129500053000.pdf)
- 外形采用 100 × 69.85 × 6.8 mm。外壳、标签印刷、接头与螺钉为原创近似几何，未使用厂商照片贴图。标签并非原厂标签复刻，接口触点和螺钉位置未按机械图逐项核实。

## 资源

- 可编辑工程 `870-evo.blend`，生成及导出脚本 `build.py`。
- 离线图 `front.png`、`connector.png`、`bottom.png`，由 Blender 双线程生成。
- 游戏资源 `public/models/samsung-870-evo-preview/storage.glb`，510840 字节。
- SHA-256 `CB1679C809BBA501310C18C0866B12E30FCAA7B96187D3D534636E1D81C96B5B`。
- 工程保留分件及倒角修改器，导出时按材质合并静态网格。

## 接入

整机挑战仅在选中 `storage-samsung-870-evo-1tb` 且使用 V4.2 标准资源集时请求此模型。模型以米为单位，导入后绕 X 轴 90°、Z 轴 180°，按场景比例 6.35 缩放。标签面朝开盖方向，接头朝机箱后侧。场景安装中心暂设为 (0.90, -1.08, -0.25)。其他选件保持原加载路径；单件加载失败使用标准存储模型及原位置。

沿用 storage 拾取和装拆控制。现有动画路径原为 M.2 设计，SATA 盘位属于教学近似，机箱托架、线缆可达性、实际装拆避障与选取仍需游戏内验证。标准模型不覆盖，V4.1 回退保持原样。本轮未运行游戏测试、构建、浏览器或 Docker。
