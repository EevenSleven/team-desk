# TeamDesk

## 0.4.1 工作台横幅

吉良吉影主题横幅依照插画比例缩放。工作台的「新建需求」移至搜索框左侧。已完成 0.4.0 数据库升级的团队可直接覆盖安装此版。

## 0.4.0 主题与空间管理

已使用 0.3.0 的团队在项目的 SQL Editor 运行一次 `TeamDesk-0.4.0-升级.sql`。若仍是 0.2.x，先运行 `TeamDesk-0.3.0-升级.sql`。看到 Success 后，三位成员退出旧版，分别覆盖安装下方对应平台的软件。

在「设置 → 页面配色」选择八款日常配色或「吉良吉影 · 静谧杜王町」特别版。特别版使用随应用安装的角色插画、紫色细条纹与古金色点缀。选项按设备保存。角色与领带的设计参考[动画官方人物页](https://jojo-portal.com/anime/du/character/32/)和[官方领带资料](https://jojo-portal.com/goods/apparel/42/)。

点击「空间管理」直接打开主窗口页面，迷你窗口可点右上角双人图标。空间内每位成员均可在页首复制共享邀请码。新同事登录已验证邮箱，在「加入空间」粘贴即可成为普通成员。每个空间的码可供多人使用，生成后有效期为七天，过期后再查看即自动换码。所有者也可以继续用邮箱邀请。成员列表列在邀请码下方。

## 0.3.0 团队升级

现有 0.2.x 团队由一位管理员在 TeamDesk 项目的 SQL Editor 运行一次 `TeamDesk-0.3.0-升级.sql`。看到 Success 后，三人分别退出旧版，用本平台的 0.3.0 安装包覆盖安装，沿用原账号和空间。历史需求默认普通。全新项目直接运行 `TeamDesk-首次建库.sql`。

- 在主窗口「设置 → 页面配色」选择鼠尾草绿、海蓝或鸢尾紫。选择保存在当前设备，返回工作台立即生效。
- 右上角窗口按钮把清单停靠到当前屏幕右侧，再点一次恢复完整窗口并居中。迷你模式一列上下显示成员卡片，每张卡片内可滚动查看更多需求。完整窗口以相同卡片尺寸并排展示。
- 「待修改」表示需要返工，「待验收」表示等待确认交付，「已驳回」表示这次不再推进。「已完成」和「已驳回」可归档。
- 提出人可在新建或编辑需求时勾选「紧急需求」。指定处理人在清单标题旁看到缓慢闪动的红灯。系统开启减少动态效果时红灯常亮。改派后提醒转至新处理人，取消紧急、完成或驳回后熄灭。

## 0.2.2 注册与登录

注册表单标题为「注册 TeamDesk」，返回密码或验证码登录时显示「登录 TeamDesk」。本次升级无需执行 SQL。

注册时请重复输入密码。两次输入须完全一致，包含大小写和空格。登录密码、注册密码、确认密码默认隐藏，点击输入框右侧的眼睛可单独显示，再点一次隐藏。从 0.2.0 升级只需退出应用后安装新版，无需执行 SQL。仍使用 0.1.1 的团队请先按下节升级数据库。

## 从 0.1.1 升级至 0.2.0

在已有 TeamDesk 项目的 SQL Editor 中运行一次交付文件 `TeamDesk-0.2.0-升级.sql`，看到 Success 后，三位成员分别退出旧版，安装对应平台的 0.2.0 团队版。仅全新项目使用 `TeamDesk-首次建库.sql`。升级沿用原账号、空间与需求；所有既有需求保持空间内可见。

- 在「设置 → 我的显示名称」保存新名称。所有已加入及以后加入的空间都使用这个名称，原需求仍按同一账号分组，登录邮箱和指派关系保持原样。
- 新建需求时选择处理人，按需勾选「仅提出人和当前处理人可见」。已有需求由提出人修改可见范围。空间所有者只有在自己也是其中一人时才能看到私密需求。
- 处理人仍可更新进度。私密需求只能由提出人改派，原处理人同步后失去访问权；归档保留原可见范围。已被阅读的内容无法通过改派撤回。数据库对直接读取和修改、需求列表以及归档执行相同的可见性规则。

TeamDesk 是给小团队使用的简体中文桌面需求清单。成员打开同一个空间，就能按提出人查看需求、指派处理人、更新状态。桌面端使用 Tauri 2，界面使用 Vue 3、TypeScript 和 Pinia，团队数据由 Supabase Auth、PostgreSQL 和 Realtime 提供。

## 在这台 Mac 上试用

先从菜单栏退出已运行的 TeamDesk，打开 `TeamDesk-0.4.1-团队版-macOS-arm64.dmg`，把应用拖入 Applications 后启动。此版本适用于 Apple 芯片 Mac，采用本地临时签名，未做 Apple Developer ID 签名或公证。

通用体验版首次打开是「本机体验」，内含三位示例成员。项目预配版首次打开会显示团队登录页面。点「新建需求」，输入标题后保存。打开需求可以更改处理人、状态或描述。将状态设为「已完成」或「已驳回」后可归档，归档页可将其移回。重新打开程序会保留本机体验数据。体验数据与团队空间分别存储，连接项目时不会上传示例或本机记录。

「我的需求」包含我提出或分配给我的未归档需求。「已归档」列出空间内全部归档项。成员可以共同编辑需求，提出人及空间所有者可以删除需求。窗口内使用 ⌘N 或 Ctrl+N 新建。

## 两位 Windows 同事如何安装

两人都使用交付目录中的 `TeamDesk-0.4.1-团队版-Windows-x64-setup.exe`。此包面向 Windows 10/11 的 Intel 或 AMD 64 位电脑。在「设置 → 系统 → 系统信息」可查看系统类型。

1. 运行安装包，按向导完成当前用户安装，从开始菜单打开 TeamDesk。应用需要 Microsoft Edge WebView2 Runtime，若设备缺少它，安装器需要联网下载。此内测包未签名；受公司安装策略管理的设备请按现有软件审批流程安装。
2. 0.1.0 是通用体验版。准备开始共享时，请使用为同一项目预配的 0.4.0 团队版。
3. 验收时，你在 Mac 上新建一条「跨设备测试」，指派给第一位同事。两位同事应都能在「全部需求」看到它；第一位同事也能在「我的需求」看到它。由第二位同事更新状态，再在 Mac 上核对。

## 让同事加入

你只需配置一次。面向同事的团队版预装同一个项目的公开地址和客户端公钥。受邀成员打开应用，首次登录后自动进入空间；同一设备上会保存会话。

1. **新建项目。** 在 [Supabase 控制台](https://supabase.com/dashboard/new) 创建 TeamDesk 专用项目。数据库密码由管理员保管。在项目的 Connect / API Keys 面板取得 Project URL 和 publishable key（`sb_publishable_` 开头），用于制作团队版安装包。
2. **初始化数据库。** 在专用空项目的 SQL Editor 中运行随交付提供的 `TeamDesk-首次建库.sql` 一次。源码中对应的是 `supabase/migrations/` 下按文件名排序的五次迁移。若已运行 0.1.0 的迁移，按顺序执行尚未运行的迁移，从 `202612010002_email_entry.sql` 开始。Data API 应启用并暴露 `public`，保留 `teamdesk_private` 为私有。
3. **选定首次登录方式。** 如果团队已有发信服务，在 Supabase Auth 中启用 Email、自助注册、Confirm email 和自定义 SMTP；在 Magic Link 和 Confirm signup 两个邮件模板中加入 `<p>TeamDesk 登录验证码为 {{ .Token }}</p>`，保留原确认链接。邮件由 Supabase 投递，成员在桌面端输入验证码即可。默认 SMTP 的收件人限制见 [Supabase 官方说明](https://supabase.com/docs/guides/auth/auth-smtp)。
   
   **三人内测也可直接使用密码。** 如果还没有发信服务，在 Authentication → Users → Add user → Create new user 中，分别给三个已核对身份的邮箱创建账号并勾选 Auto Confirm User。为每个人设置不同的随机密码，分别私下交给本人。成员首次点「使用密码登录」即可，无需发信服务或邮件模板。正式开放邮箱自助注册时保留邮箱验证。
4. **预配安装包。** 项目维护者将公开地址和 publishable key 写入本项目的 `.env.local`（字段见 `.env.example`），再构建 Mac 和 Windows 安装包。预配版固定使用该项目，覆盖设备上曾经手动选择的连接。用于试用的通用版仍可在「设置 → 连接项目」连接。前端只使用公开值。若选择内测密码方案，设置 `VITE_TEAMDESK_LOGIN_METHOD=password`，团队版将直接显示邮箱和密码登录框。
5. **邀请两位同事。** 你在 Mac 登录、创建空间，在「空间管理」依次输入两个邮箱并点击「允许此邮箱加入」。把同一个团队版 Windows 安装包交给两位同事。各自用对应的邮箱在 7 天内登录，空间成员资格自动保存。以后启动时，只要登录仍有效就直接打开清单；换设备或退出账号后需重新登录。已经发出的旧版邀请码仍可在「加入空间」中使用。

## 数据与实时更新

- 所有成员可共享空间邀请码，所有者可额外邀请指定邮箱。成员可查看同一空间内的需求和成员。处理人通过复合外键限定在当前空间。提出人和所属空间在创建后固定。
- 权限由数据库 RLS、列级授权和受限函数执行。客户端禁止直接写成员表或读取邀请码表。共享码只保存在私有表中，由成员专用函数返回。旧的邮箱专属一次性码仍只保存摘要。
- 每次成员或需求变动会在同一事务内更新空间版本。客户端只订阅当前空间的版本变化，再读取经 RLS 过滤的完整快照。删除和归档也会触发刷新。该设计面向小团队清单。
- 应用在订阅成功、重新联网、窗口恢复焦点及每 30 秒重新读取数据。未连上订阅但仍能读取服务器时显示「定时同步中」。断网期间保留窗口内最近的数据并暂停写入。应用重新启动后需要联网加载团队数据。
- 编辑和删除都检查需求版本。若另一人先保存，界面保留编辑框并提示冲突。关闭后重新打开最新需求再修改。

## 桌面功能

| 操作 | 入口与行为 |
| --- | --- |
| 迷你窗口、置顶 | 右上角窗口按钮切换到当前屏幕右侧，再点恢复并居中。图钉独立控制置顶。 |
| 关闭与退出 | 关闭主窗口后，应用仍在 macOS 菜单栏或 Windows 托盘运行。通过图标菜单恢复窗口或退出。 |
| 全局呼出 | macOS 用 ⌘⇧Space，Windows 用 Ctrl+Shift+Space。注册失败时「设置」显示提示，可从托盘恢复。 |
| 开机启动 | 「设置 → 开机启动」控制当前用户的登录启动项。安装到固定位置后再启用。 |
| 通知 | 用户在「设置」开启并授予系统权限。当前空间其他成员新增需求或改变状态时发送通知。应用完全退出后停止订阅。Windows 请在安装版中验收。 |

托盘和系统通知依赖操作系统桌面环境。[Tauri 托盘文档](https://v2.tauri.app/learn/system-tray/) · [Tauri 通知文档](https://v2.tauri.app/plugin/notification/)

## 从源码运行

在本项目目录执行命令。前端建议 Node.js 24 LTS 和 npm。桌面构建需稳定版 Rust 和目标平台工具链。本次 Mac 构建使用 Node 26.10.0、Rust 1.100.1 和 Xcode Command Line Tools。Windows 需 MSVC Rust 工具链、Microsoft C++ Build Tools 的「使用 C++ 的桌面开发」工作负载和 WebView2。[Tauri 开发环境](https://v2.tauri.app/start/prerequisites/)

```sh
npm ci
npm run dev
```

浏览器访问 `http://127.0.0.1:1420`。桌面开发时先停止上述网页服务，再运行以下命令，它会自行启动前端。

```sh
npm run tauri -- dev
```

此交付所在 Mac 的 Rust 工具链安装在本次工作的 `work` 目录。如需在**这台机器的原项目目录**复用它，先在终端执行以下设置。常规 Rust 安装可直接使用系统 PATH。

```sh
export CARGO_HOME="$PWD/../../work/cargo"
export RUSTUP_HOME="$PWD/../../work/rustup"
export CARGO_TARGET_DIR="$PWD/../../work/native-target"
export PATH="$CARGO_HOME/bin:$PATH"
```

## 构建安装包

先运行 `npm ci`。构建会先进行 TypeScript 检查和前端生产构建。随项目提供 npm 与 Cargo 锁文件。

| 构建环境 | 命令 | 默认产物 |
| --- | --- | --- |
| macOS，当前 CPU 架构 | `npm run tauri -- build --bundles app,dmg` | `src-tauri/target/release/bundle/macos/`、`bundle/dmg/` |
| macOS，通用二进制 | 先执行 `rustup target add aarch64-apple-darwin x86_64-apple-darwin`，再执行 `npm run tauri -- build --target universal-apple-darwin --bundles app,dmg` | `src-tauri/target/universal-apple-darwin/release/bundle/` |
| Windows x64，PowerShell | `npm run tauri -- build --bundles nsis` | `src-tauri/target/release/bundle/nsis/*-setup.exe` |

设置了 `CARGO_TARGET_DIR` 时，产物根目录随该变量改变。另有手动触发的 `.github/workflows/desktop.yml`，供团队以后在 macOS 和 Windows 构建安装包。本次未推送或运行该工作流。对外分发所需的代码签名、公证或 Windows 签名由团队自行配置。

本次 Windows x64 安装包在 Mac 上使用 MinGW-w64 与 NSIS 交叉构建。若要在 Mac 上复现，可在已有 Node、Rust、Homebrew 和项目依赖的环境中执行以下命令。子终端使用项目内的默认构建目录，使资源路径与下方配置对应。

```sh
brew install mingw-w64 makensis
rustup target add x86_64-pc-windows-gnu
(
  unset CARGO_TARGET_DIR
  npm run tauri -- build --target x86_64-pc-windows-gnu --no-bundle &&
  npm run tauri -- bundle --target x86_64-pc-windows-gnu --config '{"bundle":{"targets":["nsis"],"useLocalToolsDir":true,"resources":{"target/x86_64-pc-windows-gnu/release/WebView2Loader.dll":"WebView2Loader.dll"},"windows":{"nsis":{"languages":["SimpChinese","English"]}}}}'
)
```

安装包位于 `src-tauri/target/x86_64-pc-windows-gnu/release/bundle/nsis/`。GNU 构建需将同版本的 `WebView2Loader.dll` 安装到主程序旁。构建细节参见 [Tauri Windows 安装包文档](https://v2.tauri.app/distribute/windows-installer/)。

## 测试与验收

| 本次验证 | 结果 |
| --- | --- |
| 业务与数据库，`npm test` | 涵盖缩放与多显示器坐标、紧急标记的修改权限及新状态的归档规则，以及改名、既有数据升级、私密需求的归档与改派、空间所有者权限。使用嵌入式 PostgreSQL（PGlite）执行真实迁移，以测试角色和 Auth 夹具验证权限、邀请、版本冲突及归档约束。 |
| 浏览器操作，`npm run test:ui` | 包含设置配色持久化、大小窗口清单尺寸、紧急灯及减少动态效果，以及注册密码确认与独立显隐、改名、私密指派、访问收回后的详情关闭及模拟登录。覆盖新增、编辑、跨标签页冲突、归档恢复、重开与删除、小窗口导航、连接校验；断网恢复使用模拟服务响应。需要本机 Chrome，端口 1420 需空闲。 |
| macOS arm64 | 前端生产构建、Rust Release 构建、本地签名校验通过。在这台 Mac 的独立原生窗口中连续切换两轮，实测右侧停靠和恢复居中均通过。 |
| Windows x64 | 已生成 NSIS 安装包。解包后逐字节核对了 x64 GUI 主程序和 WebView2 加载库，并确认包含卸载程序。Windows 真机安装、首次启动和系统集成功能待验收。 |

### 可选的完整本机 Supabase 联调

需 Docker 和 Supabase CLI。仅在独立的本机测试环境运行。配置使用标准开发端口，并仅为本机测试启用邮箱自动确认。

1. 在项目目录执行 `supabase start`。在全新的本机实例中确认迁移已加载。对已有的专用测试实例可用 `supabase migration up --local` 应用尚未运行的迁移。
2. 将本机实例的 publishable 或 anon key 设置为当前终端的 `TEAMDESK_LOCAL_KEY`，再运行 `npm run test:local-stack`。脚本固定访问 `127.0.0.1:54321`，创建三个一次性测试账号和一个测试空间，验证 Auth、邀请、空间隔离、真实 Realtime 事件和协作读写。账号与空间保留在该测试实例内。
3. 本次机器未安装 Docker，此项未执行。嵌入式数据库测试不覆盖 Auth 邮件、WebSocket 服务和实际网络。

### 团队验收

- 用两个已验证的邮箱在两台设备加入同一空间。A 新建并指派给 B，B 切到「我的需求」后应看到该项。B 改状态，A 应看到更新；B 归档后，双方归档页都能看到。
- 让 A 断网，B 修改需求；A 恢复网络后应显示新状态。第三个未加入空间的账号应看不到该空间或其内容。
- 在两种系统上分别实测迷你窗口、置顶、隐藏后从托盘恢复、全局快捷键、对方修改状态时的通知，以及注销系统再登录后的自启动。通知许可、快捷键占用和登录启动权限取决于实际设备。

本次没有使用团队线上项目。真实邮件送达、两台设备间的云同步和系统权限验收，需使用团队授权的 Supabase 配置及实际设备。
