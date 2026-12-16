from PyQt5.QtWidgets import QMainWindow, QTabBar

from widgets import GalManagerToolBar, GalManagerTabWidget
from views import GalgameManagerMainView, GameDetailView
from items.Galgame import GalgamesManager
from items.Character import Characters

class GalManagerMainWindow(QMainWindow):
    def __init__(self):
        # 窗口基础设定
        super().__init__()
        self.setWindowTitle("GalManager_Made By Yosukana Imosaku")
        self.resize(2000, 1500)

        # 工具栏
        self.toolbar = GalManagerToolBar()
        self.addToolBar(self.toolbar)

        # 标签页
        self.tab = GalManagerTabWidget()
        self.setCentralWidget(self.tab)

        # 主视图区
        self.main_view = GalgameManagerMainView()
        self.tab.addTab(self.main_view, "主界面")
        self.tab.tabBar().setTabButton(0, QTabBar.RightSide, None)

        GalgamesManager().loaded_finish.connect(self.main_view.refresh)
        self.main_view.icon_view.open_game_detail.connect(self.open_game_detail)

        self.toolbar.import_action.triggered.connect(lambda: GalgamesManager().load_from_folder(self))

        # 视图切换
        self.toolbar.table_view_action.triggered.connect(lambda: self.main_view.setCurrentWidget(self.main_view.table_view))
        self.toolbar.icon_view_action.triggered.connect(lambda: self.main_view.setCurrentWidget(self.main_view.icon_view))


    def closeEvent(self, event):
        GalgamesManager().save_data()
        Characters().save_data()
        event.accept()

    def open_game_detail(self, game):
        detail_widget = GameDetailView(game)

        self.tab.addTab(detail_widget, game.get_title())
        self.tab.setCurrentWidget(detail_widget)

if __name__ == "__main__":
    print("应用主界面窗口")