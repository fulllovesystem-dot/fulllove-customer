# 爱满天下 · 妈妈入住簿 / FULL LOVE Mothers' Register

月子中心的妈妈入住、配套、服务、付款、厨房饮食单和外卖管理系统。
一个网页（`index.html`）+ Firebase（登入和资料库），放在 Netlify。

## 文件
- `index.html` — 整个 APP（中文 / English；厨房：中文 / Bahasa Melayu）
- `src/fb.js` — 连接 Firebase 的部分（登入、资料库、下载）
- `src/config.js` — Firebase 项目设定（公开用的，安全靠 `firestore.rules`）
- `fb.bundle.js` — 由 `src/` 打包出来的文件（改了 `src/` 要重新打包）
- `firestore.rules` — 资料库安全规则，改了要贴到 Firebase → Firestore Database → Rules → Publish
- `netlify.toml` — Netlify 设定（不用打包，直接放上网）

## 改了 src/ 之后
```
npm install
npm run build
```
然后把 `fb.bundle.js` 一起 commit。

## 第一次使用
1. 打开网站，建立第一个管理员（名字 + 至少 6 位密码）。
2. 管理员 →「👥 员工和密码」→ 下面「📥 导入旧 APP 的资料」，选 `fulllove_data.json`。
3. 在同一个窗口帮员工开账号（名字 + 至少 6 位密码 + 部门）。

## 资料放在哪里（Firestore）
`mothers`（妈妈）、`pkgver`（配套版本）、`packages`、`herbs`（药材仓库）、`plans`（每日药材）、
`takeaway`（外卖）、`settings`（收费、合作伙伴、组别、logo）、
`roster`（员工名单：名字、部门、有没有停用 — 登入页面要读，所以公开，没有密码）、`meta/setup`。

员工密码放在 Firebase Authentication，不在资料库里。员工忘记密码：管理员帮他「改密码」，
系统会换一个新的登入账号（名字不变），旧的自动停用。
