from PyQt5.QtCore import Qt, QAbstractTableModel, QVariant, QModelIndex, QAbstractListModel, QSize, pyqtSignal, QRect, QDate
from PyQt5.QtWidgets import QTableView, QVBoxLayout, QWidget, QListView, QHeaderView, QStyledItemDelegate, QStyleOptionViewItem, QStyle, QLabel, QHBoxLayout, QLineEdit, QDateEdit, QPushButton
from PyQt5.QtGui import QColor
from utils import *
from widgets import GalManagerDateEditer

class GameTabelViewModel(QAbstractTableModel):
    def __init__(self, galgames):
        super().__init__()
        self.games = galgames
        self.headers = ["游戏名", "位置", "状态"]

        self.editable_columns = [0]
        self.sortable_columns = [0]

        self.games.game_added.connect(self.on_game_changed)
        self.games.game_removed.connect(self.on_game_changed)
        self.games.game_updated.connect(self.on_game_changed)
        self.games.game_sorted.connect(self.on_game_changed)

    def rowCount(self, parent=None):
        return self.games.count()
    
    def columnCount(self, parent=None):
        return len(self.headers)
    
    def data(self, index, role=Qt.DisplayRole):
        if not index.isValid():
            return None
        
        row = index.row()
        col = index.column()
        game = self.games.get(row)

        if role == Qt.DisplayRole:
            if col == 0:
                return game.get_title()
            elif col == 1:
                return game.get_path()
            elif col == 2:
                return "已找到" if game.is_exist() else "未找到"
        return None
        
    def setData(self, index, value, role=Qt.EditRole):
        if role == Qt.EditRole:
            row = index.row()
            col = index.column()
            game = self.games.get(row)

            if col not in self.editable_columns:
                return False
            
            if col == 0:
                game.set_title("standard_name", value)
                
            return True
        
        return False

    def flags(self, index):
        flags = super().flags(index)

        if index.column() in self.editable_columns:
            return flags | Qt.ItemIsEditable
        return flags

    def headerData(self, section, orientation, role=Qt.DisplayRole):
        if role == Qt.DisplayRole:
            if orientation == Qt.Horizontal:
                return f"{self.headers[section]}"
            else:
                return f"{section + 1}"
        return None

    def on_game_changed(self, *args, **kuargs):
        self.layoutChanged.emit()

    def sort(self, column, order=Qt.AscendingOrder):
        if column not in self.sortable_columns:
            return
        self.games.sort(
            key=lambda game: self.get_column_value(game, column),
            reverse=(order != Qt.DescendingOrder)
        )
    
    def get_column_value(self, game, column):
        if column == 0:
            return game.get_title()
        
class GameTabelView(QTableView):
    def __init__(self, galgames):
        super().__init__()
        self.model = GameTabelViewModel(galgames)
        self.setModel(self.model)
        self.setSortingEnabled(True)
        self.horizontalHeader().setSectionResizeMode(QHeaderView.Stretch)

class GameIconViewModel(QAbstractListModel):
    def __init__(self, galgames):
        super().__init__()
        self.games = galgames

        self.games.game_added.connect(self.on_game_changed)
        self.games.game_removed.connect(self.on_game_changed)
        self.games.game_updated.connect(self.on_game_changed)
        self.games.game_sorted.connect(self.on_game_changed)

    def rowCount(self, parent=QModelIndex()):
        return self.games.count()
    
    def data(self, index, role=Qt.DisplayRole):
        if not index.isValid():
            return None
        
        game=self.get(index.row())

        if role == Qt.DisplayRole:
            return game.get_title()
        elif role == Qt.DecorationRole:
            return utils.get_icon_from_exe(game.get_path())
        elif role == Qt.UserRole:
            return game
        return None
    
    def get(self, row):
        return self.games.get(row)
    
    def on_game_changed(self, *args, **kuargs):
        self.layoutChanged.emit()

class GameIconDelegate(QStyledItemDelegate):
    def __init__(self, parent=None):
        super().__init__(parent)

    def sizeHint(self, option, index):
        return QSize(300, 450)

    def paint(self, painter, option, index):
        game = index.data(Qt.UserRole)
        if game:
            icon = index.data(Qt.DecorationRole)
            text = index.data(Qt.DisplayRole)
            rect = option.rect

            if option.state & QStyle.State_Selected:
                painter.fillRect(rect, QColor(100, 100, 255)) 

            # 计算图标和文字的显示区域
            icon_rect = QRect(rect.left() + 50, rect.top(), 200, 200)
            text_rect = QRect(rect.left(), rect.top() + 300, rect.width(), rect.height() - 400)

            pixmap = icon.pixmap(64, 64)  # 获取原图
            if not pixmap.isNull():
                scaled_pixmap = pixmap.scaled(300, 300, Qt.KeepAspectRatio, Qt.SmoothTransformation)
                painter.drawPixmap(icon_rect, scaled_pixmap)

            painter.drawText(text_rect, Qt.AlignCenter, text)

class GameIconView(QListView):
    game_double_clicked = pyqtSignal(object)
    game_right_clicked = pyqtSignal(object)

    def __init__(self, galgames):
        super().__init__()
        self.model = GameIconViewModel(galgames)

        self.setModel(self.model)

        self.setItemDelegate(GameIconDelegate(self))

        self.setViewMode(QListView.IconMode)
        self.setResizeMode(QListView.Adjust)
        self.setMovement(QListView.Static)
        self.setIconSize(QSize(300, 400))

        self.setLayoutMode(QListView.Batched)
        self.setGridSize(QSize(300, 450))
    
    def mouseDoubleClickEvent(self, event):
        index = self.indexAt(event.pos())
        game = self.model.data(index, role=Qt.UserRole)
        if event.button() == Qt.LeftButton and index.isValid() and game:
            self.game_double_clicked.emit(game)
        super().mouseDoubleClickEvent(event)

    def mousePressEvent(self, event):
        index = self.indexAt(event.pos())
        game = self.model.data(index, role=Qt.UserRole)
        if event.button() == Qt.RightButton and index.isValid() and game:
            self.game_right_clicked.emit(game)
        else:
            super().mousePressEvent(event)

class GameDetailView(QWidget):
    def __init__(self, game):
        super().__init__()
        self.game = game
        self.layout = QVBoxLayout()

        self.title_label = QLabel(f"游戏名：{self.game.get_title()}")
        self.vote_editor = QLineEdit()
        self.start_date_editor = GalManagerDateEditer(self.game.get_start_date())
        self.finish_date_editor = GalManagerDateEditer(self.game.get_finish_date())

        self.temp_row = QHBoxLayout()
        self.temp_button = QPushButton("临时功能：查询游戏（VNDB）")
        self.temp_button.clicked.connect(lambda: self.game.query_from_vndb())
        self.temp_row.addWidget(self.temp_button)
        self.layout.addLayout(self.temp_row)

        self.title_row = QHBoxLayout()
        self.title_row.addWidget(self.title_label)
        self.layout.addLayout(self.title_row)
        
        self.vote_row = QHBoxLayout()
        self.vote_row.addWidget(QLabel("用户评分："))
        self.vote_editor.setText(f"{self.game.get_str_vote()}")
        self.vote_editor.editingFinished.connect(lambda: self.game.set_vote(self.vote_editor.text()))
        self.vote_row.addWidget(self.vote_editor)
        self.layout.addLayout(self.vote_row)

        self.start_date_row = QHBoxLayout()
        self.start_date_row.addWidget(QLabel("开始日期："))
        self.start_date_editor.valueChanged.connect(self.game.set_start_date)
        self.start_date_row.addWidget(self.start_date_editor)
        self.layout.addLayout(self.start_date_row)

        self.finish_date_row = QHBoxLayout()
        self.finish_date_row.addWidget(QLabel("完成日期："))
        self.finish_date_editor.valueChanged.connect(self.game.set_finish_date)
        self.finish_date_row.addWidget(self.finish_date_editor)
        self.layout.addLayout(self.finish_date_row)

        self.setLayout(self.layout)

        self.game.data_changed.connect(self.refresh_ui)

    def refresh_ui(self, str):
        self.title_label.setText(f"游戏名：{self.game.get_title()}")

        self.vote_editor.blockSignals(True)
        self.vote_editor.setText(f"{self.game.get_str_vote()}")
        self.vote_editor.blockSignals(False)

        self.start_date_editor.blockSignals(True)
        self.start_date_editor.setValue(self.game.get_start_date())
        self.start_date_editor.blockSignals(False)
        
        self.finish_date_editor.blockSignals(True)
        self.finish_date_editor.setValue(self.game.get_finish_date())
        self.finish_date_editor.blockSignals(False)

        self.update()