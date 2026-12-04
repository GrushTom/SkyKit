"""表格组件（shadcn/ui Table）。

基于 ``QTableWidget`` 的轻量封装：无边框、无网格、整行选中、隐藏垂直表头、
列宽均分；无数据时在表体区域居中显示占位文案。表头 / 选中态颜色全部取自
:class:`ThemeManager` 的语义 token，不写任何样式表。
"""

from __future__ import annotations

from PySide6.QtCore import QEvent, QObject, Qt, Signal
from PySide6.QtGui import QColor, QFont, QPalette
from PySide6.QtWidgets import (
    QAbstractItemView,
    QFrame,
    QHeaderView,
    QLabel,
    QTableWidget,
    QTableWidgetItem,
    QVBoxLayout,
    QWidget,
)

from ui.theme import ThemeManager

#: 数据行高
ROW_HEIGHT = 32
#: 表头高度
HEADER_HEIGHT = 36


class Table(QFrame):
    """shadcn 风格表格。

    :param headers: 表头文字（至少一列）
    :param parent: 父控件

    用法::

        table = Table(["文件", "尺寸", "状态"])
        table.set_rows([["sky.png", "2048×1024", "就绪"]])
    """

    #: 选中行变化（-1 表示没有选中行）
    row_selected = Signal(int)

    def __init__(self, headers: list[str], parent: QWidget | None = None) -> None:
        super().__init__(parent)
        if not headers:
            raise ValueError("Table 至少需要一列表头")
        self.setObjectName("Card")
        self._headers = [str(header) for header in headers]
        self._empty_text = "暂无数据"

        theme = ThemeManager.instance()
        layout = QVBoxLayout(self)
        layout.setContentsMargins(theme.spacing(2), theme.spacing(2), theme.spacing(2), theme.spacing(2))
        layout.setSpacing(0)

        self._table = QTableWidget(0, len(self._headers), self)
        self._configure_table()
        layout.addWidget(self._table)

        # 空数据占位：挂在 viewport 上，覆盖表体但不遮挡表头
        self._empty = QLabel(self._empty_text, self._table.viewport())
        self._empty.setProperty("role", "muted")
        self._empty.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self._empty.setAttribute(Qt.WidgetAttribute.WA_TransparentForMouseEvents, True)
        self._empty.hide()
        self._table.viewport().installEventFilter(self)

        self._apply_palette()
        self._table.itemSelectionChanged.connect(self._on_selection_changed)
        ThemeManager.instance().theme_changed.connect(self._on_theme_changed)

    # ------------------------------------------------------------------ 数据
    def set_rows(self, rows: list[list[str]]) -> None:
        """整体替换数据（每行按表头列数取值，缺列补空）。"""
        table = self._table
        table.setUpdatesEnabled(False)
        try:
            table.clearContents()
            table.setRowCount(0)
            for values in rows:
                self._insert_row(values)
        finally:
            table.setUpdatesEnabled(True)
        self._sync_empty()

    def add_row(self, values: list[str]) -> int:
        """追加一行，返回新行号。"""
        row = self._insert_row(values)
        self._sync_empty()
        return row

    def clear_rows(self) -> None:
        """清空所有数据行（表头保留）。"""
        self._table.clearContents()
        self._table.setRowCount(0)
        self._sync_empty()

    def row_count(self) -> int:
        """当前数据行数。"""
        return self._table.rowCount()

    def selected_row(self) -> int:
        """当前选中行号；没有选中时返回 -1。"""
        rows = self._table.selectionModel().selectedRows()
        if rows:
            return rows[0].row()
        current = self._table.currentRow()
        if current >= 0 and self._table.selectionModel().hasSelection():
            return current
        return -1

    def set_empty_text(self, text: str) -> None:
        """设置无数据时的占位文案。"""
        self._empty_text = text
        self._empty.setText(text)
        self._sync_empty()

    def headers(self) -> list[str]:
        """表头文字副本。"""
        return list(self._headers)

    def table_widget(self) -> QTableWidget:
        """底层 QTableWidget（需要表格原生能力时使用）。"""
        return self._table

    # ------------------------------------------------------------------ 内部
    def _configure_table(self) -> None:
        theme = ThemeManager.instance()
        table = self._table
        table.setHorizontalHeaderLabels(self._headers)
        table.verticalHeader().setVisible(False)
        table.verticalHeader().setDefaultSectionSize(ROW_HEIGHT)
        table.verticalHeader().setMinimumSectionSize(ROW_HEIGHT)
        table.verticalHeader().setSectionResizeMode(QHeaderView.ResizeMode.Fixed)
        table.setShowGrid(False)
        table.setFrameShape(QFrame.Shape.NoFrame)
        table.setSelectionBehavior(QAbstractItemView.SelectionBehavior.SelectRows)
        table.setSelectionMode(QAbstractItemView.SelectionMode.SingleSelection)
        table.setEditTriggers(QAbstractItemView.EditTrigger.NoEditTriggers)
        table.setVerticalScrollMode(QAbstractItemView.ScrollMode.ScrollPerPixel)
        table.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
        table.setWordWrap(False)
        table.setAlternatingRowColors(False)
        table.setFocusPolicy(Qt.FocusPolicy.StrongFocus)

        header = table.horizontalHeader()
        header.setSectionResizeMode(QHeaderView.ResizeMode.Stretch)
        header.setDefaultAlignment(Qt.AlignmentFlag.AlignLeft | Qt.AlignmentFlag.AlignVCenter)
        header.setHighlightSections(False)
        header.setSectionsClickable(False)
        header.setFixedHeight(HEADER_HEIGHT)
        font = QFont(header.font())
        font.setPixelSize(theme.font_size("sm"))
        font.setWeight(QFont.Weight.Medium)
        header.setFont(font)

    def _insert_row(self, values: list[str]) -> int:
        table = self._table
        row = table.rowCount()
        table.insertRow(row)
        for column in range(len(self._headers)):
            text = ""
            if column < len(values) and values[column] is not None:
                text = str(values[column])
            item = QTableWidgetItem(text)
            item.setFlags(Qt.ItemFlag.ItemIsSelectable | Qt.ItemFlag.ItemIsEnabled)
            item.setTextAlignment(Qt.AlignmentFlag.AlignLeft | Qt.AlignmentFlag.AlignVCenter)
            item.setToolTip(text)
            table.setItem(row, column, item)
        table.setRowHeight(row, ROW_HEIGHT)
        return row

    def _apply_palette(self) -> None:
        """把主题 token 写进控件调色板（表格 / 表头没有全局 QSS 规则）。"""
        theme = ThemeManager.instance()
        transparent = QColor(0, 0, 0, 0)
        palette = QPalette()
        palette.setColor(QPalette.ColorRole.Base, transparent)
        palette.setColor(QPalette.ColorRole.AlternateBase, transparent)
        palette.setColor(QPalette.ColorRole.Window, transparent)
        palette.setColor(QPalette.ColorRole.Text, theme.qcolor("foreground"))
        palette.setColor(QPalette.ColorRole.WindowText, theme.qcolor("foreground"))
        palette.setColor(QPalette.ColorRole.Highlight, theme.qcolor("accent"))
        palette.setColor(QPalette.ColorRole.HighlightedText, theme.qcolor("accent_foreground"))
        self._table.setPalette(palette)
        self._table.viewport().setPalette(palette)
        self._table.viewport().setAutoFillBackground(False)

        header_palette = QPalette()
        header_palette.setColor(QPalette.ColorRole.Button, theme.qcolor("card"))
        header_palette.setColor(QPalette.ColorRole.ButtonText, theme.qcolor("muted_foreground"))
        header_palette.setColor(QPalette.ColorRole.Window, theme.qcolor("card"))
        header_palette.setColor(QPalette.ColorRole.WindowText, theme.qcolor("muted_foreground"))
        self._table.horizontalHeader().setPalette(header_palette)

    def _sync_empty(self) -> None:
        empty = self._table.rowCount() == 0
        self._empty.setText(self._empty_text)
        self._empty.setVisible(empty)
        if empty:
            self._empty.setGeometry(self._table.viewport().rect())
            self._empty.raise_()

    def _on_selection_changed(self) -> None:
        self.row_selected.emit(self.selected_row())

    def _on_theme_changed(self, _mode: str) -> None:
        self._apply_palette()
        self.update()

    # ------------------------------------------------------------------ 事件
    def eventFilter(self, watched: QObject, event: QEvent) -> bool:
        if watched is self._table.viewport() and event.type() == QEvent.Type.Resize:
            if self._empty.isVisible():
                self._empty.setGeometry(self._table.viewport().rect())
        return super().eventFilter(watched, event)


__all__ = ["Table", "ROW_HEIGHT", "HEADER_HEIGHT"]
