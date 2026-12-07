# Wenku8参考、手机版与1.0开源计划

日期：2026-10-29。当前桌面版使用TypeScript、React、CodeMirror与Electron；Wenku8_Flutter使用Dart与Flutter，部分设备能力由原生代码提供。它们不是同一个框架。

## 此次研究到的内容

已查看 [Wenku8_Flutter仓库](https://github.com/mikufoxxx/Wenku8_Flutter) 的README、LICENSE、pubspec、阅读指南，以及独立阅读设置、单书排版、页面锚点相关源码。未安装其手机App实测；README中的源码能力与正式安装版可能不同。

它对文舟最有参考价值的是：

- 阅读配色与应用界面分开，调整阅读纸色不必改变整套软件。
- 全局阅读默认和单本书排版区分；先确保全局默认可用，再增加单本覆盖。
- 书籍原文、排版、进度、书签分开管理；重新排版时尽量保持文字位置。
- 复杂功能按需展开，阅读时减少常驻界面。
- 以后可研究双页、竖排、插图、注释与设备间续读；这些能力都需要独立验收。

本轮按文舟的React实现重新编写设置与定位逻辑，没有复制该项目的Dart代码、字体、图片或在线书源。它的README说明继承GPL v2或后续版本声明，Flutter组合版本按GPL v3分发；将来如复用具体代码，需逐文件确认许可与依赖，不能只依赖GitHub自动识别的一个许可标签。

参考：[阅读指南](https://github.com/mikufoxxx/Wenku8_Flutter/blob/master/docs/READER.md)、[阅读偏好](https://github.com/mikufoxxx/Wenku8_Flutter/blob/master/lib/reader_preferences.dart)、[单书排版](https://github.com/mikufoxxx/Wenku8_Flutter/blob/master/lib/reader_book_style.dart)。

## 手机版是否困难

可行，困难取决于目标。现有Electron应用不能直接导出Android或iOS安装包；Electron的官方目标是Windows、macOS和Linux。[Electron官方说明](https://www.electronjs.org/docs/latest/)

| 手机版范围 | 相对工作量 | 关键工作 |
| --- | --- | --- |
| 本地导入、阅读、目录、书签 | 中等 | 触控布局、文件选择、资源读取、位置恢复、手机实测 |
| 加上批注、资料与稳定写作 | 较高 | 输入法与选区、后台中断恢复、保存冲突、文件权限、软键盘避让 |
| 电脑与手机双向实时编辑 | 高 | 身份、版本、冲突处理、离线合并、加密与恢复策略 |

这里是基于当前代码结构的工程判断，不是已完成手机版的性能测试或工期承诺。

### 可以考虑的技术路线

1. **React界面＋Capacitor手机适配**：可复用部分TypeScript规则和界面，通过适配层替换Electron文件、对话框、密钥存储等能力。需要重新设计窄屏阅读和编辑，不是把桌面三栏缩小。适合先做小范围Android原型。[Capacitor官方说明](https://capacitorjs.com/docs)
2. **Flutter手机端**：为触控、翻页与设备能力重新设计手机界面，仍可沿用文舟的书籍ID、资料格式、出处与备份协议、兼容性测试样例。现有React界面和Node文件存储不能原样复用，需要独立实现和长期维护。

建议桌面1.0稳定后先做Android阅读版原型，实际比较长文滚动、批注选区、输入法和文件导入，再决定最终路线。手机第一版先支持导入、阅读、批注、备份和明确的文件交换；完整同步单独设计。iOS构建和实机测试还需要对应的Apple开发工具环境。[环境要求](https://capacitorjs.com/docs/getting-started/environment-setup)

## 为1.0开源准备什么

用户计划在1.0上传GitHub；本轮没有创建或发布远程仓库。

- 完成阅读与写作主流程，保存失败能保留稿件，升级与回退有备份。
- 形成可从干净目录构建的源码、锁定依赖、构建说明、安装包、更新记录和测试记录。
- README清楚说明已完成与暂不支持的功能；所有对外界面统一使用“AI Novel Writer”作为上游项目显示名称，保留实际来源链接、原作者声明和许可证。
- 发布内容只含程序和明确可分发的示例；个人小说、书库、API密钥、账号凭据和本机应用数据不进入公开仓库或安装包。
- 先定义手机也能沿用的数据格式和版本迁移，后续新增平台时更容易兼容。

AI Novel Writer是采用的上游应用工程，不是Flutter或Electron本身。简化界面上的产品名称不会改变代码的实际来源与许可；当前工程中的上游README、GPL和第三方声明继续保留。
