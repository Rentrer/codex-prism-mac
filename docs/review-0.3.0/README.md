# Codex Prism Mac 0.3.0 源码复核与修改决策

基线为 `main` 的 `5b94844`，2026-12-20。编号沿用原评估。本文区分本地复现、源码能推出的后果和仍需真实环境验证的假设。生产代码未变更。

**发布判断**　不建议把原列的 6 项一起定为 P0。最急的是本地文件异常导致的不可用、窗口同步失败传播、退出时继续工作。其次是遥测错误归属与统计失真。吉祥物有真实空引用，但常用入口有前置清理。Spectrum 实测可从跨周期断粮恢复。尚无证据说明原始会话日志被破坏，或所有用户都会遭遇永久卡死。

## 建议按这五个改动单元合入

| 顺序 | 修改范围 | 必须验证的结果 |
|---|---|---|
| 1 | 守护进程锁、缩略图异常隔离（2、13d） | 有效持有者和杂项共存时仍互斥。损坏状态可诊断。坏缩略图不影响其余图片和窗口。 |
| 2 | 窗口队列、挂载、退出和传输清理（4、5、13a/c、15） | 上一笔失败只通知自己的调用者。重挂载能重新同步。停止后无新连接、无新工作、无新的 ready 写入。两个无响应窗口在 15 秒预算内结束。 |
| 3 | 元数据分流、时间窗和会话来源（3、15） | 对真实结构和字段乱序做对照，不读取消息正文。近期消息允许为 0。旧缓存不保留错误统计。 |
| 4 | 可见性、任务时钟、压缩提示与角色卸载（7、8、10、1） | 弹窗期间读数同步，隐藏线程不串流。可信时间不可被 DOM 覆盖。压缩保留读数并撤销实时警报。直接换角后零页面异常。 |
| 5 | Vial、波场、帧调度与指针尾帧（9、14） | 无新数据时动画不扫描会话。静止波场没有全数组清零。限频背景不改变指针档位。停手后高亮正确消退。 |

每个单元可分成独立提交。尤其不要同时改解析规则、缓存、视图和调度后才测。大文件上传反馈可以独立并行，常驻统计 Worker 和整体打包迁移暂缓。

## 一、原评估的六项最高优先级

### 1　散步角色被移除，底层复现，正常配置入口未复现

在同一份 Chrome 测试夹具里，先确认一只龙正带有 `data-cp-strolling`。用 `__codexPrismApplyHostState` 换成猫，随后推进 1 秒，阵容已更新，未报错。直接调用舞台 `setState({mascot:'r:k1'})`，同样推进 1 秒，捕获 **10 次** `null.removeAttribute`，页面异常检查也失败。

区别在 [conversation.js](../../src/runtime/conversation.js#L182) 的 `refresh → readingClock.apply`。[scheduling.js](../../src/runtime/scheduling.js) 的 `start → touch` 先撤销安静状态，经 `mascot.rest → setQuiet → syncHeartbeat` 结束散步，再扫描新阵容。直接调用 [stage-api.js](../../src/runtime/optics/mascot/stage-api.js#L86) 会绕过这一层。[stage.js](../../src/runtime/optics/mascot/stage.js#L558) 清空 DOM 引用后，[stroll.js](../../src/runtime/optics/mascot/stroll.js#L111) 在清理状态前抛错。间隔回调可反复进入，直到舞台暂停或销毁。

**怎么改**　在卸载特定 actor 前按对象身份结束它的散步。让 `endStroll` 先摘下状态、清脚印，再对仍存在的元素移除属性。舞台销毁复用同一路径，禁止重排定时器。外层 `releasePet` 会移除整个舞台，尚不能据此认定页面残留脚印。路线权重是有限整数或其四分之一，正常随机数小于 1，没有复现末项遗漏，可加防御性兜底。

### 2　锁目录可能阻断管理命令，不能用“解析失败即抢锁”修复

[daemon-lock.mjs](../../src/daemon/daemon-lock.mjs#L27) 只看目录首项。实验中有效持有者旁有模拟的 `.DS_Store`，它排在首项，读 PID 抛出 SyntaxError。只要首项不可解析，依赖它的启动、状态、停止、安装、卸载、诊断都会受影响。杂项未排在首位时未必立刻失败。发布流程先写临时目录再 rename，异常掉电留下半截正式文件的概率没有测量。

**最容易漏掉的约束**　过滤文件名只解决读取。目标目录仍有杂项时无法用非空目录原子替换，现有重试最多清理少量条目。锁文件名来自 UUID，但测试也用 `old-owner`。不要把非 UUID 一概视为可删。

1. 读取返回“有效、已证实过期、无记录、无法确认”四类。限制候选大小和类型，拒绝跟随链接。逐项检查，活跃所有者优先，多个冲突记录或权限不足时给出可操作诊断。只读命令不改目录。
2. 竞争获取时，仅回收已确认过期且身份未变的独有 marker。对已知 Finder 杂项可单独制定受限清理策略，未知文件或损坏且无法排除在用的锁，停止写操作并报告路径。不要递归清锁、重命名整个在用目录或仅靠 PID 杀进程。可用独立修复命令处理已确认的孤儿目录。
3. `ps` 不可用且 PID 存活代表身份不明。保留互斥，单测注入启动时间查询，分别覆盖匹配、不同、权限不足。保留真实双进程互斥用例。沙箱里 `updates.test.mjs:130` 的失败只说明模拟的过期时间无法被核实。

### 3　元数据可能被丢弃，触发条件比原评估窄

[rollout-parser.mjs](../../src/daemon/telemetry/rollout-parser.mjs#L100) 的匹配针对序列化后的整行。把下列额外字段分别放入含模型的 turn_context 和含 42 tokens 的 token_count，结果如下。

| 额外字段的值 | 提取模型 | 提取 tokens |
|---|---|---|
| 普通文本、路径 `/a/response_item`、正文中带引号的 `"response_item"` | model-a | 42 |
| 完整字符串值 `response_item` 或对象键 `agent_message` | 缺失 | 缺失 |

正文内的引号经 JSON 转义。精确键或值能命中，整行被降为只含类型等少数字段的对象。还可能影响 [recovery.mjs](../../src/daemon/telemetry/recovery.mjs#L79) 读取父线程和 Home 的项目归属。有其他可用行时，结果可能看似正常却回退到旧值。不能由单行复现推出整条会话必丢。

**怎么改**　复用现有压缩头扫描思路，按深度和转义识别根 `type` 与直接 `payload.type`，不要求字段顺序。只给已知元数据结构提取白名单字段。消息、工具内容、替换历史和未知布局不回退为整行解码。保留压缩屏障、fork ordinal、TTFT 尾字段和读取上限。新增精确键值碰撞、转义文本、乱序字段、深嵌套、超长记录和旧值回退测试。若改变历史聚合结果，更新 Home 的 `CACHE_VERSION`，否则已有文件会继续命中旧摘要。

### 4　队列失败传播已复现，后到的新请求可恢复

[config-broadcast.mjs](../../src/daemon/config-broadcast.mjs#L16) 同一轮排两笔，模拟首次 evaluate 失败，得到两笔 rejected、一次发送。队列清空后第三笔能成功。把已拒绝的同步任务交给 [window-mount.mjs](../../src/daemon/window-mount.mjs#L38)，安装脚本调用次数为 0。外层捕获会关闭这个窗口的会话。

**怎么改**　把本次操作返回的 Promise 和下一次等待的队尾分开。前者向本次调用者报告失败，后者在成功和失败后都允许继续。挂载只等待上一轮结束，重新检查停止、关闭及窗口代次，重读最新配置再强制同步。新操作失败仍须传播。只在渲染端确认后提交版本，失败的媒体队列要清空。另测 A 失败、B/C 连续更新、重挂载穿插、窗口中途关闭，最终应用最新配置且分片不交错。

### 5　退出竞态复现，停止标志文件还有一个更早的等待点

[daemon.mjs](../../src/daemon/daemon.mjs#L85) 运行真实轮询和挂载逻辑，使用模拟进程、时钟、窗口和文件系统。第二轮跨过 60 秒状态去重期限，枚举期间触发 SIGTERM，阻塞第一个窗口清理。事件依次为：

```text
connect one → ready 1 → SIGTERM → remove one → connect two
→ close two → ready 1 → close one → stopped 0
```

挂载内部检查阻止了第二个窗口完成安装。晚到的 ready 发生在清理期间，最终仍写入 stopped。另测 [worker-client.mjs](../../src/daemon/worker-client.mjs) 在 close 后 read 返回有效结果。真实 `pushTelemetry` 有停止检查，尚未证明常规退出必重启 Worker。

**先处理停止请求的接收。** CLI 用 stop.flag，watcher 只唤醒睡眠，主循环头才检查它。若此时正在执行多片媒体发送或 15 秒 apply，单把退出清理改并行仍可能超过 [15 秒等待上限](../../src/daemon/daemon-lock.mjs#L90)。串行清理两个超时窗口本身也可约 21 秒。

- 让 watcher 与轮询共用带实例校验的停止入口，兼容标志文件更名事件，保留定时兜底。同步探测也会阻塞接收，需限制单轮阻塞。
- 停止时先封闭新工作并唤醒轮询。发现、枚举、连接、挂载、分片每次异步返回后校验。登记连接中的对象，迟到即关闭。禁止普通 report，最后仅写一次 stopped。
- 对窗口并行清理，保留单窗口内先撤销预注入、再清理页面的顺序。设总截止时间，超时要能真正关闭连接并结算请求。区分 Worker 的可恢复崩溃和永久关闭。用信号与 stop.flag 两条路径分别测。

### 6　Spectrum 延迟可导致停顿，未复现永久死锁

[spectrum-loop.js](../../src/runtime/spectrum-loop.js#L27) 初始 duration 为 12 秒，追加分片后实测不断增长。原有跨周期、原生降级测试均通过。Chrome 以 2 倍速播放，在第 13 次 Blob 读取额外等待 1.7 秒，约 11.94 秒收到 waiting，随后 playing，10 秒观察末端播放头约 17.42 秒，缓存约 15–19 秒，无 seeking。说明在途读取能完成并由 updateend 驱动继续追加。此结果不能排除其他 Chromium 版本、缓冲分洞或长期无进展。

**怎么改**　保留现有轨道切换与无缝测试。将 waiting、stalled 作为补充唤醒，检查包含播放头的连续区间，异步返回后重验当前流、source 和 buffer。对“正在播放且连续无进展”设置有界恢复与单次原生回退，暂停和隐藏不误触发。失效记忆按本次媒体实例隔离，换文件可重试。增加环回、跳入已驱逐区、打开失败、暂停中卸载测试。直接加大缓冲会延迟低帧率切换，需先测。若拆分原生 loop 和 MSE 连续时间线，同步修订 [现有 loop 断言](../../test/renderer.browser.mjs#L120) 并保留跨缝无 seek 的要求。

## 二、其余正确性与体验问题

### 7–11　实时用量、帧率和任务时间

| 编号 | 证据及边界 | 修改决定 |
|---|---|---|
| 7 | Chrome 模拟根节点 aria-hidden 与滚动锁。底栏和灵动岛从 90% / 90% 变成 **90% / 32%**，移除遮罩后立即读取仍分歧，下一包恢复 44% / 44%。[身份判断](../../src/runtime/telemetry/thread-identity.js#L18) 与 [渲染判断](../../src/runtime/scheduling.js#L56) 不一致。Vial 观察器没有直接观察根节点的 aria-hidden，通常在重新校验归属时才失效。共享流仍在接收。 | 共用可见性谓词，保留 disconnected、hidden、非活动页、真实隐藏子树、host 与 turn 校验。在解锁时从当前归属的共享样本恢复。测遮罩期间切换线程、同 ID 不同主机、无侧栏，不能只测同一线程。 |
| 8 | [中文说明](../../README.zh-CN.md#L104)、[单测](../../test/optics/vial.mjs#L816) 和 [浏览器测试](../../test/renderer.browser.mjs#L3632) 明确保留旧数。实测压缩后 93% / —，标题为“已压缩，等待更新”，但警告仍为 2。[inline-bar.js](../../src/runtime/vial/inline-bar.js#L234) 同时沿用旧 critical、band。 | 保留上次有效百分比，pending 时用中性色并显式标示“上次”，同步关掉 critical 与 warn。新样本到达后重新计算。不要删除整个 inlineRates，也不能让旧磁盘样本清除 pending。 |
| 9 | [调度器](../../src/runtime/conversation/visual-scheduler.js#L197) 限频后的时间戳进入共享 [pacer](../../src/runtime/scheduling.js#L4)。合成序列中，60 次 120 Hz 指针采样后为 120 Hz / tier 0，60 次 30 Hz sky 调用后为 60 Hz / tier 2，指针间隔约 49.4 ms。再给 144 次 120 Hz 指针采样，恢复 120 Hz / tier 0。 | 拆分“观察连续 rAF”和“查询各层预算”，由连续且未主动延时的帧更新刷新率，稀疏指针与定时唤醒不参与。保留天气自己的独立时钟。连续稳定低刷新率窗口可下调估计，加入抖动和真掉帧对照。实测的是策略输出，不能说全站永久锁 30 fps。 |
| 10a | [clocks.js](../../src/runtime/task/clocks.js#L273) 在模拟已上报 10 秒的任务中，把无关 `14:25` 当作 865 秒，改写显示。该文件 216 行会阻止覆盖 reported 记录，所以这条路径不会把错误的官方时间广播出去。未上报且候选更早时才可能扩散。 | reported 优先并直接跳过 DOM。其次使用线程和轮次一致的精确遥测，再用已识别的宿主总耗时，最后用本地计时。排除时间戳、工具子树和普通数字，保留 [既有中英文格式](../../test/optics/task.mjs#L343)。弱证据不跨窗口传播。 |
| 10b | [task-feedback.js](../../src/runtime/task-feedback.js#L93) 缺少 session 时会清除遥测补充字段。[当前生产者](../../src/daemon/codex-telemetry.mjs#L175) 始终包含对象或 null。没有证据表明当前 Daemon 定期发送缺字段包，实时计划和任务本身也没有被整体清空。 | 明确协议，缺字段保持，显式 null 只撤销遥测补充值，错线程忽略。不要把 undefined 和 null 合并。 |
| 11 | [计数器](../../src/runtime/telemetry/usage-metrics.js#L69) 继承 1000 后，新轮上报 5、10、20，仍是 lastOut=1000、turnOut=0、thinking。若在同轮回退，旧 turnOut 也可能保持非零。Daemon 重启并不能直接证明宿主累计值重置。 | 只在确认新计数周期后一起重设 output、reasoning、速率基线和定时器。单个回退包先视作迟到，利用明确边界或后续连续样本确认。测试正常跨轮累积、同轮乱序、重复包、真实重置和跨 host 隔离。 |

### 12　角色转场、碰撞和叠塔

- [转场](../../src/runtime/mascot-companion.js#L268) 会复制画布，随后 `releasePet` 无条件清掉副本。执行有成本，用户看不到出场动画。若保留动画，将副本交给独立的短期清理逻辑，旧锚点断开或再次切换时立即释放，避免副本参与交互。若只保留入场，则删去克隆路径。
- [渲染](../../src/runtime/optics/mascot/render.js#L307) 每次过滤出新数组，而 [碰撞计数](../../src/runtime/optics/mascot/collision.js#L61) 用数组作 WeakMap 键。连续三次迎面相遇，新数组结果为撞、撞、撞，稳定数组为撞、错身、撞。同向追及仍可错身。把配对计数放在单个舞台内，按稳定角色对索引，不跨窗口共享。
- [自动跃入](../../src/runtime/optics/mascot/render.js#L139) 与小蟹落位缺直接乘客和闭环复核。[重力落位](../../src/runtime/optics/mascot/physics.js#L74) 已检查部分成环和深度，[遍历](../../src/runtime/optics/mascot/towers.js#L43) 也有 seen 集合。存在分叉风险，未复现无限遍历。统一落位时验证双方仍属本舞台、没有重复乘客、无环、合并深度合法。失败落地。不要直接复用带拆塔、动画副作用的手动堆叠操作。

### 13　Daemon 路由和同步

- **首次挂载**　[binding-router.mjs](../../src/daemon/binding-router.mjs#L25) 只提前接收 telemetry。首次 Home 请求确实越不过 ready 检查，但 [mount](../../src/daemon/window-mount.mjs#L47) 主动强刷，Home 还会在缺首包时重试。统一挂载期只合并读请求及 force 位，写请求明确拒绝并让发起方回读或重试。重挂载期间不能静默丢掉已乐观更新的配置。失败挂载不可在 finally 向旧页面补推。
- **更新后重开**　`entry.reopen` 无赋值。升级阶段可传旧 entry，但跨进程重启不能沿用对象身份。未找到必须自动重开的明确约定。先移除失效判断，默认避免自动抢焦点。如果产品要恢复，需记录发起窗口、版本、有效期及一次性消费条件。
- **仅 Home 开启**　[daemon.mjs](../../src/daemon/daemon.mjs#L235) 漏掉这一组合。改用 [wantsTelemetry](../../src/daemon/telemetry-push.mjs#L5)，保留签名去重。只补账号级轻量数据，不能每 5 秒强制跑完整历史聚合。
- **缩略图**　[readPreviews](../../src/config/store.mjs#L225) 遇到模拟目录型 preview 即抛错，链接在路径解析阶段就被拒绝。能读但 JPEG 字节损坏通常只影响那张图。单项异常边界要从路径解析开始，继续拒绝符号链接，限制普通文件与大小，其余照常返回。另测当前壁纸原件失效导致 `activeMediaKey` 失败，避免只修缩略图。

### 14　光学与 WebGL

| 路径 | 判断及最小改法 |
|---|---|
| [glyph-field.js](../../src/runtime/optics/ripple/glyph-field.js#L245) | draw 缺物理尺寸守卫，但上层 [syncSky](../../src/runtime/conversation/visual-scheduler.js#L108) 已过滤零尺寸。零宽不等于永久污染图集，DPR 变化会改变缓存键。补宽高和有限正 DPR 判断，测 0 → 正尺寸恢复即可。 |
| [horizon-canvas.js](../../src/runtime/optics/ripple/horizon-canvas.js#L10) | 2D 对编码 1、2 严格相等，过渡值会落回普通色，3 又会全强度。与 [WebGL](../../src/runtime/optics/ripple/horizon-webgl.js#L389) 共用语义 ID 和混合系数解码，再按系数混色。只取整仍会有跳变。 |
| [vial-core.js](../../src/runtime/optics/vial-core.js#L520) | 恢复前先移除了可用的 2D 画布，重建抛错可留下空白。先建好 GL 状态，再替换，失败保留 2D 并唤醒。首次获取 GL 成功而编译失败也要覆盖，此时 glContextLost 可能仍为 false。 |
| 资源释放 | 两个 releaseBackingStore 转发没有实际调用方。空 dispose 本身不能证明泄漏。检查 DOM 移除后的强引用、监听器和重复挂载后的内存，再决定是否清零与移除空接口。 |
| [glass.js](../../src/runtime/optics/glass.js#L131) | 过早的最后一次 paint 会丢掉指针位置，侧栏、窗口失焦和离开文档另有 reset。保留最后一点，只排一个补帧，暂停、离开和销毁时一起取消。 |

### 15　分散的边界问题

**壁纸**　[wallpaper-engine.js](../../src/runtime/wallpaper-engine.js#L449) 的 typing/scrolling 确实依赖外层 disposed。当前整体销毁会先置位，尚未证明正常卸载泄漏解码器。统一 destroyed，取消视频帧回调，永久移除时撤销源并重置视频，释放 hold 画布。不要影响同一视频节点换源、交叉淡入或 MSE 回退。冻结画面直接复制原始帧，[CSS](../../src/runtime/theme-styles.css#L711) 又强制无模糊，存在视觉差异。先测打字、滚动、失焦的像素与黑帧，再选择预模糊或一致的合成层。

**上传**　[渲染端](../../src/runtime/wallpaper-engine.js#L420) 先读完整文件并编码，只有 start 检查 sendHost 返回值。[接收端](../../src/daemon/wallpaper-upload.mjs#L10) 最多 512 片，合并后才验字节数。模拟缺片 commit 收到 0 次失败回调。优先修带 uploadId 的一次性失败通知、超时回收和累计大小检查。按当前 200,000 字符协议，25/50 MiB 上限对应最多 175/350 个标准分片，还须校验每片和最终字节数。后续用 150,000 字节切片编码、有界在途片数与临时文件写入，校验完成再发布。Buffer.concat 仍需分配完整结果，不能承诺峰值只有几 MB。

**动画状态**　[conversation.js](../../src/runtime/conversation.js#L40) 两个来源共写 pickerOpen，拆成两个标志再取或。[activity-budget.js](../../src/runtime/conversation/activity-budget.js#L23) 可复用 cancelDraw，取消前记住未完成绘制和波场活跃状态，恢复时仅补必要帧。已有暂停判断和独立 Home drift，永久冻结未证实。[主题切换](../../src/runtime/runtime-entry.js#L69) 给 finished 的拒绝分支做收尾，旧回调不能清掉新切换的计时器。快速切换必抛 AbortError 未证实。[Home 收起](../../src/runtime/home/layout.js#L186) 在 commit 后检查动画序号、原面板身份和连接状态。

**数据桥与统计**　[QueryCache](../../src/runtime/vial/query-cache-bridge.js#L15) 应识别两种 limit ID 映射拼写并按优先顺序逐个试锚点。当前组合选择器按文档序命中，前面还有 composer 和用量按钮两个候选。不要扩大宿主数据读取范围。[aggregate.js](../../src/runtime/home/aggregate.js#L207) 的 7/30 天合成记录，窗口内 10 tokens、0 条消息，旧记录 17 条，结果两档都报 17 条。近期只加日桶，只有确无日桶信息的全量兼容路径才考虑整条回退。另核对 [日桶](../../src/daemon/codex-home-stats.mjs#L169) 同时计 user_message、response_item 和无消息时的 token 步数，先定义指标口径再处理潜在重计。实测先有 cwd 再有 session_meta 会漏 subagent，项目名和来源独立处理。复用 [严格数据库选择规则](../../src/daemon/telemetry/rollout-index.mjs#L26)，测试备份库与多代库共存。

**传输与 macOS**　[transport.mjs](../../src/cdp/transport.mjs#L92) 有 socket close 事件清理，主动 close 不即时结算，send 同步失败也会留到超时。抽幂等结算函数覆盖三路。[codex-env.mjs](../../src/platform/codex-env.mjs#L54) 仅在常用目录未找到时回退 mdfind。区分显式路径和自动发现，排除临时挂载与废纸篓，多个候选可诊断。监听端口影响 bare 判定，实际连接还有端点与所有者验证。分开表示候选、已验证、不可确定。[mac-launcher.mjs](../../src/platform/mac-launcher.mjs#L347) 记录了 bootstrap 失败，但 plist 存在也能使 autostartRegistered 为真。分别报告落盘、加载、可用状态，仅对已识别瞬态错误有限重试。没有实测错误频率。[context-config.mjs](../../src/daemon/context-config.mjs#L28) 的确拒绝链接。先区分未配置与不支持。若支持用户配置链接，单独限定在用户层，验证解析目标、文件类型与大小，不放宽项目配置和写入目录限制。

## 三、性能投入顺序与验证指标

**第一优先，直接测到了重复工作。**

1. **Vial 每帧重复计算。** 隔离 Chrome 打开瓶子并保持活跃流，稳定后观察 1.1 秒。66 次绘制循环，198 次 computeResolvedState，199 次 main 内的 turn 选择器查询。查询总数包含其他页面逻辑，也没有测出每次扫描耗时。[canvas.js](../../src/runtime/vial/canvas.js#L81) 依次问调试状态、推进物理、判断静止，三条路径都可能经过 [resSt](../../src/runtime/optics/vial-core.js#L426)。12 ms 缓存之前就已经读取外部状态。先让一次 tick 共享一份输入，把波动能量等物理量单独读取。第二步把归属校验、读数保持、预警迟滞移到事件更新，动画只读快照。失效源至少覆盖线程切换、DOM 替换、流样本、压缩、遥测、主题与可见性、速率过期。保留对宿主节点复用的校验。验收看每帧计算次数及无变化期间的查询数，再测长对话 p95 帧耗时。关闭弹窗确实销毁 DOM 和画布，延迟释放应另测重开耗时与显存，隐藏和深睡仍立即释放。
2. **静止波场。** [wave-field.js](../../src/runtime/optics/ripple/wave-field.js#L312) 在 1920×1080 对应的 275×72 网格，单次 advance(.05,12) 做了 36 次全数组 fill，逻辑写入 2,851,200 字节。若每秒 10 次约 28.5 MB/s。实际受画面尺寸、needsDraw、100/160/200 ms 漂移调度和前景绘制影响，不能当作固定内存带宽或耗电量。静止时清掉积欠时间立即返回，内部循环一旦休眠也停止。保留上层星云与字符更新，并测延迟波源、鼠标再唤醒、震荡结束和休眠后首帧。
3. **Daemon 断连探测。** [discoverActiveCodexEndpoint](../../src/platform/codex-env.mjs#L315) 每轮强制同步探测，[daemon.mjs](../../src/daemon/daemon.mjs#L181) 的裸运行检查约每 15 秒才重复一次且没透传 homeDir。无主进程时 lsof 早退。120 ms 是快速期的等待时间，另有命令与端点验证耗时。先共享一轮探测，缓存按 homeDir 和显式应用路径隔离，拆开低频 Bundle 信息和短期进程快照。再将阻塞命令异步化并限制并发。记录未启动、启动中、已连接三种状态每分钟子进程数、发现延迟与停止延迟。

**第二优先，已有开销路径，收益取决于触发频率。**

| 项目 | 源码修正与建议 |
|---|---|
| Home Worker | [15 秒是缓存有效期](../../src/daemon/codex-home-stats.mjs#L434)，另有手动刷新超时，均非定时重启。请求来自挂载、进入 Home、手动同步和缺包重试。实际刷新新建 Worker，遍历活跃和归档目录，有增量摘要缓存。末尾又为配额调用 readCodexTelemetry，其额外索引上限为 2,000 个文件，读尾候选为 24。先复用已有配额，移除重复读取，保证无历史数据时仍能显示配额。按冷启动和常驻内存测量结果决定是否保留独立常驻 Worker，避免历史聚合排在实时用量前面。 |
| Home 更新 | [quotas.js](../../src/runtime/home/quotas.js#L3) 接受相同时间戳，[setRateLimits](../../src/runtime/home-studio.js#L452) 仅在 Home 且配额页或展开时强制重绘，Daemon 还有签名去重。比较展示字段与重置时间，保留同时间戳的有效修正。日期变动仅更新选中格和详情，测焦点、键盘导航及节点身份。 |
| 输入与指针 | [caret.js](../../src/runtime/optics/caret.js#L105) 在几何缓存命中前有观察者维护和布局查询。统计每次编辑帧的调用后，再按编辑器和布局代次缓存。[observer.js](../../src/runtime/conversation/observer.js#L13) 已合并移除检查，新增节点与选中变化仍可合并一次 onTurnChange。不能因已有 rescan 就漏掉脏标记、任务信号和 Dock 定位。CSS 的 :has 改写需用现有样式基准对照。 |
| 天气与角色 | [天气](../../src/runtime/optics/snow-scene.js#L815) 活跃时每次 rAF 采样，实际绘制按 gap 节流。指针已有逐帧合并、32/45 ms 检查和约 350 ms 矩形缓存，省电暂停仍允许轻扫唤醒。[舞台指针](../../src/runtime/optics/mascot/stage.js#L687) 已排除普通外部移动。先测近场成本和高刷耗电，不能直接取消唤醒能力。 |
| 视频与图库 | watchFrames 播放时约 450 ms 更新 hold，第二条回调只在特定阅读模式下尝试。hold 为防失焦黑屏，优先测降低分辨率和按需抓帧。保留第一帧和恢复前最后一帧。图库切换会改变顺序，先对文件集合生成稳定缩略图键，保留界面排序和 16 项容量语义。同名缩略图更替也要使缓存失效。内置双轨约 26.4 MB，可短期合并并发读取与校验，限定内存和失效条件，不跳过校验。 |

## 四、结构调整应服务于已验证的问题

- **先切依赖环。** [mac-launcher.mjs](../../src/platform/mac-launcher.mjs#L11) 直接引入 daemon-lock 即可切开 daemon → full-updater → mac-launcher → daemon。版本号抽到只读 package.json 的小模块，保留编译器原导出供升级验证使用。CLI 同时调用编译器，不会仅靠移动版本常量消除所有加载。窗口先引入少量明确操作，统一挂载代次、队列、待读请求与关闭，不强制改成类。
- **按所有权隔离。** 账号配额与 QueryCache 由共享遥测管理，Vial 和 Home 分别订阅。深睡时现在会同时销毁两个视图，唤醒有重新绑定路径，未证明永久断开。保留无消费者时停止探测。共享 usage 的最终 clear 归到 conversation，Task 只清自己的视图与计时。保留 suspend 的跨窗口计时语义。
- **逐步缩小运行时隐式依赖。** [编译器](../../src/runtime/bundle-compiler.mjs#L80) 当前清单是 97 个 JS 文件。函数定义先于入口不等于已发生暂时性死区错误。优先显式传递生命周期、时钟、主题和可见性，避免所有模块都依赖一个庞大 ctx。共享目标过滤用例，区分 URL 层与只有页面能判断的 DOM 条件。SQLite 共用选择函数，但实时索引和全量统计应保留不同扫描范围。不要将 turn UUID 和允许 host 前缀的通用线程标识合并成一种正则。
- **角色先维护不变量。** 卸载与落位收口后再考虑分离物理推进和绘制。当前行走和小蟹已有 tick 去重，需先测同一 tick 重绘是否改变位置、速度、碰撞序列。暂不引入新打包器或全局事件总线。

## 五、复核方式与限制

在仓库根目录使用 Node 22。浏览器脚本依赖项目已使用的 playwright-core，以及 Chrome 或 Edge。两个诊断脚本各用独立临时目录，不会连接正在使用的 Codex 窗口。浏览器脚本复用当前提交的夹具，在临时副本中仅对直接舞台与 Vial 计数用例插入观测点，依赖该版本的源码结构。

```sh
npm test
node docs/review-0.3.0/probes.mjs
PRISM_BROWSER_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node docs/review-0.3.0/browser-probes.mjs
npm run test:gates
```

- Node v22.15.0。原单测在受限环境 117/118，允许进程时间查询后 118/118。诊断脚本打印实际结果，退出码为 0 只代表观测完成。
- Chrome 仅选跑 3 项原有回归及 5 项新增诊断，7/8 通过。直接舞台换角触发页面异常，当前脚本会非零退出。其余观测包括延迟播放和遮罩读数，须看输出，不能把绿色结果当成缺陷不存在。
- 未运行完整浏览器套件，未连接真实用户会话，未改动系统自启、执行升级或停止正在运行的服务。没有采集真实硬件功耗、显存、长时间媒体播放或多显示器切换轨迹。合成输入证明代码能走到相应分支，不说明在线发生概率。
