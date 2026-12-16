from functools import partial
import os

from PyQt5.QtWidgets import *
from PyQt5.QtCore import *
from PyQt5.QtGui import QColor

from items.Galgame import GalgamesManager
from widgets import GalManagerGameImageDisplay, GalManagerDateEditer, GameStatusControl, GameCharacterInfoWidget, DeleteGameConfirmationDialog
from utils import utils

class GalgameManagerMainView(QStackedWidget):
    def __init__(self):
        super().__init__()
        self.table_view = GameTabelView()
        self.icon_view = GameIconView()

        self.addWidget(self.table_view)
        self.addWidget(self.icon_view)
        self.setCurrentWidget(self.icon_view)
    
    def refresh(self):
        print(1)
        self.table_view.model.layoutChanged.emit()
        self.icon_view.model.layoutChanged.emit()

class GameTabelView(QTableView):    
    def __init__(self):
        super().__init__()
        self.model = GameTabelViewModel()
        self.setModel(self.model)
        self.setSortingEnabled(True)
        self.horizontalHeader().setSectionResizeMode(QHeaderView.Stretch)

class GameTabelViewModel(QAbstractTableModel):
        def __init__(self):
            super().__init__()
            self.headers = ["游戏名", "用户别名", "评分", "开始日期"]

            self.editable_columns = [1]
            self.sortable_columns = [2, 3]

        def rowCount(self, parent=None):
            return GalgamesManager().count()
        
        def columnCount(self, parent=None):
            return len(self.headers)
        
        def data(self, index, role=Qt.DisplayRole):
            if not index.isValid():
                return None
            
            row = index.row()
            col = index.column()
            game = GalgamesManager().get(row)

            if role in (Qt.DisplayRole, Qt.EditRole):
                if col == 0:
                    return game.get_title()
                elif col == 1:
                    return game.title["simplified_name"]
                elif col == 2:
                    return game.get_str_vote()
                elif col == 3:
                    return game.start_date
            return None
            
        def setData(self, index, value, role=Qt.EditRole):
            if role == Qt.EditRole:
                row = index.row()
                col = index.column()
                game = GalgamesManager().get(row)

                if col not in self.editable_columns:
                    return False
                
                if col == 1:
                    game.title["simplified_name"] = value
                    self.dataChanged.emit(index, index, [role])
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

        def sort(self, column, order=Qt.AscendingOrder):
            def get_column_value(game, column):
                if column == 2:
                    return game.vote if game.vote else float("-inf")
                elif column == 3:
                    return game.start_date
            
            if column not in self.sortable_columns:
                return
            
            self.beginResetModel()
            GalgamesManager().games.sort(
                key=lambda game: get_column_value(game, column),
                reverse=(order != Qt.DescendingOrder)
            )
            self.endResetModel()

class GameIconView(QListView):
    open_game_detail = pyqtSignal(object)

    def __init__(self):
        super().__init__()
        self.model = GameIconViewModel()

        self.setModel(self.model)

        self.setItemDelegate(GameIconDelegate())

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
            game.launch(self)
        super().mouseDoubleClickEvent(event)

    def mousePressEvent(self, event):
        index = self.indexAt(event.pos())
        game = self.model.data(index, role=Qt.UserRole)

        if event.button() == Qt.RightButton and index.isValid() and game:
            self.show_context_menu(event, game)
        else:
            super().mousePressEvent(event)

    def show_context_menu(self, event, game):
        context_menu = QMenu(self)

        view_game_action = QAction("查看游戏详情", self)
        view_game_action.triggered.connect(lambda: self.open_game_detail.emit(game))
        context_menu.addAction(view_game_action)
        
        placeholder_action = QAction("删除游戏", self)
        placeholder_action.triggered.connect(lambda: self.delete_game_confirmation(game))
        context_menu.addAction(placeholder_action)

        # 显示菜单
        context_menu.exec_(event.globalPos())

    def delete_game_confirmation(self, game):
        dialog = DeleteGameConfirmationDialog(self, game)
        dialog.game_removed.connect(lambda: GalgamesManager().remove_game(game))
        dialog.game_removed.connect(self.model.on_game_changed)
        dialog.game_file_delete.connect(game.delete_file)
        dialog.exec_()

class GameIconViewModel(QAbstractListModel):
    def __init__(self):
        super().__init__()
        self.games = GalgamesManager()

    def rowCount(self, parent=QModelIndex()):
        return self.games.count()
    
    def data(self, index, role=Qt.DisplayRole):
        if not index.isValid():
            return None
        
        game=self.get(index.row())

        if role == Qt.DisplayRole:
            return game.get_title()
        elif role == Qt.DecorationRole:
            return utils.get_icon_from_exe(game.path)
        elif role == Qt.UserRole:
            return game
        return None
    
    def get(self, row):
        return self.games.get(row)
    
    def on_game_changed(self, *args, **kuargs):
        self.layoutChanged.emit()

class GameIconDelegate(QStyledItemDelegate):
        def __init__(self):
            super().__init__()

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

                icon_rect = QRect(rect.left() + 50, rect.top(), 200, 200)
                text_rect = QRect(rect.left(), rect.top() + 300, rect.width(), rect.height() - 400)

                pixmap = icon.pixmap(64, 64)
                if not pixmap.isNull():
                    scaled_pixmap = pixmap.scaled(300, 300, Qt.KeepAspectRatio, Qt.SmoothTransformation)
                    painter.drawPixmap(icon_rect, scaled_pixmap)

                painter.drawText(text_rect, Qt.AlignCenter, text)
    
class GameDetailView(QWidget):
    def __init__(self, game):
        super().__init__()
        self.game = game
        self.layout = QVBoxLayout()

        self.main_row = QHBoxLayout()

        self.image_display = GalManagerGameImageDisplay(self.game.get_image_path())
        self.main_row.addWidget(self.image_display)

        self.info_layout = QVBoxLayout()

        self.title_label = QLabel(f"<b>{self.game.get_title()}</b>")
        self.info_layout.addWidget(self.title_label)

        self.status_control = GameStatusControl(self.game)
        self.info_layout.addWidget(self.status_control)

        self.vote_row = QHBoxLayout()
        self.vote_row.addWidget(QLabel("用户评分："))
        self.vote_editor = QLineEdit()
        self.vote_editor.setText(f"{self.game.get_str_vote()}")
        self.vote_editor.editingFinished.connect(lambda: self.game.set_vote(self.vote_editor.text()))
        self.vote_row.addWidget(self.vote_editor)
        self.info_layout.addLayout(self.vote_row)

        self.rating_label = QLabel(f"评分（VNDB）：{round(self.game.vndb_rating/10, 2) if self.game.vndb_rating else '/'}")
        self.info_layout.addWidget(self.rating_label)

        self.start_date_row = QHBoxLayout()
        self.start_date_row.addWidget(QLabel("开始日期："))
        self.start_date_editor = GalManagerDateEditer(initial_value=self.game.start_date)
        self.start_date_editor.valueChanged.connect(self.game.set_start_date)
        self.start_date_row.addWidget(self.start_date_editor)
        self.info_layout.addLayout(self.start_date_row)

        self.finish_date_row = QHBoxLayout()
        self.finish_date_row.addWidget(QLabel("完成日期："))
        self.finish_date_editor = GalManagerDateEditer(initial_value=self.game.finish_date)
        self.finish_date_editor.valueChanged.connect(self.game.set_finish_date)
        self.finish_date_row.addWidget(self.finish_date_editor)
        self.info_layout.addLayout(self.finish_date_row)

        self.main_row.addLayout(self.info_layout)
        self.layout.addLayout(self.main_row)

        self.character_info = GameCharacterInfoWidget(self.game)
        self.layout.addWidget(self.character_info)

        self.temp_row = QHBoxLayout()

        self.temp_button1 = QPushButton("临时功能：VNDB_全部更新")
        self.temp_button1.clicked.connect(partial(self.game.update_data, parent=self, full_update=True))
        self.temp_row.addWidget(self.temp_button1)

        self.temp_button2 = QPushButton("临时功能：VNDB_部分更新")
        self.temp_button2.clicked.connect(partial(self.game.update_data, parent=self))
        self.temp_row.addWidget(self.temp_button2)

        self.layout.addLayout(self.temp_row)

        self.setLayout(self.layout)

    def refresh_ui(self, str=None):
        self.image_display.set_image_path(self.game.get_image_path())

        self.title_label.setText(f"游戏名：{self.game.get_title()}")

        self.status_control.update_ui()

        self.vote_editor.blockSignals(True)
        self.vote_editor.setText(f"{self.game.get_str_vote()}")
        self.vote_editor.blockSignals(False)

        self.rating_label.setText(f"评分（VNDB）：{round(self.game.vndb_rating/10, 2) if self.game.vndb_rating else "/"}")

        self.start_date_editor.blockSignals(True)
        self.start_date_editor.setValue(self.game.start_date)
        self.start_date_editor.blockSignals(False)
        
        self.finish_date_editor.blockSignals(True)
        self.finish_date_editor.setValue(self.game.finish_date)
        self.finish_date_editor.blockSignals(False)

        self.character_info.refresh()

        self.update()

if __name__ == "__main__":
    print("主要视图/模块")