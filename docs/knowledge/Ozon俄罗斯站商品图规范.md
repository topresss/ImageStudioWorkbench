# Ozon 俄罗斯站商品图工作台

核对日期：2026-10-31。

## 官方来源与核对边界

- 中文官方入口：https://docs.ozon.ru/global/zh/products/requirements/media/image-requirements/
- 原 docs 商品图地址已迁移至：https://global-help.ozon.com/products/requirements/media/image-requirements/
- 可读取的官方图片说明（发布于 2024-11-29）：https://seller.ozon.ru/media/boost/kak-sdelat-prodayushie-fotografii-tovara-dlya-marketplejsa/
- 可读取的官方 3:4 迁移说明（发布于 2024-12-27）：https://seller.ozon.ru/media/boost/glavnoe-o-perehode-na-foto-3-4-v-kartochkah-otvechaem-na-populyarnye-voprosy-prodavcov/

本次无法读取中文帮助正文，因此不声称已核验全部最新中文类目规则。工作台保留官方入口，使用可访问的官方来源建立保守生产基线，具体类目以卖家后台最新要求为准。

## 官方来源确认的基线（中文整理）

支持 JPEG/JPG/PNG/HEIC/WEBP，单张不超过 10 MB。服装、鞋、配饰最低 900×1200。原说明中的其他类目像素范围为 200×200 至 4320×7680。后发布的迁移说明建议准备 3:4 竖图，也明确旧方图不会仅因未替换被限制。本工作台统一按 3:4 制作，不能将此描述为所有方图都会被拒。

商品应真实清晰、完整呈现，准确反映颜色、形状、比例和交付内容。主图可用实物穿戴展示，信息图需避开平台徽标覆盖位置。不得以替代商品、草图或 3D 模型冒充真实商品。

## 工作台默认策略（并非平台强制模板）

默认 8 张独立文件：OZ01 主图、OZ02 场景、OZ03 单一卖点、OZ04 微距、OZ05 不同角度、OZ06 第二场景、OZ07 使用或包装清单、OZ08 尺寸。

主图采用不添加文字、水印和卖家标识的保守方案；附图使用简短正确的俄文。禁止价格、折扣、联系方式、外链、引导购买及未经证实的销量、排名和功效。所有尺寸、RU 码、材质与配件必须有输入事实支持；无尺寸时 OZ08 改为无数字的结构/穿戴说明，并在策划中提示补充实测。

生成档位：2K 为 1536×2048；4K 档位为 2448×3264，在现有图片 API 像素预算内保持精确 3:4。档位名称沿用应用设置，不承诺长边恰为 4096。

AI 策划共用现有策划 API 配置，生图共用现有图片 API 配置。支持 Chat Completions 和 Responses、风格板、逐张/批量生成、项目定稿与 ZIP 下载、历史恢复、失败重试与任务筛选。Ozon 任务来源为 ozon-listing，不与 Amazon/TikTok 混用。

页面“生成检查与规格”仅检查请求参数，并提示人工核对实际成片。它不会自动验证图中文字、视觉真实性、文件大小或 Ozon 审核结果。
