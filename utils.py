from PyQt5.QtGui import QIcon
from PyQt5.QtWinExtras import QtWin
import ctypes
import os

class utils():
    @staticmethod
    def get_icon_from_exe(exe_path):
            hicon = ctypes.windll.shell32.ExtractIconW(0, exe_path, 0)
            if hicon:
                pixmap = QtWin.fromHICON(hicon)
                ctypes.windll.user32.DestroyIcon(hicon)
                return QIcon(pixmap)
            else:
                return QIcon()

    @staticmethod
    def is_same_or_parent(path1: str, path2: str):
        abs_path1 = os.path.abspath(os.path.normpath(path1))
        abs_path2 = os.path.abspath(os.path.normpath(path2))
        return os.path.commonpath([abs_path1, abs_path2]) == abs_path1