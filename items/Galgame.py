import os
import json
import requests
import shutil
from functools import partial

from PyQt5.QtWidgets import *
from PyQt5.QtCore import *

from utils import utils
from queries_vndb import VNQuery, CharacterQuery, UserListQuery
from tasks import TaskController
from widgets import GameSelectionDialog
from .Character import Character, Characters

class Galgame:
    def __init__(self):
        self.is_updating = False

        self.data_fields = {"title", "path", "labels", "vote", "start_date", "finish_date", "finished_time",
                            "played_time", "comment", "vndb_id", "vndb_rating", "characters"}

        self.title = {"original_name": None,
                      "standard_name": None,
                      "simplified_name": None,
                      "folder_name": None}
        self.path = None
        self.labels = [0] # 0: 未知
        self.vote = None
        self.start_date = "unknown" # "unknown" | "TBA" | "YYYY-MM-DD"
        self.finish_date = "unknown"
        self.finished_time = None
        self.played_time = None
        self.comment = None

        self.vndb_id = None
        self.vndb_rating = None

        self.characters = []

    @classmethod
    def from_json(cls, data: dict):
        g = Galgame()
        for key, value in data.items():
            if hasattr(g, key):
                setattr(g, key, value)
            else:
                raise ValueError(f"Invalid field: {key}")
        return g
    
    def to_json(self):
        return {key: value for key, value in self.__dict__.items() if key in self.data_fields}
    
    def get_title(self):
        if self.title["standard_name"]:
            return self.title["standard_name"]
        elif self.title["original_name"]:
            return self.title["original_name"]
        else:
            return self.title["folder_name"]
            
    def is_exist(self):
        return os.path.exists(self.path)

    def is_exe(self):
        return self.path.lower().endswith(".exe")
    
    def get_label(self):
        return list(map(lambda label_id: GalgamesManager().total_labels[label_id], self.labels))
    
    def get_status(self):
        return GalgamesManager().total_labels[self.labels[0]]

    def add_label(self, label: str):
        """安全添加一个名为label: str的label"""
        galgames = GalgamesManager()
        if label in galgames.total_labels:
            label_id = galgames.total_labels.index(label)
            if label_id not in self.labels:
                self.labels.append(label_id)
        else:
            self.labels.append(len(galgames.total_labels))
            galgames.total_labels.append(label)
            
    def delete_label(self, label_id: int):
        """删除自己的labels中id为label_id的label"""
        if label_id in self.labels:
            self.labels.remove(label_id)
    
    def set_status(self,status: int):
        self.labels[0] = status
    
    def get_str_vote(self):
        if self.vote:
            return f"{(self.vote/10):.1f}"
        else:
            return None

    def set_vote(self, vote):
        self.vote = utils.format_vote(vote)
    
    def set_start_date(self, date):
        self.start_date = date
    
    def set_finish_date(self, date):
        self.finish_date = date

    def get_image_path(self):
        image_path = os.getenv("IMAGE_PATH")
        return f"{image_path}{self.vndb_id}.jpg" if self.vndb_id else None

    def launch(self, parent=None):
        if self.is_exist():
            if not self.is_exe():
                file_path, _ = QFileDialog.getOpenFileName(parent, "第一次打开游戏，请手动选择游戏的启动程序", self.path, "可执行文件 (*.exe)")
                if file_path:
                    self.path = file_path
                else:
                    return
                
            process = QProcess(parent)
            process.setProgram(self.path)
            process.setWorkingDirectory(os.path.dirname(self.path))
            process.start()

        else:
            if parent:
                QMessageBox.critical(parent, "路径错误", "未找到游戏对应路径下的文件或文件夹，请检查游戏路径是否有效。") 

    def update_data(self, full_update=False, parent=None):
        updater = GalgameUpdaterForVNDB(self, parent = parent, full_update=full_update)
        updater.update_start()
        updater.update_finishing.connect(parent.refresh_ui)

    def delete_file(self):
        if self.is_exist():
            if self.is_exe():
                shutil.rmtree(os.path.dirname(self.path))
            else:
                shutil.rmtree(self.path)
        else:
            print("目标游戏不存在？！？")

class GalgameUpdaterForVNDB(QObject):
    update_finishing = pyqtSignal()
    def __init__(self, game, full_update, parent=None, spoiler=0):
        super().__init__(parent)
        self.game = game
        self.full_update = full_update
        self.parent = parent
        self._character_relation = {}
        self.spoiler = spoiler

        self.task_controller = TaskController()

    def update_start(self):
        if self.game.is_updating:
            print("is_updating")
            return
        
        self.game.is_updating = True

        if self.game.vndb_id:

            self.task_controller.all_tasks_completed.connect(self.update_finish)

            if self.full_update:
                self.task_controller.submit(task = partial(VNQuery.get_by_id, self.game.vndb_id), 
                                        task_id = f"get_by_id_{self.game.vndb_id}",
                                        on_result = self.game_data_has_get
                                        )
            
            if os.getenv("VNDB_USER_ID"):
                self.task_controller.submit(task=partial(UserListQuery.get_entry, os.getenv("VNDB_USER_ID"), self.game.vndb_id),
                                        task_id = f"vn_list_update_{self.game.vndb_id}",
                                        on_result = self.user_data_has_get)
                
        else:
            self.task_controller.submit(task=partial(VNQuery.search, self.game.get_title()),
                                    task_id = f"search_{self.game.get_title()}",
                                    on_result=self.query_game_by_title_success
                                    )
        
    def query_game_by_title_success(self, query_results):
        if query_results:
            if len(query_results) == 1:
                game_data = query_results[0]
            else:
                dialog = GameSelectionDialog(query_results, self.parent)
                if dialog.exec_() == QDialog.Accepted:
                    game_data = dialog.get_selected_game_data()
                else:
                    print("如果未找到目标游戏数据，可尝试格式化游戏文件夹名称")
                    self.update_finish()
                    return

        else:
            print("未找到游戏数据，请尝试格式化游戏文件夹名称")
            self.update_finish()
            return
        
        self.task_controller.all_tasks_completed.connect(self.update_finish)

        self.game.vndb_id = game_data["id"]

        if os.getenv("VNDB_USER_ID"):
            self.task_controller.submit(task=partial(UserListQuery.get_entry, os.getenv("VNDB_USER_ID"), self.game.vndb_id),
                                    task_id = f"vn_list_update_{self.game.vndb_id}",
                                    on_result = self.user_data_has_get)

        self.game_data_has_get(game_data)

    def game_data_has_get(self, game_data):
        for title in game_data["titles"]:
            if title["main"] == True:
                self.game.title["original_name"] = title["title"]
            if title["lang"] == "zh-Hans":
                self.game.title["standard_name"] = title["title"]
        
        self.game.vndb_rating = game_data["rating"]

        if not os.path.exists(self.game.get_image_path()) or self.full_update:
            self.task_controller.submit(task=partial(self.get_image, self.game.get_image_path(), game_data["image"]["url"]),
                                    task_id = f"get_image_{self.game.vndb_id}")

        for character in game_data["va"]:
            character_id = character["character"]["id"]
            cv_name = character["staff"]["original"]
            self._character_relation[character_id] = cv_name
        
        # 由于角色的声优写在结果中，必须等到有了声优结果后，再去修角色数据
        self.task_controller.submit(task = partial(CharacterQuery.get_by_vn, self.game.vndb_id),
                                        task_id = f"get_by_vn_{self.game.vndb_id}",
                                        on_result = self.character_data_has_get)
    
    def get_image(self, image_path, image_url):
        response = requests.get(image_url)
        if response.status_code == 200:
            with open(image_path, "wb") as f:
                f.write(response.content)
        else:
            print("查询图片中出错")

    def character_data_has_get(self, characters_data):
        for character_data in characters_data:
            for character_relation in character_data["vns"]:
                if character_relation["id"] == self.game.vndb_id and character_relation["role"] in ["main", "primary"] and character_relation["spoiler"] <= self.spoiler:
                    character_id = character_data["id"]

                    if character_id not in self.game.characters:
                        self.game.characters.append(character_id)

                    if Characters().is_exist(character_id):
                        character = Characters().get_from_id(character_id)

                    else:
                        character = Character()
                        Characters().add(character)

                    character.vndb_id = character_id
                    character.name["original_name"] = character_data["original"]
                    character.sex = character_data["sex"][0] if character_data["sex"][0] else None

                    character.regions[self.game.vndb_id] = {"cv": self._character_relation.get(character_id, None),
                                                     "role": character_relation["role"]}

                    if (not os.path.exists(character.get_image_path()) or self.full_update) and character_data.get("image"):

                        self.task_controller.submit(task=partial(self.get_image, character.get_image_path(), character_data["image"]["url"]),
                                                task_id = f"get_image_{character_id}")
                    
    def user_data_has_get(self, user_data):          
        self.game.start_date = user_data.get("started", "unknown")
        self.game.finish_date = user_data.get("finished", "unknown")
        self.game.vote = user_data.get("vote")
        
        for label in user_data["labels"]:
            if label["id"] == 5:
                self.game.set_status(1)
            elif 1 <= label["id"] <= 4:
                self.game.set_status(label["id"] + 1)
            elif label["id"] == 7:
                continue
            else:
                self.game.add_label(label["label"])
    
    def update_finish(self):
        self.update_finishing.emit()
        self.game.is_updating = False
        print("所有信息已更新完成")
        self.deleteLater()

class GalgamesManager(QObject):
    loaded_finish = pyqtSignal()
    _instance = None

    def __new__(cls, *args, **kwargs):
        if not cls._instance:
            cls._instance = super().__new__(cls)
        return cls._instance
    
    def __init__(self):
        super().__init__()

        if hasattr(self, '_initialized'):
            return
        self.games = []
        self.total_labels = []

        self._load_data()
        self._initialized = True
    
    def _load_data(self):
        data_path = os.getenv("GALGAME_DATA_PATH")
        default_labels = os.getenv("DEFAULT_LABELS").split(",")
        if os.path.exists(data_path) and os.stat(data_path).st_size > 0:
            try:
                with open(data_path, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    self.total_labels = data.get("labels", default_labels)

                    for game_data in data.get("games", []):
                        game = Galgame.from_json(game_data)
                        self.games.append(game)
            except Exception as e:
                print(f"Error loading game data: {e}")
                self.games = []
                self.total_labels = default_labels
        else:
            print(f"")
            self.games = []
            self.total_labels = default_labels

    def save_data(self):
        data_path = os.getenv("GALGAME_DATA_PATH")

        try:
            data = {"labels": self.total_labels, "games": [g.to_json() for g in self.games]}
            with open(data_path, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=4)
        except Exception as e:
            print(f"Error saving game data: {e}")
            
    def __iter__(self):
        return iter(self.games)
    
    def add(self, game):
        self.games.append(game)
    
    def remove(self, index):
        if 0 <= index < len(self.games):
            self.games.pop(index)
    
    def remove_game(self, game):
        self.remove(next(i for i, _game in enumerate(self) if game is _game))

    def get(self, index):
        return self.games[index]

    def count(self):
        return len(self.games)

    def load_from_folder(self, parent):
        folder = QFileDialog.getExistingDirectory(parent, "选择游戏库文件夹", "", QFileDialog.ShowDirsOnly | QFileDialog.DontResolveSymlinks)
        if folder:
            for entry in os.listdir(folder):
                full_path = os.path.join(folder, entry)
                for galgame in self.games:
                    if utils.is_same_or_parent(full_path, galgame.path):
                        break
                else:
                    g = Galgame()
                    g.title["folder_name"] = entry
                    g.path = full_path
                    self.add(g)
            self.loaded_finish.emit()
