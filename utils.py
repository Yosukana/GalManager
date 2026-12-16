import os

import ctypes

from PyQt5.QtGui import QIcon
from PyQt5.QtWinExtras import QtWin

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
    
    @staticmethod
    def format_vote(value: str | int):
        if isinstance(value, int):
            if 0 <= value <= 100:
                return value
            else:
                return None

        if isinstance(value, str):
            try:
                float_val = float(value)
                if 0.0 <= float_val <= 10.0:
                    return int(round(float_val * 10))
                else:
                    return None
            except ValueError:
                return None
            
