# 金豆行情（Gold Bean）

个人使用的 Chrome 金价监控扩展，以及为扩展提供统一行情数据的 Cloudflare Worker。

## 功能

- 关注京东金融浙商/民生积存金、Au99.99、伦敦现货黄金、纽约黄金和水贝黄金
- 展示门店黄金、银行投资金条与黄金回收参考价
- 弹窗每 10 秒、30 秒或 1 分钟刷新，关闭弹窗后每 30 秒后台检查
- 深浅色主题、自选排序、工具栏角标、走势对比、价差、到价与快速波动提醒
- 本地保留 30 个自然日的走势，最近 7 日按分钟采样，更早的数据按 15 分钟合并。云端采集已停用，D1 仅供读取已有的最近 7 日数据
- 伦敦金与 Au99.99、浙商/民生积存金正反向估算换算
- 记录浙商、民生和支付宝积存金交易，计算持仓、成本与收益
- 使用 Chrome Sync 同步设置、持仓和提醒
- 支持 JSON 数据导出、合并导入和覆盖恢复

## 项目结构

```text
.
├── src/                 # Cloudflare Worker
├── scripts/             # Worker 冒烟测试
└── gold-extension/      # Chrome 扩展（Manifest V3）
```

## 行情接口

生产地址：`https://gold-api.pixidou.com`

- `GET /v1/quotes`：聚合行情
- `GET /v1/quotes?refresh=1`：跳过 10 秒新鲜缓存
- `GET /v1/history?days=7`：读取公共行情历史，支持 1–7 天和可选 `quoteId`
- `GET /health`：健康检查

Worker 使用 10 秒边缘缓存，并保留 5 分钟最近一次完整结果；单个上游异常时会补入对应的最近成功行情，避免残缺结果覆盖完整缓存。美元兑人民币汇率由 60s 接口提供并单独缓存 15 分钟。

云端 Cron 历史采集、D1 写入和定时清理已移除，`triggers.crons` 显式设为空数组，部署时保持所有 Cron 关闭。已有 D1 数据保留，`/v1/history` 仍只返回最近 7 天的已有记录；停采后云端曲线会逐渐出现缺口，最终不再返回历史点。

插件继续每 30 秒后台请求行情，弹窗刷新间隔保持原设置，并使用同一份响应在浏览器本地记录趋势，不为本地记点额外发起行情请求。浏览器未运行期间不补采云端历史。

## 本地开发

### Cloudflare Worker

```bash
npm install
npm run check
npm run smoke
npm run dev
```

### Chrome 扩展

```bash
cd gold-extension
npm install
npm run check
npm run build
npm run smoke
```

构建完成后，在 `chrome://extensions/` 开启开发者模式，选择“加载已解压的扩展程序”，加载 `gold-extension/dist`。

## 数据与隐私

持仓、提醒和设置保存在浏览器本地，并可由 Chrome Sync 在已登录的 Chrome 设备间同步；D1 只保存与用户无关的公共行情历史，不保存个人数据。行情和测算结果仅供参考，请以实际交易报价为准。
