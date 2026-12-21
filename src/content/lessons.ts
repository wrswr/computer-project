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
  {
    id: 'HW-CACHE-01',
    title: '缓存让 CPU 少等一会儿',
    subtitle: '观察热点数据、工作集与缓存命中之间的关系',
    duration: '约 4 分钟',
    sections: [
      { heading: '数据有远近', body: 'CPU 核心旁的高速缓存容量有限，但访问延迟低；主内存容量更大，访问需要等待更久。处理器会把近期或常用的数据副本留在缓存层。' },
      { heading: '命中率看访问规律', body: '重复访问少量热点数据，通常更容易命中；工作集越大、访问越随机，缓存未命中和等待内存的机会通常越多。真实处理器有多级缓存、预取和多核等机制，本课的单级模型只展示基本因果。' },
      { heading: '容量不是越大越万能', body: '缓存能减少一部分等待，但不能代替内存容量，也不能单独决定游戏帧率。需要在相同负载下对比命中率、平均访问延迟和 CPU 供给。' },
    ],
    takeaway: '先看工作集与缓存容量的比例，再看访问是否集中在热点；A/B 对照时保持其它负载不变。',
    quiz: {
      question: '活跃数据多于缓存容量时，哪种访问方式最有机会让重复用到的数据继续命中？',
      answers: [
        { id: 'random', label: '每次都随机访问不同位置', feedback: '随机访问更难复用刚加载的热点数据，通常会增加缓存未命中。' },
        { id: 'repeated', label: '反复访问同一小片热点数据', feedback: '正确。重复访问形成时间局部性，让热点数据更可能留在高速缓存中。' },
        { id: 'ram', label: '把系统内存调大，缓存命中率必然变高', feedback: '系统内存容量和 CPU 缓存是不同层次；内存变大不等于缓存也变大。' },
      ],
      correctAnswerId: 'repeated',
      success: '判断正确：热点复用提高局部性，但实际表现还受缓存层级、预取和负载影响。',
    },
  },
  {
    id: 'OS-CONCURRENCY-01',
    title: '线程为什么会互相等？',
    subtitle: '从等待图识别死锁，并用证据修复软件回归',
    duration: '约 4 分钟',
    sections: [
      { heading: '线程会等待资源', body: '一个线程拿到锁后进入临界区，其他需要同一把锁的线程会等待。等待本身并不等于故障；要看锁的持有者是否还能继续。' },
      { heading: '闭环会卡住进展', body: '如果 A 持有资源并等 B，B 又持有另一资源并等 A，就形成等待环。两者都不会主动释放自己手里的锁，调度器也不能靠多分配 CPU 核心解开这个环。' },
      { heading: '先保留证据再处理', body: '比较线程等待图、事件时间线和最近的软件版本，找出引入冲突的变更。隔离训练环境中只回滚相关组件，再用同一负载复测。' },
    ],
    takeaway: '资源未跑满但应用停顿时，检查线程是否处于等待闭环；先保存等待链，再针对最近的软件变更处理。',
    quiz: {
      question: '两条线程各持有对方需要的锁，CPU 只用 40%，增加 CPU 核心能解除这个等待环吗？',
      answers: [
        { id: 'add-cpu', label: '能，更多核心总会让线程跑完', feedback: '等待中的线程当前不可运行；增加核心不会释放它们互相等待的锁。' },
        { id: 'check-cycle', label: '不能，应保存等待图并查锁循环来源', feedback: '正确。先识别持锁与等待关系，再对照近期软件变更进行最小范围处置。' },
        { id: 'add-memory', label: '能，扩展内存即可打破锁循环', feedback: '内存有余量时扩容不会改变线程持锁关系；先看等待图。' },
      ],
      correctAnswerId: 'check-cycle',
      success: '判断正确：死锁是资源等待关系形成闭环，不是 CPU 或内存容量不足。',
    },
  },
  {
    id: 'OS-SCHEDULER-01',
    title: '前台线程为什么总在排队？',
    subtitle: '从就绪队列和时间片识别进程饥饿',
    duration: '约 3 分钟',
    sections: [
      { heading: '就绪不等于正在运行', body: '就绪队列里的线程已经可以运行，但还要等待调度器分配处理器时间片。一个线程长期得不到时间片，应用看起来会迟钝，即使 CPU 总利用率并不高。' },
      { heading: '优先级影响谁先运行', body: '持续处于高优先级的后台任务可能反复抢占前台任务。它和死锁不同：线程没有互相等待资源，而是一直留在就绪队列中得不到足够的运行机会。' },
      { heading: '修复要缩小影响范围', body: '对比前台 CPU 时间片、队列等待和任务优先级。证据指向某个后台任务时，只把该任务恢复为普通优先级，再用相同场景复测；不必停掉所有服务，也不要随意把游戏设为实时优先级。' },
    ],
    takeaway: '线程在等锁是死锁；线程处于就绪队列却长期得不到时间片是调度饥饿。查看队列等待和优先级，再做单项修正。',
    quiz: {
      question: '游戏线程长期排队、没有等待锁，某后台任务持续为高优先级。最合适的第一步是什么？',
      answers: [
        { id: 'replace-cpu', label: '直接更换 CPU', feedback: 'CPU 自检与温度正常，调度优先级关系才是当前证据指向的原因。' },
        { id: 'normalize-background', label: '把证据明确的后台任务调回普通优先级', feedback: '正确。保留任务，只修正抢占关系，再用相同负载比较等待时间。' },
        { id: 'realtime-game', label: '把游戏设为实时优先级', feedback: '实时优先级可能压制系统任务，风险大于把异常后台任务恢复到普通优先级。' },
      ],
      correctAnswerId: 'normalize-background',
      success: '判断正确：饥饿来自调度机会长期分配不均；对证据明确的后台任务作最小范围调整。',
    },
  },
  {
    id: 'HW-STORAGE-01',
    title: 'SSD 变慢，先看介质还是温度？',
    subtitle: '从健康摘要、读取重试、温度和链路证据定位存储故障',
    duration: '约 4 分钟',
    sections: [
      { heading: '读取慢有不同原因', body: 'SSD 吞吐降低可能来自介质错误重试、控制器热保护、PCIe 通道受限、驱动路径或容量压力。只看一个速度数字不足以定位故障。' },
      { heading: '把证据放在一起比较', body: '同时查看设备健康摘要、读取重试、控制器温度、热降速、PCIe 协商状态和相同负载下的有效吞吐。厂商健康字段与阈值可能不同，不能把训练模型中的百分比当作通用标准。' },
      { heading: '先保护数据再更换', body: '介质健康异常且重试升高时，先确认重要素材有可读备份，再选择容量与接口兼容的替换盘，恢复素材并用相同负载复测。不要先格式化唯一副本。' },
    ],
    takeaway: '温度和热降速正常、PCIe 链路充足，但介质重试升高时，应沿 SSD 本体诊断；维修顺序先备份，再更换和复测。',
    quiz: {
      question: '同一关卡素材读取变慢：健康摘要异常、读取重试升高，控制器温度与 PCIe x4 链路正常。下一步最合适的操作是什么？',
      answers: [
        { id: 'heatsink', label: '先更换散热片', feedback: '温度和热降速正常，散热片证据不足以解释介质重试。' },
        { id: 'backup-replace', label: '先验证备份，再更换兼容 SSD 并复测', feedback: '正确。先保护数据，再处理介质异常，最后用相同负载确认结果。' },
        { id: 'retrain-link', label: '把 PCIe 链路降到更低代际', feedback: '链路状态正常；改变链路不会修复介质健康问题。' },
      ],
      correctAnswerId: 'backup-replace',
      success: '判断正确：先保护素材，再用健康度和重试证据定位介质故障，并做同负载复测。',
    },
  },
  {
    id: 'OS-GAME-PROFILE-01',
    title: '为什么只有这一款游戏锁在 30 FPS？',
    subtitle: '区分游戏配置、驱动全局设置和显示器刷新率',
    duration: '约 3 分钟',
    sections: [
      { heading: '帧率上限有不同作用范围', body: '游戏可以在自己的配置文件中保存帧率上限；显卡驱动也可能设置全局或按应用配置；显示器刷新率则是显示路径的更新能力。这些设置相互关联，但不能当成同一个开关。' },
      { heading: '用渲染帧率找等待的位置', body: '如果游戏实际输出只有 30 FPS，而 GPU 仍能渲染约 118 FPS、CPU 没有满载或降频，先检查游戏自身、驱动和同步配置。面板刷新率高于 30 Hz 时，屏幕本身不是 30 FPS 上限的充分解释。' },
      { heading: '按最小范围修复并复测', body: '先确认配置文件属于哪一款游戏，再预览变更范围。若证据指向单游戏文件，只修改该文件并保持驱动、画质和显示设置不变；不要把单游戏问题扩大成覆盖所有应用的全局修改。' },
    ],
    takeaway: '对比游戏实际 FPS、GPU 渲染 FPS、CPU/GPU 状态和显示器刷新率。修复前检查作用范围，改动后用同一负载复测。',
    quiz: {
      question: '游戏稳定在 30 FPS，GPU 能渲染 118 FPS，驱动正常，显示器为 144 Hz；游戏专属配置写着 max_fps=30。应怎么处理？',
      answers: [
        { id: 'global-240', label: '把所有游戏的驱动全局上限设为 240 FPS', feedback: '这会影响无关应用，并超过本例 144 Hz 显示能力；证据只指向一个游戏配置。' },
        { id: 'game-only', label: '只恢复这款游戏的配置上限，再按同负载复测', feedback: '正确。故障范围和证据都指向单游戏配置，改动也应限制在该文件。' },
        { id: 'replace-gpu', label: '更换显卡并保持原配置不变', feedback: 'GPU 已有约 118 FPS 渲染能力，未见硬件饱和；更换显卡不会解除应用自己的 30 FPS 上限。' },
      ],
      correctAnswerId: 'game-only',
      success: '判断正确：先区分应用级、全局驱动级和显示级限制，再按故障影响范围做最小改动。',
    },
  },
];
