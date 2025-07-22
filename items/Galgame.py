import os
from PyQt5.QtCore import QObject, pyqtSignal, QDate
from utils import *

class Galgame(QObject):
    data_changed = pyqtSignal(str)

    def __init__(self):
        super().__init__()
        self._title = {"original_name": None,
                      "standard_name": None,
                      "simplified_name": None,
                      "folder_name": None}
        self._path = None
        self._image_path = None
        self._labels = None
        self._vote = None
        self._start_date = "unknown"
        self._finish_date = "unknown"
        self._finished_time = None
        self._played_time = None
        self._comment = None

    def to_dict(self):
        return {"title": self._title,
                "path": self._path,
                "image_path": self._image_path,
                "vote": self._vote,
                "start_date": utils.str_date(self._start_date),
                "finish_date": utils.str_date(self._finish_date),
                "finished_time": self._finished_time,
                "played_time": self._played_time,
                "comment": self._comment}
    
    def get_title(self):
        if self._title["standard_name"]:
            return self._title["standard_name"]
        else:
            return self._title["folder_name"]
            
    def set_title(self, title_type, content):
        if title_type in self._title.keys():
            self._title[title_type] = content
            self.data_changed.emit(title_type)
        else:
            raise KeyError
        
    def get_path(self):
        return self._path
    
    def set_path(self, path):
        self._path = path
        self.data_changed.emit("path")

    def get_image_path(self):
        return self._image_path
    
    def set_image_path(self, path):
        self._image_path = path
        self.data_changed.emit("image_path")

    def get_vote(self):
        return self._vote
    
    def get_str_vote(self):
        if self._vote:
            return f"{(self._vote/10):.1f}"
        else:
            return "/"

    def set_vote(self, vote):
        self._vote = utils.format_vote(vote)
        self.data_changed.emit("vote")

    def get_start_date(self):
        return self._start_date
    
    def set_start_date(self, date):
        try:
            self._start_date = utils.format_date(date)
            self.data_changed.emit("start_date")
        except:
            pass
    
    def get_finish_date(self):
        return self._finish_date

    def set_finish_date(self, date):
        try:
            self._finish_date = utils.format_date(date)
            self.data_changed.emit("finish_date")
        except:
            pass

    def get_finished_time(self):
        return self._finished_time
    
    def set_finished_time(self, finished_time):
        self.finished_time = finished_time
        self.data_changed.emit("finished_time")

    def get_played_time(self):
        return self._played_time
    
    def set_played_time(self, played_time):
        self._played_time = played_time
        self.data_changed.emit("played_time")

    def is_exist(self):
        return os.path.exists(self._path)

    def is_exe(self):
        return self._path.lower().endswith(".exe")
    
    @staticmethod
    def from_dict(data):
        g = Galgame()
        for title_type in data.get("title").keys():
            g.set_title(title_type, data.get("title").get(title_type))
        g.set_path(data.get("path"))
        g.set_image_path(data.get("image_path"))
        g.set_vote(data.get("vote"))
        g.set_start_date(data.get("start_date"))
        g.set_finish_date(data.get("finish_date"))
        return g
    
class GalgamesManager(QObject):
    game_added = pyqtSignal(Galgame)
    game_removed = pyqtSignal(int)
    game_updated = pyqtSignal(int, str)
    game_sorted = pyqtSignal()

    def __init__(self):
        super().__init__()
        self._games = []
    
    def __iter__(self):
        return iter(self._games)
    
    def add(self, game):
        self._games.append(game)
        game.data_changed.connect(lambda field, idx=len(self._games)-1: self.game_updated.emit(idx, field))
        self.game_added.emit(game)
    
    def remove(self, index):
        if 0 <= index < len(self._games):
            self._games.pop(index)
            self.game_removed.emit(index)
        else:
            raise IndexError
    
    def get(self, index):
        return self._games[index]
    
    def sort(self, key=None, reverse=None):
        self.game_sorted.emit()
        return self._games.sort(key=key, reverse=reverse)

    def count(self):
        return len(self._games)
    
    def to_json(self):
        return [g.to_dict() for g in self._games]
    
    @staticmethod
    def from_json(data):
        gals = GalgamesManager()
        for game in data:
            gals.add(Galgame.from_dict(game))
        return gals
    
