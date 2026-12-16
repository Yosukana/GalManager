import os

from PyQt5.QtWidgets import *
from PyQt5.QtCore import *
from PyQt5.QtGui import *

from items.Character import Characters
from tasks import TaskController
from queries_vndb import UserListUpdate

class GalManagerToolBar(QToolBar):
    def __init__(self):
        super().__init__()
        self.setMovable(False)
        self.setIconSize(QSize(16, 16))
        self.setToolButtonStyle(Qt.ToolButtonTextUnderIcon)

        self._create_file_menu()
        self._create_view_menu()
        self._create_settings_menu()

        self.addSeparator()

    def _create_file_menu(self):
        file_menu = QMenu("文件", self)

        self.import_action = QAction("导入游戏", self)
        self.import_action.setIcon(self.style().standardIcon(QStyle.SP_DialogOpenButton))

        file_menu.addAction(self.import_action)

        file_button = self._create_menu_button("文件", file_menu)
        self.addWidget(file_button)

    def _create_view_menu(self):
        view_menu = QMenu("查看", self)

        self.icon_view_action = QAction("图标视图", self)
        self.icon_view_action.setCheckable(True)
        self.icon_view_action.setIcon(self.style().standardIcon(QStyle.SP_FileDialogListView))

        self.table_view_action = QAction("表格视图", self)
        self.table_view_action.setCheckable(True)
        self.table_view_action.setIcon(self.style().standardIcon(QStyle.SP_FileDialogDetailedView))

        self.view_group = QActionGroup(self)
        self.view_group.addAction(self.icon_view_action)
        self.view_group.addAction(self.table_view_action)
        self.icon_view_action.setChecked(True) 

        view_menu.addAction(self.icon_view_action)
        view_menu.addAction(self.table_view_action)
        view_menu.addSeparator()

        view_button = self._create_menu_button("查看", view_menu)
        self.addWidget(view_button)

    def _create_settings_menu(self):
        settings_menu = QMenu("设置", self)

        settings_button = self._create_menu_button("设置", settings_menu)
        self.addWidget(settings_button)

    def _create_menu_button(self, text, menu):
        button = QToolButton(self)
        button.setText(text)
        button.setMenu(menu)
        button.setPopupMode(QToolButton.InstantPopup)
        button.setStyleSheet("""
                             QToolButton {padding: 5px 10px;margin: 2px 1px;}
                             QToolButton::menu-indicator { image: none; }
                             QToolButton:hover {background-color: #e6f2ff;border-radius: 3px;}
        """)
        return button
    
class GalManagerTabWidget(QTabWidget):
    def __init__(self):
        super().__init__()
        self.setTabsClosable(True)
        self.tabCloseRequested.connect(self.close_tab)
        self.setDocumentMode(True)
    
    def close_tab(self, index):
        widget = self.widget(index)
        self.removeTab(index)
        widget.deleteLater()

class GalManagerDateEditer(QWidget):
    valueChanged = pyqtSignal(object)
    def __init__(self, parent=None, initial_value=None):
        super().__init__()

        layout = QHBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)

        self.line_edit = QLineEdit()
        self.line_edit.setPlaceholderText("yyyy-MM-dd")

        completer = QCompleter(["unknown", "TBA"])
        completer.setCaseSensitivity(Qt.CaseInsensitive)
        self.line_edit.setCompleter(completer)

        self.calendar_btn = QPushButton("📅")
        self.calendar_btn.setMaximumWidth(30)

        layout.addWidget(self.line_edit)
        layout.addWidget(self.calendar_btn)

        self._value = None
        self.setValue(QDate.fromString(initial_value, "yyyy-MM-dd") if initial_value else "unknown")

        self.calendar_btn.clicked.connect(self._show_calendar)
        self.line_edit.editingFinished.connect(self._validate_input)
    
    def setValue(self, value):
        if isinstance(value, QDate):
            self._value = value.toString("yyyy-MM-dd")
            self.line_edit.setText(value.toString("yyyy-MM-dd"))
        elif value in {"unknown", "TBA"}:
            self._value = value
            self.line_edit.setText(value)
        else:
            self._value = "unknown"
            self.line_edit.setText("unknown")
        self.valueChanged.emit(self._value)

    def value(self):
        return self._value
    
    def _validate_input(self):
        text = self.line_edit.text().strip().lower()
        
        if text in {"unknown", "tba"}:
            self.setValue(text)
            return
        
        date = QDate.fromString(text, "yyyy-MM-dd")
        if date.isValid():
            self.setValue(date)
        else:
            if isinstance(self._value, QDate):
                self.line_edit.setText(self._value.toString("yyyy-MM-dd"))
            else:
                self.line_edit.setText(self._value)

    def _show_calendar(self):
        dialog = QDialog(self)
        dialog.setWindowTitle("选择日期")
        layout = QVBoxLayout(dialog)
        
        calendar = QCalendarWidget()
        calendar.setGridVisible(True)
        
        if isinstance(self._value, QDate):
            calendar.setSelectedDate(self._value)
        
        button_box = QDialogButtonBox(
            QDialogButtonBox.Ok | QDialogButtonBox.Cancel
        )
        button_box.accepted.connect(dialog.accept)
        button_box.rejected.connect(dialog.reject)
        
        layout.addWidget(calendar)
        layout.addWidget(button_box)
        
        if dialog.exec_() == QDialog.Accepted:
            self.setValue(calendar.selectedDate())

class GalManagerGameImageDisplay(QWidget):
    def __init__(self, image_path=None, width=600, height=600):
        super().__init__()
        
        self.image_path = image_path
        self.width = width
        self.height = height
        self.image_label = QLabel(self)
        self.image_label.setAlignment(Qt.AlignCenter)
        
        if self.image_path:
            self.load_image(self.image_path)
        else:
            self.set_placeholder()

        layout = QVBoxLayout(self)
        layout.addWidget(self.image_label)
        self.setLayout(layout)
    
    def load_image(self, image_path):
        if image_path:
            image = QImage(image_path)
            if not image.isNull():
                pixmap = QPixmap(image_path)
                self.image_label.setPixmap(pixmap.scaled(self.width, self.height, Qt.KeepAspectRatio))
                return
        self.set_placeholder()
    
    def set_placeholder(self):
        self.image_label.setText("图片不可用")
        self.image_label.setPixmap(QPixmap())

    def set_image_path(self, image_path):
        self.image_path = image_path
        self.load_image(self.image_path)

class GameStatusControl(QWidget):
    def __init__(self, game):
        super().__init__()
        self.game = game
        self.init_ui()
        self.update_ui()
    
    def init_ui(self):
        main_layout = QHBoxLayout()
        self.status_label = QLabel(f"当前状态：{self.game.get_status()}")
        
        # 按钮配置表：按钮文本 + 目标状态值
        button_config = [
            ("☆", 0, self.toggle_wish),  # 特殊处理
            ("▶", 2, None),
            ("⏸", 4, None),
            ("■", 5, None),
            ("✓", 3, None)
        ]
        
        self.buttons = {}
        for text, status, handler in button_config:
            btn = QPushButton(text)
            if not handler:
                # 通用状态设置处理
                btn.clicked.connect(lambda _, s=status: self.set_status(s))
            else:
                btn.clicked.connect(handler)
            self.buttons[status] = btn
            main_layout.addWidget(btn)
        
        main_layout.insertWidget(0, self.status_label)
        self.setLayout(main_layout)
    
    def set_status(self, status):
        """通用状态设置方法"""

        if os.getenv("TOKEN_VNDB") and self.game.vndb_id:
            content = {}
            vndb_label_to_set = status - 1 if (2 <= status <= 5) else 5 if status == 1 else None
            if vndb_label_to_set:
                content["labels_set"] = [vndb_label_to_set] 
                    
            vndb_label_to_unset = self.game.labels[0] - 1 if (2 <= self.game.labels[0] <= 5) else 5 if self.game.labels[0] == 1 else None
            if vndb_label_to_unset:
                content["labels_unset"] = [vndb_label_to_unset] 

            task_controller = TaskController()
            task_controller.submit(UserListUpdate.update_entry(self.game.vndb_id, content, os.getenv("TOKEN_VNDB")))

        self.game.set_status(status)
        self.update_ui()
    
    def toggle_wish(self):
        """切换想玩状态"""
        new_status = 1 if self.game.labels[0] == 0 else 0
        self.set_status(new_status)
    
    def update_ui(self):
        """更新UI状态"""
        current_status = self.game.labels[0]
        self.status_label.setText(f"当前状态：{self.game.get_status()}")
        
        # 更新星星按钮
        star_btn = self.buttons.get(0)
        if star_btn:
            if current_status == 1:
                star_btn.setText("★")
                star_btn.setStyleSheet("color: #FFA500;")
            else:
                star_btn.setText("☆")
                star_btn.setStyleSheet("color: #888888;")
        
        # 设置按钮可见性
        self.buttons[0].setVisible(current_status in [0, 1]) 
        self.buttons[2].setVisible(current_status in [0, 1, 4, 5]) 
        self.buttons[4].setVisible(current_status == 2)  
        self.buttons[5].setVisible(current_status in [2, 4]) 
        self.buttons[3].setVisible(current_status == 2)

        
class GameCharacterInfoWidget(QWidget):
    def __init__(self, game, image_dir = "./data/images/"):
        super().__init__()
        self.game = game
        self.image_dir = image_dir

        self.layout = QVBoxLayout(self)
        self.title_label = QLabel("角色信息")
        self.layout.addWidget(self.title_label)

        self.character_container = QWidget()
        self.character_layout = QVBoxLayout(self.character_container)
        self.character_layout.setAlignment(Qt.AlignTop)
        
        scroll_area = QScrollArea()
        scroll_area.setWidgetResizable(True)
        scroll_area.setWidget(self.character_container)
        
        self.layout.addWidget(scroll_area)
        self.setLayout(self.layout)

        self.refresh()
    
    def refresh(self):
        while self.character_layout.count():
            child = self.character_layout.takeAt(0)
            if child.widget():
                child.widget().deleteLater()
        
        for character_id in self.game.characters:
            character = Characters().get_from_id(character_id)
            
            char_widget = QWidget()
            char_layout = QHBoxLayout(char_widget)
            
            char_image = QLabel()
            char_image.setFixedSize(100, 100)
            char_image.setAlignment(Qt.AlignCenter)
            
            pixmap = QPixmap(character.get_image_path())
            if pixmap.isNull():
                char_image.setStyleSheet("background-color: lightgray;")
                char_image.setText("No Image")
            else:
                char_image.setPixmap(pixmap.scaled(
                    100, 100, Qt.KeepAspectRatio, Qt.SmoothTransformation
                ))
            
            char_layout.addWidget(char_image)
            
            info_layout = QVBoxLayout()
            info_layout.addWidget(QLabel(f"<b>{character.get_name()}</b>"))
            
            sex_mapping = {"m": "男", "f": "女"}
            sex_text = sex_mapping.get(character.sex, "未知")
            info_layout.addWidget(QLabel(f"性别: {sex_text}"))
            
            cv_text = character.regions[self.game.vndb_id].get("cv", "未知")
            info_layout.addWidget(QLabel(f"CV: {cv_text}"))
            
            char_layout.addLayout(info_layout)
            char_layout.setContentsMargins(5, 5, 5, 5)
            
            separator = QFrame()
            separator.setFrameShape(QFrame.HLine)
            separator.setFrameShadow(QFrame.Sunken)
            
            self.character_layout.addWidget(char_widget)
            self.character_layout.addWidget(separator)
    
    def resizeEvent(self, event):
        self.refresh()
        super().resizeEvent(event)

class GameSelectionDialog(QDialog):
    game_selected = pyqtSignal(int)

    def __init__(self, games, parent=None):
        super().__init__(parent)
        self.setWindowTitle("查询到多条游戏结果，请选择正确的游戏数据")
        self.setMinimumSize(800, 500)
        
        self.games = games
        self.selected_id = None
        
        self.init_ui()
        self.populate_table()
    
    def init_ui(self):
        layout = QVBoxLayout()

        self.table = QTableWidget()
        self.table.setColumnCount(3)
        self.table.setHorizontalHeaderLabels(["标题", "评分", "选择"])
        self.table.horizontalHeader().setSectionResizeMode(0, QHeaderView.Stretch)
        self.table.setSelectionBehavior(QAbstractItemView.SelectRows)
        self.table.setEditTriggers(QAbstractItemView.NoEditTriggers)
        self.table.verticalHeader().setVisible(False)

        self.cancel_button = QPushButton("取消")
        self.cancel_button.clicked.connect(self.reject)

        layout.addWidget(self.table)
        layout.addWidget(self.cancel_button)
        self.setLayout(layout)
    
    def populate_table(self):
        self.table.setRowCount(len(self.games))

        for row, game in enumerate(self.games):
            standard_title = next((t["title"] for t in game["titles"] if t["lang"] == "zh-Hans"), next(t["title"] for t in game["titles"] if t["main"]))
            rating = f"{(game["rating"]/10):.2f}" if game["rating"] else "N/A"
            self.table.setItem(row, 0, QTableWidgetItem(standard_title))
            self.table.setItem(row, 1, QTableWidgetItem(rating))

            select_btn = QPushButton("选择")
            select_btn.setProperty("game_id", row)
            select_btn.clicked.connect(self.on_game_selected)
            self.table.setCellWidget(row, 2, select_btn)
    
    def on_game_selected(self):
        sender = self.sender()
        game_id = sender.property("game_id")
        
        if game_id != None:
            self.selected_id = game_id
            self.accept()
    
    def get_selected_game_data(self):
        return self.games[self.selected_id]

class DeleteGameConfirmationDialog(QMessageBox):
    game_removed = pyqtSignal()
    game_file_delete = pyqtSignal()
    def __init__(self, parent=None, game=None):
        super().__init__(parent)
        self.game = game
        self.parent = parent
        self.setIcon(QMessageBox.Question)
        self.setWindowTitle("确认删除")
        self.setText(f"是否删除游戏：{self.game.get_title()}？")

        # 添加自定义按钮
        self.delete_with_file_btn = self.addButton("删除源文件", QMessageBox.ActionRole)
        self.delete_keep_file_btn = self.addButton("删除但保留源文件", QMessageBox.ActionRole)
        self.cancel_btn = self.addButton("取消", QMessageBox.ActionRole)

        self.buttonClicked.connect(self.on_button_click)

    def on_button_click(self, button):
        if button == self.cancel_btn:
            return  # 取消操作
        elif button == self.delete_with_file_btn:
            # 关闭第一个对话框后再打开警告
            self.done(0)  # 关闭当前对话框
            self.confirm_delete_source_file()
        elif button == self.delete_keep_file_btn:
            self.delete_game_without_file()

    def confirm_delete_source_file(self):
        # 创建独立的警告对话框
        warning_dialog = QMessageBox(self.parent)
        warning_dialog.setIcon(QMessageBox.Warning)
        warning_dialog.setWindowTitle("警告")
        warning_dialog.setText("是否删除游戏源文件目录？此操作不可恢复！")
        
        # 正确将按钮添加到警告对话框
        confirm_delete_btn = warning_dialog.addButton("确定！", QMessageBox.ActionRole)
        confirm_cancel_btn = warning_dialog.addButton("点错了！", QMessageBox.ActionRole)
        
        
        # 显示警告对话框并获取结果
        warning_dialog.exec_()
        
        if warning_dialog.clickedButton() == confirm_delete_btn:
            # 执行删除源文件逻辑
            self.game_removed.emit()
            self.game_file_delete.emit()

    def delete_game_without_file(self):
        self.game_removed.emit()
            
if __name__ == "__main__":
    print("提供自定义的部分小组件")