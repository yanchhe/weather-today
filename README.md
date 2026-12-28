# dsh-weather-today

DeepSeek Harness（DSH）插件：在会话里新增一个「天气 / Weather」视图，显示所在城市今天的天气实况、逐小时趋势与日出日落。

![icon](icon.svg)

## 功能

- 当前天气：天气现象、气温、体感温度、湿度、风速、降水概率，今日最高 / 最低气温
- 逐小时趋势：未来一天的温度与降水概率
- 日出 / 日落时间
- 界面文案跟随 DSH 语言设置，支持中文 / English
- 每 10 分钟自动刷新，也可手动刷新；刷新失败时保留上次结果并给出提示
- 不需要任何 API Key

## 环境要求

- DeepSeek Harness `^0.3.0-rc.5`（在 `desktop` profile、DSH `0.3.0-rc.5` 上开发与验证）
- 能出站访问 Open-Meteo 和 IP 定位服务

## 安装

在已安装 `dsh` CLI 的终端里执行：

```powershell
dsh plugin --profile desktop add github:yanchhe/weather-today
```

`desktop` 是 DeepSeek Harness 桌面端使用的 profile；如果你用的是 Web 版，把 `--profile desktop` 换成 `--profile web`。也可以直接给 HTTPS 仓库地址：

```powershell
dsh plugin --profile desktop add https://github.com/yanchhe/weather-today
```

安装完成后重启 DeepSeek Harness，打开任意会话，在视图切换里选择「天气 / Weather」。

> 如果本机配置过 `url.git@github.com:.insteadof=https://github.com/` 之类的 Git URL 改写，安装前需要先临时覆盖 Git 配置，否则会走无法连接的 SSH。

## 使用

1. 打开一个会话。
2. 切换到「天气」视图。默认会根据公网 IP 猜测所在城市并显示今天的天气。
3. 点击右上角「刷新」可以立即更新；页面每 10 分钟也会自动刷新。

### 配置地点（可选）

默认按公网 IP 定位。也可以在 profile 的 `cordis.patch.yml` 里给 `weather-today` 行添加 `config`，固定显示某个地点：

```yaml
- id: weather-today
  config:
    location: 上海
```

或直接用经纬度（更精确，也不依赖 IP 定位）：

```yaml
- id: weather-today
  config:
    name: 上海
    latitude: 31.2304
    longitude: 121.4737
    timezone: Asia/Shanghai
```

字段说明：

| 字段 | 说明 |
| --- | --- |
| `location` | 地点名，经 Open-Meteo Geocoding 解析为坐标 |
| `latitude` / `longitude` | 纬度、经度；两者同时给出时优先于 `location` |
| `name` / `region` / `country` | 显示用名称，可选 |
| `timezone` | IANA 时区，默认 `auto` |

都不配置时依次尝试 ip-api.com、ipapi.co 按公网 IP 定位，都失败则回退到北京。修改配置后重启 DSH 生效。

## 数据来源与隐私

- 天气预报与地名解析：[Open-Meteo](https://open-meteo.com/)（无需 API Key）
- IP 定位：ip-api.com，失败时尝试 ipapi.co
- 浏览器端不直接请求第三方：Host 侧注册同源路由 `POST /api/weather-today/today`，Client 只调用这个路由，数据在 Host 侧缓存 10 分钟
- 没有手动配置地点时，你的公网 IP 会被发送到上述 IP 定位服务；如果不希望这样，请用 `location` 或经纬度固定地点

## 目录结构

```text
weather-today/
├─ index.js              Host 侧：地点解析、Open-Meteo 请求、/api/weather-today/today 路由
├─ client.js             Client 侧：会话里的「天气」视图（React，无外部依赖）
├─ cordis.patch.yml      bundle patch：插入 weather-today 行
├─ locale/               插件元信息的中英文文案
├─ icon.svg              插件图标
├─ package.json
└─ README.md
```

## 开发

纯 JavaScript ESM，无构建步骤、无第三方依赖。改完源码后重启 DSH（或重新安装）即可生效。

```powershell
# 本地开发时可以先用本地目录安装（本插件没有第三方依赖，link 方式可用）
dsh plugin --profile desktop add D:\path\to\weather-today
```

发布和分发给别人时请使用上面的 GitHub 仓库安装方式。

## License

[MIT](LICENSE)
