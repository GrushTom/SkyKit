"""组件库展示页（Gallery）。

把 ``ui.components`` 里的全部 shadcn/ui 组件按区块平铺展示，用于开发期目测
样式、对比深浅主题、验证交互（Toast / Tooltip / 确认对话框）。
页面本身只使用组件 + 布局，**不写任何样式表**，颜色、圆角、间距全部来自主题系统。

用法::

    from ui.pages.gallery import build_gallery

    window = build_gallery()
"""

from __future__ import annotations

from PySide6.QtCore import Qt
from PySide6.QtWidgets import (
    QGridLayout,
    QHBoxLayout,
    QLabel,
    QScrollArea,
    QVBoxLayout,
    QWidget,
)

from ui.components import (
    Badge,
    Button,
    Card,
    Checkbox,
    Input,
    Progress,
    Select,
    Separator,
    Switch,
    Tabs,
)
from ui.components.dialog import ConfirmDialog
from ui.components.table import Table
from ui.components.toast import ToastManager
from ui.components.tooltip import attach as attach_tooltip
from ui.theme import ThemeManager

#: 按钮样式变体（与 button.py 保持一致）
BUTTON_VARIANTS: tuple[str, ...] = ("default", "secondary", "outline", "ghost", "destructive", "link")
#: 按钮尺寸
BUTTON_SIZES: tuple[str, ...] = ("sm", "md", "lg")
#: 徽章样式变体
BADGE_VARIANTS: tuple[str, ...] = ("default", "secondary", "outline", "success", "warning", "destructive")


# ---------------------------------------------------------------------------- 小工具
def _caption(text: str, role: str = "muted") -> QLabel:
    """生成说明文字标签。"""
    label = QLabel(text)
    label.setProperty("role", role)
    label.setWordWrap(True)
    return label


def _section(page: QWidget, title: str, description: str = "") -> tuple[Card, QVBoxLayout]:
    """创建一个带标题的展示区块，返回 (卡片, 内容布局)。"""
    card = Card(page, title=title, subtitle=description)
    layout = card.content_layout()
    return card, layout


def _hbox(widgets: list[QWidget], spacing: int = 8) -> QHBoxLayout:
    """把一组控件横向排开，并在末尾留出弹性空间。"""
    row = QHBoxLayout()
    row.setSpacing(spacing)
    for widget in widgets:
        row.addWidget(widget)
    row.addStretch(1)
    return row


def _toast_parent(page: QWidget) -> QWidget:
    """Toast 挂到顶层窗口，避免随滚动区域一起移动。"""
    window = page.window()
    return window if window is not None else page


# ---------------------------------------------------------------------------- 区块
def _buttons_section(page: QWidget, theme: ThemeManager) -> Card:
    """按钮：6 种变体 × 3 种尺寸，外加禁用态。"""
    card, layout = _section(
        page,
        "按钮 Button",
        "六种变体 × 三种尺寸，视觉全部由全局 QSS 的 variant / btnSize 属性驱动。",
    )
    grid = QGridLayout()
    grid.setHorizontalSpacing(theme.spacing(3))
    grid.setVerticalSpacing(theme.spacing(2))
    grid.setColumnStretch(0, 0)
    for column, size in enumerate(BUTTON_SIZES, start=1):
        header = _caption(f"size = {size}")
        header.setWordWrap(False)
        header.setAlignment(Qt.AlignmentFlag.AlignLeft | Qt.AlignmentFlag.AlignVCenter)
        grid.addWidget(header, 0, column)
    for row, variant in enumerate(BUTTON_VARIANTS, start=1):
        label = _caption(f"variant={variant}")
        label.setMinimumWidth(150)
        grid.addWidget(label, row, 0, Qt.AlignmentFlag.AlignVCenter)
        for column, size in enumerate(BUTTON_SIZES, start=1):
            button = Button(f"按钮 {size}", card, variant=variant, size=size)
            attach_tooltip(button, f"variant={variant}，size={size}", delay_ms=300)
            grid.addWidget(button, row, column, Qt.AlignmentFlag.AlignLeft | Qt.AlignmentFlag.AlignVCenter)
    disabled_row = len(BUTTON_VARIANTS) + 1
    grid.addWidget(_caption("禁用态"), disabled_row, 0, Qt.AlignmentFlag.AlignVCenter)
    for column, variant in enumerate(("default", "secondary", "destructive"), start=1):
        grid.addWidget(
            Button("不可用", card, variant=variant, size="md", disabled=True),
            disabled_row,
            column,
            Qt.AlignmentFlag.AlignLeft | Qt.AlignmentFlag.AlignVCenter,
        )
    layout.addLayout(grid)
    return card


def _cards_section(page: QWidget) -> Card:
    """卡片：标题 + 正文 + 操作按钮。"""
    card, layout = _section(page, "卡片 Card", "圆角细边框容器，内部可自由组合标题、正文与操作区。")
    row = QHBoxLayout()
    row.setSpacing(ThemeManager.instance().spacing(3))
    for index, title in enumerate(("基础卡片", "带说明的卡片", "可交互卡片"), start=1):
        item = Card(card, title=title)
        item.add(_caption(f"这是第 {index} 张卡片的说明文字，演示 QFrame#Card 的标题与正文排版。"))
        actions = QHBoxLayout()
        actions.setSpacing(8)
        actions.addWidget(Button("主操作", item, variant="default", size="sm"))
        actions.addWidget(Button("次要", item, variant="outline", size="sm"))
        actions.addStretch(1)
        item.add_layout(actions)
        row.addWidget(item, 1)
    layout.addLayout(row)
    return card


def _badges_section(page: QWidget) -> Card:
    """Badge + 分隔条。"""
    card, layout = _section(page, "徽章 Badge 与分隔线 Separator", "六种语义色徽章，以及水平分隔线。")
    layout.addLayout(_hbox([Badge(f"badge {variant}", card, variant=variant) for variant in BADGE_VARIANTS]))
    layout.addWidget(Separator(card))
    layout.addWidget(_caption("分隔线上方的徽章用于状态标记（就绪 / 警告 / 失败），颜色来自语义 token。"))
    return card


def _inputs_section(page: QWidget, theme: ThemeManager) -> Card:
    """输入框：正常 / 错误 / 禁用。"""
    card, layout = _section(page, "输入框 Input", "支持占位文字、错误态与禁用态。")
    row = QHBoxLayout()
    row.setSpacing(theme.spacing(3))

    normal = QVBoxLayout()
    normal.setSpacing(theme.spacing(1))
    normal.addWidget(_caption("正常"))
    normal.addWidget(Input(placeholder="请输入材质包名称", parent=card, tooltip="名称需唯一"))
    row.addLayout(normal, 1)

    error = QVBoxLayout()
    error.setSpacing(theme.spacing(1))
    error.addWidget(_caption("错误", role="danger"))
    error_input = Input("非法文件名 *", card, error=True)
    attach_tooltip(error_input, "名称不能包含 * ? / \\ 等字符", delay_ms=300)
    error.addWidget(error_input)
    row.addLayout(error, 1)

    disabled = QVBoxLayout()
    disabled.setSpacing(theme.spacing(1))
    disabled.addWidget(_caption("禁用"))
    disabled_input = Input("只读内容", card)
    disabled_input.setEnabled(False)
    disabled.addWidget(disabled_input)
    row.addLayout(disabled, 1)

    layout.addLayout(row)
    return card


def _selects_section(page: QWidget, theme: ThemeManager) -> Card:
    """下拉选择：正常 / 带占位 / 禁用。"""
    card, layout = _section(page, "下拉选择 Select", "选项支持「显示文本 / 值」二元组。")
    row = QHBoxLayout()
    row.setSpacing(theme.spacing(3))
    row.addWidget(
        Select(
            [("天空贴图", "sky"), ("云层贴图", "clouds"), ("太阳贴图", "sun")],
            card,
            tooltip="选择要预览的贴图类型",
        ),
        1,
    )
    row.addWidget(Select(["2048×1024", "1024×512", "512×512"], card), 1)
    disabled = Select([("不可用选项", "disabled")], card, disabled=True)
    row.addWidget(disabled, 1)
    layout.addLayout(row)
    layout.addWidget(_caption("第三个下拉框处于禁用态；悬停第一个可查看 Tooltip。"))
    return card


def _switches_section(page: QWidget, theme: ThemeManager) -> Card:
    """开关与复选框。"""
    card, layout = _section(page, "开关 Switch 与复选框 Checkbox", "自绘控件，颜色随主题实时刷新。")
    row = QHBoxLayout()
    row.setSpacing(theme.spacing(4))
    row.addWidget(Switch("启用云端同步", card, checked=True))
    row.addWidget(Switch("实验性渲染", card, size="sm"))
    row.addWidget(Checkbox("导出前自动备份", card, checked=True))
    row.addWidget(Checkbox("禁用选项", card, disabled=True))
    row.addStretch(1)
    layout.addLayout(row)
    return card


def _tabs_section(page: QWidget, theme: ThemeManager) -> Card:
    """标签页。"""
    card, layout = _section(page, "标签页 Tabs", "下划线选中态的两个页签。")
    tabs = Tabs(card)
    tabs.setMinimumHeight(180)

    first = QWidget()
    first_layout = QVBoxLayout(first)
    first_layout.setContentsMargins(theme.spacing(3), theme.spacing(3), theme.spacing(3), theme.spacing(3))
    first_layout.setSpacing(theme.spacing(2))
    first_layout.addWidget(_caption("第一个页签：展示按钮组合。"))
    first_layout.addLayout(_hbox([Button("默认", first, variant="default"), Button("描边", first, variant="outline"), Button("幽灵", first, variant="ghost")]))
    first_layout.addStretch(1)

    second = QWidget()
    second_layout = QVBoxLayout(second)
    second_layout.setContentsMargins(theme.spacing(3), theme.spacing(3), theme.spacing(3), theme.spacing(3))
    second_layout.setSpacing(theme.spacing(2))
    second_layout.addWidget(_caption("第二个页签：输入框 + 开关。"))
    second_layout.addWidget(Input(placeholder="在这里输入…", parent=second))
    second_layout.addWidget(Switch("在页签内启用", second, checked=True))
    second_layout.addStretch(1)

    tabs.add_tab(first, "基础")
    tabs.add_tab(second, "表单")
    layout.addWidget(tabs)
    return card


def _progress_section(page: QWidget, theme: ThemeManager) -> Card:
    """进度条 + 分隔线。"""
    card, layout = _section(page, "进度条 Progress", "细高进度条，点击按钮推进数值。")
    progress = Progress(card, value=36, maximum=100)
    label = _caption("当前进度：36%")
    advance = Button("推进 12%", card, variant="outline", size="sm")

    def on_advance() -> None:
        value = progress.value() + 12
        progress.set_progress(value)
        label.setText(f"当前进度：{progress.value()}%")

    advance.clicked.connect(on_advance)
    layout.addWidget(progress)
    layout.addLayout(_hbox([label, advance]))
    layout.addWidget(Separator(card))
    layout.addWidget(_caption("进度条上方一行同时演示了「说明文字 + 操作按钮」的常见组合。"))
    return card


def _table_section(page: QWidget, theme: ThemeManager) -> Card:
    """表格：追加 / 清空 / 恢复示例数据。"""
    card, layout = _section(page, "表格 Table", "无边框表格，整行选中，无数据时显示空状态。")
    table = Table(["材质", "尺寸", "状态"], card)
    sample_rows: list[list[str]] = [
        ["sky.png", "2048×1024", "就绪"],
        ["clouds.png", "2048×1024", "就绪"],
        ["sunset.png", "1024×512", "处理中"],
        ["water.png", "512×512", "失败"],
    ]
    table.set_rows(sample_rows)
    extra_rows: list[list[str]] = [
        ["night.png", "1024×1024", "就绪"],
        ["stars.png", "512×512", "就绪"],
    ]

    def add_row() -> None:
        row = extra_rows.pop(0) if extra_rows else ["new.png", "1024×512", "就绪"]
        table.add_row(row)
        extra_rows.append(row)

    add_button = Button("追加一行", card, variant="outline", size="sm")
    clear_button = Button("清空", card, variant="ghost", size="sm")
    reset_button = Button("恢复示例", card, variant="ghost", size="sm")
    add_button.clicked.connect(add_row)
    clear_button.clicked.connect(table.clear_rows)
    reset_button.clicked.connect(lambda: table.set_rows(sample_rows))

    layout.addWidget(table)
    layout.addLayout(_hbox([add_button, clear_button, reset_button]))
    layout.addWidget(_caption("表格高度固定，数据较多时内部滚动；清空后可看到 role=muted 的空状态文案。"))
    return card


def _feedback_section(page: QWidget, theme: ThemeManager) -> Card:
    """反馈类组件：Toast、Tooltip、确认对话框。"""
    card, layout = _section(page, "反馈 Toast / Tooltip / Dialog", "浮层提示与模态确认框，点击按钮触发。")

    toast_buttons = QHBoxLayout()
    toast_buttons.setSpacing(theme.spacing(2))
    for text, kind in (("默认提示", "default"), ("成功提示", "success"), ("错误提示", "error")):
        button = Button(text, card, variant="outline", size="sm")
        button.clicked.connect(
            lambda _checked=False, message=text, toast_kind=kind: ToastManager.show_message(
                _toast_parent(page),
                f"{message}：材质包已保存到输出目录。",
                kind=toast_kind,
            )
        )
        toast_buttons.addWidget(button)
    toast_buttons.addStretch(1)
    layout.addLayout(toast_buttons)

    tooltip_row = QHBoxLayout()
    tooltip_row.setSpacing(theme.spacing(2))
    hover_button = Button("悬停查看 Tooltip", card, variant="secondary", size="sm")
    attach_tooltip(hover_button, "延迟 400ms 后出现，离开控件立即消失。", delay_ms=400)
    tooltip_row.addWidget(hover_button)
    tooltip_row.addWidget(_caption("Tooltip 不占据布局空间，跟随控件定位。"))
    tooltip_row.addStretch(1)
    layout.addLayout(tooltip_row)

    dialog_row = QHBoxLayout()
    dialog_row.setSpacing(theme.spacing(2))

    def ask_simple() -> None:
        accepted = ConfirmDialog.ask(
            _toast_parent(page),
            "保存更改？",
            "当前编辑内容将写入材质包工程文件。",
            confirm_text="保存",
        )
        ToastManager.show_message(
            _toast_parent(page),
            "已保存" if accepted else "已取消保存",
            kind="success" if accepted else "default",
        )

    def ask_destructive() -> None:
        accepted = ConfirmDialog.ask(
            _toast_parent(page),
            "删除材质包？",
            "删除后无法恢复，请确认操作。",
            confirm_text="删除",
            destructive=True,
        )
        if accepted:
            ToastManager.show_message(_toast_parent(page), "材质包已删除", kind="error")

    simple_button = Button("打开确认对话框", card, variant="secondary", size="sm")
    simple_button.clicked.connect(ask_simple)
    destructive_button = Button("删除材质包", card, variant="destructive", size="sm")
    destructive_button.clicked.connect(ask_destructive)
    dialog_row.addWidget(simple_button)
    dialog_row.addWidget(destructive_button)
    dialog_row.addStretch(1)
    layout.addLayout(dialog_row)
    return card


# ---------------------------------------------------------------------------- 入口
def build_gallery(parent: QWidget | None = None) -> QWidget:
    """构建组件库展示页，返回可滚动页面控件。"""
    theme = ThemeManager.instance()

    scroll = QScrollArea(parent)
    scroll.setWidgetResizable(True)
    scroll.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
    scroll.setFrameShape(QScrollArea.Shape.NoFrame)

    page = QWidget()
    page.setObjectName("Page")
    root = QVBoxLayout(page)
    root.setContentsMargins(theme.spacing(6), theme.spacing(6), theme.spacing(6), theme.spacing(6))
    root.setSpacing(theme.spacing(5))

    # ---------- 页头：标题 + 主题切换 ----------
    header = QHBoxLayout()
    header.setSpacing(theme.spacing(3))
    title = QLabel("组件库 Gallery")
    title.setProperty("role", "title")
    header.addWidget(title)
    subtitle = QLabel("shadcn/ui 风格 · 全部组件与状态")
    subtitle.setProperty("role", "muted")
    subtitle.setWordWrap(False)
    header.addWidget(subtitle)

    theme_button = Button("切换主题", page, variant="outline", size="md")

    def sync_theme_button() -> None:
        if theme.resolved_mode() == "dark":
            theme_button.setText("切换到浅色")
            theme_button.set_icon_name("sun")
            theme_button.setToolTip("当前为深色主题")
        else:
            theme_button.setText("切换到深色")
            theme_button.set_icon_name("moon")
            theme_button.setToolTip("当前为浅色主题")

    def toggle_theme() -> None:
        theme.toggle()
        sync_theme_button()

    theme_button.clicked.connect(toggle_theme)
    theme_button.setToolTip("深色 / 浅色主题切换")
    theme.theme_changed.connect(lambda _mode: sync_theme_button())
    sync_theme_button()

    header.addStretch(1)
    header.addWidget(theme_button)
    root.addLayout(header)

    # ---------- 各组件区块 ----------
    root.addWidget(_buttons_section(page, theme))
    root.addWidget(_cards_section(page))
    root.addWidget(_badges_section(page))
    root.addWidget(_inputs_section(page, theme))
    root.addWidget(_selects_section(page, theme))
    root.addWidget(_switches_section(page, theme))
    root.addWidget(_tabs_section(page, theme))
    root.addWidget(_progress_section(page, theme))
    root.addWidget(_table_section(page, theme))
    root.addWidget(_feedback_section(page, theme))
    root.addStretch(1)

    scroll.setWidget(page)
    return scroll


__all__ = ["build_gallery", "BUTTON_VARIANTS", "BUTTON_SIZES", "BADGE_VARIANTS"]
