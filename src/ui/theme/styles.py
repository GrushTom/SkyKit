"""由 Token 生成全局 QSS。

整个项目**唯一**允许集中书写 QSS 的地方；组件只设置动态属性（variant/size/error 等），
页面不允许再调用 setStyleSheet。
"""

from __future__ import annotations

from string import Template

from .tokens import FONT_FAMILY, FONT_SIZE, RADIUS, SPACING

_QSS = Template(
    """
/* ---------- 基础 ---------- */
QWidget {
    color: ${foreground};
    font-family: $font_family;
    font-size: ${base_font}px;
    selection-background-color: ${ring};
    selection-color: ${primary_foreground};
}
QMainWindow, QDialog, QWidget#AppRoot, QWidget#Page {
    background: ${background};
}
QWidget#Transparent { background: transparent; }
QFrame#Card, QFrame#Panel {
    background: ${card};
    border: 1px solid ${border};
    border-radius: ${radius_lg}px;
}
QFrame#Toolbar {
    background: ${card};
    border: 1px solid ${border};
    border-radius: ${radius_lg}px;
}
QFrame#Separator { background: ${border}; border: none; }
QFrame#AppHeader {
    background: ${card};
    border: none;
    border-bottom: 1px solid ${border};
}
QLabel#AppLogo { border-radius: ${radius_sm}px; }
QFrame#Sidebar { background: transparent; border: none; }

/* ---------- 文本层级 ---------- */
QLabel { background: transparent; border: none; }
QLabel[role="title"] { font-size: ${xl_font}px; font-weight: 600; }
QLabel[role="subtitle"] { font-size: ${lg_font}px; font-weight: 600; }
QLabel[role="section"] { font-size: ${base_font}px; font-weight: 600; }
QLabel[role="muted"] { color: ${muted_foreground}; }
QLabel[role="caption"] { color: ${muted_foreground}; font-size: ${xs_font}px; }
QLabel[role="danger"] { color: ${destructive}; }
QLabel[role="success"] { color: ${success}; }

/* ---------- 按钮 ---------- */
QPushButton {
    background: ${secondary};
    color: ${secondary_foreground};
    border: 1px solid ${border};
    border-radius: ${radius_md}px;
    padding: 6px 14px;
    min-height: 18px;
    font-weight: 500;
}
QPushButton:hover { background: ${secondary_hover}; }
QPushButton:pressed { background: ${accent}; }
QPushButton:focus { border-color: ${ring}; outline: none; }
QPushButton:disabled {
    background: transparent;
    color: ${muted_foreground};
    border-color: ${border};
}
QPushButton[variant="default"] {
    background: ${primary};
    color: ${primary_foreground};
    border-color: ${primary};
}
QPushButton[variant="default"]:hover { background: ${primary_hover}; }
QPushButton[variant="default"]:pressed { background: ${primary_hover}; }
QPushButton[variant="destructive"]:disabled {
    background: ${muted};
    color: ${muted_foreground};
    border-color: ${muted};
}
QPushButton[variant="default"]:disabled {
    background: ${muted};
    color: ${muted_foreground};
    border-color: ${muted};
}
QPushButton[variant="outline"] { background: transparent; border-color: ${border_strong}; }
QPushButton[variant="outline"]:hover { background: ${secondary}; }
QPushButton[variant="ghost"] { background: transparent; border-color: transparent; }
QPushButton[variant="ghost"]:hover { background: ${secondary}; }
QPushButton[variant="destructive"] {
    background: ${destructive};
    color: ${destructive_foreground};
    border-color: ${destructive};
}
QPushButton[variant="destructive"]:hover { background: ${destructive_hover}; }
QPushButton[variant="link"] {
    background: transparent;
    border: none;
    color: ${ring};
    padding: 2px 4px;
    text-decoration: none;
}
QPushButton[btnSize="sm"] { padding: 3px 10px; font-size: ${sm_font}px; min-height: 14px; }
QPushButton[btnSize="lg"] { padding: 9px 20px; font-size: ${lg_font}px; min-height: 24px; }
QPushButton[role="icon"] { padding: 6px; }

/* ---------- 徽章 ---------- */
QLabel#Badge {
    background: ${secondary};
    color: ${secondary_foreground};
    border: 1px solid ${border};
    border-radius: 999px;
    padding: 1px 8px;
    font-size: ${xs_font}px;
}
QLabel#Badge[badgeVariant="outline"] { background: transparent; }
QLabel#Badge[badgeVariant="success"] {
    background: ${success};
    color: ${primary_foreground};
    border-color: ${success};
}
QLabel#Badge[badgeVariant="warning"] {
    background: ${warning};
    color: ${primary_foreground};
    border-color: ${warning};
}
QLabel#Badge[badgeVariant="destructive"] {
    background: ${destructive};
    color: ${destructive_foreground};
    border-color: ${destructive};
}

/* ---------- 浮层提示 ---------- */
QLabel[role="previewFallback"] {
    background: ${muted};
    color: ${muted_foreground};
    padding: 18px;
    font-size: ${base_font}px;
}
QLabel[role="previewNotice"] {
    background: ${popover};
    color: ${warning};
    border: 1px solid ${border_strong};
    border-radius: ${radius_sm}px;
    padding: 8px 10px;
    font-size: ${sm_font}px;
}
QFrame#Toast {
    background: ${popover};
    color: ${popover_foreground};
    border: 1px solid ${border};
    border-radius: ${radius_md}px;
    padding: 10px 14px;
}
QFrame#Toast[toastKind="success"] { border-color: ${success}; }
QFrame#Toast[toastKind="error"] { border-color: ${destructive}; }
QLabel#Tooltip {
    background: ${popover};
    color: ${popover_foreground};
    border: 1px solid ${border};
    border-radius: ${radius_sm}px;
    padding: 4px 8px;
    font-size: ${sm_font}px;
}

/* ---------- 输入类 ---------- */
QLineEdit, QPlainTextEdit, QTextEdit {
    background: ${input};
    color: ${input_foreground};
    border: 1px solid ${border};
    border-radius: ${radius_md}px;
    padding: 6px 10px;
}
QLineEdit:focus, QPlainTextEdit:focus, QTextEdit:focus { border-color: ${ring}; }
QLineEdit:disabled, QPlainTextEdit:disabled { color: ${muted_foreground}; background: ${muted}; }
QLineEdit[error="true"] { border-color: ${destructive}; }

QComboBox, QTimeEdit, QDateEdit, QDateTimeEdit, QDoubleSpinBox, QSpinBox {
    background: ${input};
    color: ${input_foreground};
    border: 1px solid ${border};
    border-radius: ${radius_md}px;
    padding: 5px 10px;
    min-height: 20px;
}
QComboBox:hover, QTimeEdit:hover, QDoubleSpinBox:hover { border-color: ${border_strong}; }
QComboBox:focus, QTimeEdit:focus, QDoubleSpinBox:focus, QSpinBox:focus { border-color: ${ring}; }
QComboBox:disabled, QTimeEdit:disabled, QDoubleSpinBox:disabled {
    color: ${muted_foreground};
    background: ${muted};
}
QComboBox::drop-down {
    border: none;
    width: 22px;
}
QComboBox QAbstractItemView {
    background: ${popover};
    color: ${popover_foreground};
    border: 1px solid ${border};
    border-radius: ${radius_md}px;
    padding: 4px;
    outline: none;
    selection-background-color: ${secondary};
    selection-color: ${foreground};
}
QTimeEdit::up-button, QTimeEdit::down-button,
QDoubleSpinBox::up-button, QDoubleSpinBox::down-button { width: 0px; border: none; }

/* ---------- 列表 / 日志 ---------- */
QListWidget {
    background: ${input};
    border: 1px solid ${border};
    border-radius: ${radius_md}px;
    padding: 4px;
    outline: none;
}
QListWidget::item { padding: 4px 6px; border-radius: ${radius_sm}px; }
QListWidget::item:hover { background: ${secondary}; }
QListWidget::item:selected { background: ${accent}; color: ${accent_foreground}; }

/* ---------- 选择类控件 ---------- */
QCheckBox, QRadioButton { spacing: 8px; background: transparent; }
QCheckBox::indicator, QRadioButton::indicator {
    width: 16px;
    height: 16px;
    border: 1px solid ${border_strong};
    background: ${input};
}
QCheckBox::indicator { border-radius: ${radius_sm}px; }
QRadioButton::indicator { border-radius: 8px; }
QCheckBox::indicator:hover, QRadioButton::indicator:hover { border-color: ${ring}; }
QCheckBox::indicator:checked {
    background: ${primary};
    border-color: ${primary};
}
QRadioButton::indicator:checked {
    background: ${background};
    border: 4px solid ${primary};
}
QCheckBox::indicator:disabled, QRadioButton::indicator:disabled { background: ${muted}; }

/* ---------- 滑块 ---------- */
QSlider::groove:horizontal {
    height: 4px;
    background: ${secondary};
    border-radius: 2px;
}
QSlider::sub-page:horizontal { background: ${primary}; border-radius: 2px; }
QSlider::handle:horizontal {
    width: 14px;
    height: 14px;
    margin: -6px 0;
    border-radius: 7px;
    background: ${primary};
    border: 2px solid ${background};
}
QSlider::handle:horizontal:hover { background: ${ring}; }
QSlider::groove:horizontal:disabled, QSlider::handle:horizontal:disabled { background: ${muted}; }

/* ---------- Tab ---------- */
QTabWidget::pane { border: none; background: transparent; }
QTabBar { background: transparent; qproperty-drawBase: 0; }
QTabBar::tab {
    background: transparent;
    color: ${muted_foreground};
    border: none;
    border-bottom: 2px solid transparent;
    padding: 7px 14px;
    margin-right: 4px;
    font-weight: 500;
}
QTabBar::tab:hover { color: ${foreground}; }
QTabBar::tab:selected {
    color: ${foreground};
    border-bottom: 2px solid ${primary};
}

/* ---------- 滚动区 ---------- */
QScrollArea { background: transparent; border: none; }
QScrollArea > QWidget > QWidget { background: transparent; }
QScrollBar:vertical { background: transparent; width: 10px; margin: 0; }
QScrollBar::handle:vertical {
    background: ${border_strong};
    border-radius: 5px;
    min-height: 24px;
}
QScrollBar::handle:vertical:hover { background: ${muted_foreground}; }
QScrollBar::add-line:vertical, QScrollBar::sub-line:vertical { height: 0; }
QScrollBar::add-page:vertical, QScrollBar::sub-page:vertical { background: transparent; }
QScrollBar:horizontal { background: transparent; height: 10px; margin: 0; }
QScrollBar::handle:horizontal {
    background: ${border_strong};
    border-radius: 5px;
    min-width: 24px;
}
QScrollBar::add-line:horizontal, QScrollBar::sub-line:horizontal { width: 0; }
QScrollBar::add-page:horizontal, QScrollBar::sub-page:horizontal { background: transparent; }

/* ---------- 进度 ---------- */
QProgressBar {
    background: ${secondary};
    border: none;
    border-radius: 3px;
    height: 6px;
    text-align: center;
    color: transparent;
}
QProgressBar::chunk { background: ${primary}; border-radius: 3px; }

/* ---------- 分隔条 / 菜单 / 提示 ---------- */
QSplitter::handle { background: transparent; }
QSplitter::handle:horizontal { width: 6px; }
QSplitter::handle:hover { background: ${border}; }
QMenuBar { background: ${background}; color: ${foreground}; border-bottom: 1px solid ${border}; }
QMenuBar::item { padding: 5px 10px; background: transparent; border-radius: ${radius_sm}px; }
QMenuBar::item:selected { background: ${secondary}; }
QMenu {
    background: ${popover};
    color: ${popover_foreground};
    border: 1px solid ${border};
    border-radius: ${radius_md}px;
    padding: 4px;
}
QMenu::item { padding: 6px 22px 6px 12px; border-radius: ${radius_sm}px; }
QMenu::item:selected { background: ${secondary}; }
QMenu::separator { height: 1px; background: ${border}; margin: 4px 8px; }
QToolTip {
    background: ${popover};
    color: ${popover_foreground};
    border: 1px solid ${border};
    border-radius: ${radius_sm}px;
    padding: 4px 8px;
}
QStatusBar { background: ${background}; color: ${muted_foreground}; border-top: 1px solid ${border}; }
QStatusBar QLabel { color: ${muted_foreground}; padding: 0 4px; }

/* ---------- 滚动区内的卡片阴影替代：细边框 ---------- */
QFrame#Card QFrame#Card { border-color: ${border}; }

/* ---------- 导入区 / 图片预览 / 图片调整画布 ---------- */
QFrame#DropArea {
    background: ${card};
    border: 1px dashed ${border};
    border-radius: ${radius_lg}px;
}
QFrame#DropArea[dragActive="true"] {
    border-color: ${primary};
    background: ${accent};
}
QLabel#ImagePreview {
    background: ${input};
    border: 1px solid ${border};
    border-radius: ${radius_md}px;
}
QGraphicsView#AspectCropView {
    background: ${input};
    border: 1px solid ${border};
    border-radius: ${radius_md}px;
}
"""
)


def build_stylesheet(tokens: dict[str, str]) -> str:
    """根据调色板生成完整 QSS。"""
    values = dict(tokens)
    values.update(
        {
            "font_family": FONT_FAMILY,
            "base_font": FONT_SIZE["base"],
            "sm_font": FONT_SIZE["sm"],
            "xs_font": FONT_SIZE["xs"],
            "lg_font": FONT_SIZE["lg"],
            "xl_font": FONT_SIZE["xl"],
            "radius_sm": RADIUS["sm"],
            "radius_md": RADIUS["md"],
            "radius_lg": RADIUS["lg"],
            "space_1": SPACING["1"],
            "space_2": SPACING["2"],
        }
    )
    return _QSS.substitute(values)
