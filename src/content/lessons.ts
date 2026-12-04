export type Lesson = {
  id: string;
  title: string;
  subtitle: string;
  duration: string;
  sections: Array<{ heading: string; body: string }>;
  takeaway: string;
  quiz: {
    question: string;
    answers: Array<{ id: string; label: string; feedback: string }>;
    correctAnswerId: string;
    success: string;
  };
};

export const lessons: Lesson[] = [
  {
    id: 'HW-01',
    title: '一帧画面是怎样生成的？',
    subtitle: '认识 CPU、GPU、散热与帧率之间的数据流',
    duration: '约 3 分钟',
    sections: [
      { heading: 'CPU 准备工作', body: '处理器运行游戏逻辑、读取输入，并把这一帧要绘制的对象和命令交给显卡。' },
      { heading: 'GPU 绘制画面', body: '显卡并行处理几何、光照和像素。它持续满载时，每帧渲染都需要更多时间。' },
      { heading: '温度会改变性能', body: '散热器把热量带走。温度过高时，保护机制可能降低处理器或显卡频率，避免过热。' },
    ],
    takeaway: '先比较 CPU 与 GPU 的负载，再看温度与降频。低占用的一侧可能正在等待另一侧。',
    quiz: {
      question: '显卡利用率只有 40%，处理器却接近满载且温度很高。你应先沿哪条线索查？',
      answers: [
        { id: 'gpu', label: '显卡渲染能力不足', feedback: '显卡利用率并不高，它更像是在等待画面任务。' },
        { id: 'cpu', label: '处理器供给或散热线索', feedback: '处理器负载和温度都异常，先沿 CPU 的供给与散热链检查。' },
        { id: 'screen', label: '显示器尺寸', feedback: '屏幕尺寸本身不会解释 CPU 满载和 GPU 等待。' },
      ],
      correctAnswerId: 'cpu',
      success: '判断正确：CPU 可能限制了后续画面供给，也要检查过热是否触发降频。',
    },
  },
  {
    id: 'HW-02',
    title: '内存与硬盘不是一回事',
    subtitle: '理解运行内存、长期存储与页面文件',
    duration: '约 3 分钟',
    sections: [
      { heading: '内存是工作台', body: '正在运行的游戏和程序把当前要用的数据放进内存。容量不足时，系统只能腾挪数据。' },
      { heading: '存储是资料柜', body: 'SSD 或硬盘长期保存游戏和文件。它的容量决定能装多少内容，读取延迟影响资源载入速度。' },
      { heading: '换页是补救措施', body: '内存紧张时，系统会把一部分数据临时交换到存储设备。即使是 SSD，频繁换页通常也比直接访问内存慢。' },
    ],
    takeaway: '内存占用接近上限且页面文件活动升高，先考虑内存容量；内存有余量而磁盘长期满载，再查存储响应。',
    quiz: {
      question: '游戏卡顿时，内存已用 98%，页面文件活动很高，显卡却在等待。最先解决什么？',
      answers: [
        { id: 'ram', label: '增加运行内存容量', feedback: '正确。让更多游戏数据留在内存中，可以减少慢速换页。' },
        { id: 'gpu', label: '更换更快的显卡', feedback: '显卡正在等待数据；当前证据指向内存不足造成的换页。' },
        { id: 'ssd', label: '只升级硬盘读取速度', feedback: '更快的存储能减轻等待，但不会增加运行内存容量。' },
      ],
      correctAnswerId: 'ram',
      success: '判断正确：容量不足导致的频繁换页，优先补足运行内存。',
    },
  },
  {
    id: 'HW-03',
    title: '主板决定哪些部件能连接',
    subtitle: '认识 CPU 插槽、内存代际与扩展接口',
    duration: '约 4 分钟',
    sections: [
      { heading: '先核对处理器插槽', body: 'CPU 必须与主板插槽和平台兼容。同一品牌的不同代产品也可能使用不同插槽。' },
      { heading: '内存有代际之分', body: 'DDR4 与 DDR5 的插槽缺口位置不同，不能互插。主板型号会明确标出支持的内存代际。' },
      { heading: '再看扩展接口', body: 'M.2 NVMe 固态硬盘需要主板提供 M.2 插槽；SATA 硬盘需要可用的 SATA 端口。' },
    ],
    takeaway: '装机前先按 CPU 插槽、内存代际、存储接口逐项核对主板规格。',
    quiz: {
      question: 'CPU 插槽吻合，但主板只支持 DDR4，你手上是 DDR5 内存。可以直接装上吗？',
      answers: [
        { id: 'yes', label: '可以，内存代际可以混插', feedback: 'DDR4 与 DDR5 插槽结构不同，不能混插。' },
        { id: 'no', label: '不可以，应换成 DDR4 套装或 DDR5 主板', feedback: '正确。插槽吻合只说明 CPU 这一项兼容，内存代际还需单独匹配。' },
        { id: 'bios', label: '刷新 BIOS 就能解决', feedback: 'BIOS 更新不能改变主板的内存插槽结构。' },
      ],
      correctAnswerId: 'no',
      success: '判断正确：兼容性由多个独立规格共同决定，CPU 插槽匹配还不够。',
    },
  },
  {
    id: 'HW-04',
    title: '功率够不够，装得进去吗？',
    subtitle: '检查电源额定功率、供电接口与机箱空间',
    duration: '约 4 分钟',
    sections: [
      { heading: '电源看整机需求', body: '电源额定功率要覆盖处理器、显卡和其他部件的负载，并留有合理余量。显卡还需要匹配的供电接口。' },
      { heading: '尺寸也属于兼容性', body: '显卡长度、散热器高度和主板板型都要与机箱支持的空间对应。型号性能再合适，装不进去也无法使用。' },
      { heading: '不要只盯着一个数字', body: '功率、接口和散热空间要一起检查。电源额定功率足够，但缺少接口，也不能满足显卡要求。' },
    ],
    takeaway: '整机兼容检查至少覆盖额定功率、供电接口、主板板型、显卡限长和散热器限高。',
    quiz: {
      question: '教学示例显卡长 267 mm，紧凑机箱限长 255 mm；电源功率充足。配置能通过吗？',
      answers: [
        { id: 'power', label: '能，电源足够就可以', feedback: '供电充足不能解决物理空间不足，显卡仍无法安装。' },
        { id: 'case', label: '不能，应换更大机箱或更短显卡', feedback: '正确。显卡比机箱限长多 12 mm，必须调整其中一项。' },
        { id: 'ram', label: '不能，因为内存容量未知', feedback: '内存规格也要核对，但当前已知的问题是显卡长度超限。' },
      ],
      correctAnswerId: 'case',
      success: '判断正确：整机配置需要同时满足电气与物理兼容。',
    },
  },
];
