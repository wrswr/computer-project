type ReferenceSource = { label: string; url: string };
type ReferenceNote = { scope: string; sources: ReferenceSource[] };

const intelCpu: ReferenceSource = { label: 'Intel Core i5-12400F 产品规格', url: 'https://www.intel.com/content/www/us/en/products/sku/134587/intel-core-i512400f-processor-18m-cache-up-to-4-40-ghz/specifications.html' };
const amdCpu: ReferenceSource = { label: 'AMD Ryzen 5 7500F 产品规格', url: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7500f.html' };
const gpu: ReferenceSource = { label: 'MSI RTX 4060 VENTUS 2X BLACK 8G OC 规格', url: 'https://www.msi.com/Graphics-Card/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC/Specification' };
const board: ReferenceSource = { label: 'ASUS TUF GAMING Z590-PLUS WIFI 主板手册', url: 'https://dlcdnets.asus.com/pub/ASUS/mb/LGA1200/TUF_GAMING_Z590-PLUS_WIFI/E18030_TUF_GAMING_Z590-PLUS_WIFI_UM_v2_web.pdf' };
const ram4: ReferenceSource = { label: 'Kingston DDR4 套装规格', url: 'https://www.kingston.com/datasheets/KF432C16BBK2_16.pdf' };
const ram5: ReferenceSource = { label: 'Kingston DDR5 模块规格', url: 'https://www.kingston.com/datasheets/KVR56U46BS8-16.pdf' };
const nvme: ReferenceSource = { label: 'Kingston NV3 SSD 规格', url: 'https://www.kingston.com/datasheets/SNV3S_en.pdf' };
const sata: ReferenceSource = { label: 'SATA-IO 接口规范（102 页）', url: 'https://sata-io.org/system/files/specifications/SerialATA_Revision_3_3_Gold.pdf#page=102' };
const pcie: ReferenceSource = { label: 'ASUS 显卡安装说明', url: 'https://www.asus.com/global/support/faq/1047391/' };
const intelPower: ReferenceSource = { label: 'Intel PCIe 6+2 连接器图（34 页）', url: 'https://www.intel.la/content/dam/www/public/us/en/documents/guides/single-rail-power-supply-platform-atx12vo-design-guide.pdf#page=34' };
const intelNewPower: ReferenceSource = { label: 'Intel 12V-2×6 规格图（60 页）', url: 'https://cdrdv2-public.intel.com/613768/613768_2.11.pdf#page=60' };
const usb3: ReferenceSource = { label: 'Intel USB 3.0 内部连接器规范（17 页）', url: 'https://www.intel.com/content/dam/www/public/us/en/documents/technical-specifications/usb3-internal-connector-cable-specification.pdf#page=17' };
const typeE: ReferenceSource = { label: 'USB-IF 前置接口实施参考', url: 'https://www.usb.org/sites/default/files/USB3p1_Front_Panel_CabCon_Implment_Doc_Rev1p1.pdf' };
const pwm: ReferenceSource = { label: 'Noctua PWM 接口说明', url: 'https://cdn.noctua.at/media/Noctua_PWM_specifications_white_paper.pdf#page=2' };

const notes: Record<string, ReferenceNote> = {
  cpu: { scope: '插座与核显等信息应按处理器的完整型号核对。图片为通用样件。', sources: [intelCpu, amdCpu] },
  Socket: { scope: '平台与定位结构参考。具体插座和兼容处理器以对应主板资料为准。', sources: [intelCpu, amdCpu, board] },
  gpu: { scope: '型号规格示例用于核对独立显存与连接信息，图片没有绑定某一商品。', sources: [gpu] },
  'pcie-latch': { scope: '插槽锁扣的结构与操作参考，模型为原创局部样件。', sources: [pcie, { label: 'TE PCIe x16 连接器', url: 'https://www.te.com/en/product-1871058-4.html' }] },
  'gpu-bracket': { scope: '参考机箱固定与显卡安装步骤。固定件尺寸为游戏样板尺寸。', sources: [pcie] },
  'gpu-pcie-6plus2': { scope: '显卡 PCIe 6+2 的结构参考，具体线材适配按设备规格判断。', sources: [intelPower] },
  'gpu-12v-2x6': { scope: '12V-2×6 独立结构参考，与游戏目录中的旧 12VHPWR 选件分别标记。', sources: [intelNewPower] },
  memory: { scope: 'DDR4 与 DDR5 产品资料示例。容量和速度按实际模块型号核对。', sources: [ram4, ram5] },
  ddr5: { scope: '模块尺寸和容量信息参考。裸板图的器件布局为教学示意。', sources: [ram5] },
  'dimm-slot': { scope: '模块和主板结构参照。游戏双侧卡扣样件的局部尺寸不属于量产型号规格。', sources: [ram5, board] },
  storage: { scope: '使用 SATA 与 NVMe 商品资料对照接口类别；游戏吞吐与帧率来自教学模拟。', sources: [{ label: 'Samsung 870 EVO 产品数据表', url: 'https://download.semiconductor.samsung.com/resources/data-sheet/Samsung_SSD_870_EVO_Data_Sheet_Rev1.1_230509_10129500071091.pdf' }, nvme] },
  nvme: { scope: 'M.2 2280 与 NVMe 型号资料示例，控制器布局为原创教学结构。', sources: [nvme] },
  'nvme-controller': { scope: '近景用于辨认器件类别，真实芯片料号、容量与速度应按产品资料确认。', sources: [nvme] },
  'm2-heatsink': { scope: '双端固定散热片安装参考，垫片厚度与螺丝间距为游戏样件参数。', sources: [{ label: 'ASUS X870E 主板手册安装图（41 页）', url: 'https://dlcdnets.asus.com/pub/ASUS/mb/SocketAM5/TUF_GAMING_X870E-PLUS_WIFI7/E26142_TUF_GAMING_X870E-PLUS_WIFI7_EM_WEB.pdf#page=41' }] },
  'sata-drive-io': { scope: 'SATA 数据与供电接口结构参照，模型局部尺寸为教学设定。', sources: [sata] },
  ATX: { scope: '主板部件位置需按具体型号确认，图片是通用板型示意。', sources: [board] },
  psu: { scope: '教学电源外观，额定功率、效率和接线兼容性以实际电源铭牌及手册为准。', sources: [] },
  atx24: { scope: '主板供电连接器结构参照。模型键位为配对示意。', sources: [board, { label: 'Molex 双排壳体工程图', url: 'https://www.molex.com/content/dam/molex/molex-dot-com/products/automated/en-us/salesdrawingpdf/555/5557/039012080_sd.pdf#page=1' }] },
  eps8: { scope: 'CPU 辅助供电接线位置参照。游戏样件不定义电气针脚表。', sources: [board] },
  cooler: { scope: '通用塔式散热器教学结构。游戏温度、效率及帧率为模拟量。', sources: [] },
  fan: { scope: '通用风扇结构与 PWM 接口参考，游戏转速和控制读数为教学模拟。', sources: [pwm] },
  pwm4: { scope: '四针风扇接口形态与控制参考，实际主板端接线按设备标识核对。', sources: [pwm, board] },
  'front-io': { scope: '原创机箱前置面板。主板连接示例参考设备手册。', sources: [board] },
  'cable-clip': { scope: '原创通用理线夹，模型尺寸与运动角度为教学设计。', sources: [] },
  'usb3-header': { scope: '19 针缺针与导向结构参考。样件不提供电气接线定义。', sources: [usb3, board] },
  'type-e': { scope: 'USB-C Type-E 结构参考。传输速率、充电能力取决于主板、接口与线材。', sources: [typeE] },
};

export function atlasReferenceNote(image: string): ReferenceNote | undefined {
  return notes[image];
}
