import sys
import os
from PyQt5.QtWidgets import QApplication, QMainWindow, QToolBar, QAction, QStackedWidget, QTableWidget, QListWidget, QTableWidgetItem, QListWidgetItem, QMessageBox, QFileDialog, QHeaderView, QTabWidget, QWidget, QVBoxLayout, QLabel, QTabBar
from PyQt5.QtCore import Qt, QSize, QTimer, QProcess, QThread, pyqtSignal, QObject
from items.Galgame import Galgame, GalgamesManager
from views import GameTabelView, GameIconView, GameDetailView
from tabs import GalManagerTabWidget
from utils import *
import json

DATA_PATH = "./data/galgames.json"
TOKEN_VNDB = "4u5o-yo4eo-68ygd-zbz6-jsuoc-dt7tz-eo6t"

class GalManager(QMainWindow):
    def __init__(self):
        # 导入游戏数据
        self.galgames = self.load_games_data()

        # 窗口基础设定
        super().__init__()
        self.setWindowTitle("GalManager_Made By Yosukana Imosaku")
        self.setGeometry(0, 0, 2000, 1500)

        # 工具栏
        view_toolbar = QToolBar("视图切换", self)
        self.addToolBar(view_toolbar)

        self.action_icon = QAction("图标视图", self)
        self.action_table = QAction("表格视图", self)
        self.action_load = QAction("导入游戏（临时占位）", self)
        view_toolbar.addAction(self.action_icon)
        view_toolbar.addAction(self.action_table)
        view_toolbar.addAction(self.action_load)

        # 标签页
        self.tab = GalManagerTabWidget()
        self.setCentralWidget(self.tab)
        
        self.main_widget = QWidget()
        self.main_layout = QVBoxLayout(self.main_widget)

        # 主视图区
        self.stack = QStackedWidget()
        self.main_layout.addWidget(self.stack)
        self.tab.addTab(self.main_widget, "主界面")
        self.tab.tabBar().setTabButton(0, QTabBar.RightSide, None)

        ## 表格视图
        self.table_view = GameTabelView(self.galgames)

        ## 图标视图
        self.icon_view = GameIconView(self.galgames)
        self.icon_view.game_double_clicked.connect(self.galgame_launcher)
        self.icon_view.game_right_clicked.connect(self.open_game_detail)

        ## 视图切换
        self.stack.addWidget(self.table_view)
        self.stack.addWidget(self.icon_view)
        self.stack.setCurrentWidget(self.icon_view)
        self.action_table.triggered.connect(lambda: self.stack.setCurrentWidget(self.table_view))
        self.action_icon.triggered.connect(lambda: self.stack.setCurrentWidget(self.icon_view))

        # 储存已启动的游戏进程
        self.running_game_processes = []

        # 功能：导入游戏
        self.action_load.triggered.connect(self.load_games_library_folder)

    def closeEvent(self, event):
        self.save_games_data()
        event.accept()
    
    def load_games_data(self, file_path=DATA_PATH):
        with open(file_path, "r", encoding="utf-8") as f:
            if os.stat(file_path).st_size == 0:
                return GalgamesManager()
            else:
                data = json.load(f) 
                return GalgamesManager().from_json(data)
                       
    def save_games_data(self, file_path=DATA_PATH):
        with open(file_path, "w", encoding="utf-8") as f:
            json.dump(self.galgames.to_json(), f, ensure_ascii=False, indent=2)

    def galgame_launcher(self,game):
        if game.is_exist():
            if game.is_exe():
                process = QProcess()
                self.running_game_processes.append(process)
                process.setProgram(game.get_path())
                process.setWorkingDirectory(os.path.dirname(game.get_path()))
                process.start()
            else:
                file_path, _ = QFileDialog.getOpenFileName(self, "第一次打开游戏，请手动选择游戏的启动程序", game.get_path(), "可执行文件 (*.exe)")
                if file_path:
                    game.set_path(file_path)
                    self.galgame_launcher(game)
        else:
            QMessageBox.critical(self, "路径错误", "未找到游戏对应路径下的文件或文件夹，请检查游戏路径是否有效。") 
                
    def load_games_library_folder(self):
        folder = QFileDialog.getExistingDirectory(self, "选择游戏库文件夹", "", QFileDialog.ShowDirsOnly | QFileDialog.DontResolveSymlinks)
        if folder:
            for entry in os.listdir(folder):
                full_path = os.path.join(folder, entry)
                for galgame in self.galgames:
                    if utils.is_same_or_parent(full_path, galgame.get_path()):
                        break
                else:
                    g = Galgame()
                    g.set_title("folder_name", entry)
                    g.set_path(full_path)
                    self.galgames.add(g)

    def open_game_detail(self, game):
        detail_widget = GameDetailView(game)

        self.tab.addTab(detail_widget, game.get_title())
        self.tab.setCurrentWidget(detail_widget)

if __name__ == "__main__":
    app = QApplication(sys.argv)
    window = GalManager()
    window.show()
    sys.exit(app.exec_())