import os
import json

from PyQt5.QtWidgets import *
from PyQt5.QtCore import *

class Character(QObject):
    data_changed = pyqtSignal(str)

    def __init__(self):
        super().__init__()

        self.data_fields = {"name", "sex", "regions", "comment", "labels", "vndb_id"}
        self.name = {"original_name": None,
                     "standard_name": None,
                     "simlified_name": None,
                     }
        self.sex = None
        self.regions = {}
        self.comment = None
        self.labels = []
        self.vndb_id = None

    @classmethod
    def from_json(cls, data):
        cha = Character()
        for key, value in data.items():
            if hasattr(cha, key):
                setattr(cha, key, value)
            else:
                raise ValueError(f"Invalid field: {key}")
        return cha
    
    def to_json(self):
        return {key: value for key, value in self.__dict__.items() if key in self.data_fields}

    def get_name(self):
        if self.name["standard_name"]:
            return self.name["standard_name"]
        else:
            return self.name["original_name"]
    
    def get_image_path(self):
        image_path = os.getenv("IMAGE_PATH")
        return f"{image_path}{self.vndb_id}.jpg" if self.vndb_id else None

class Characters(QObject):
    _instance = None

    def __new__(cls, *args, **kwargs):
        if not cls._instance:
            cls._instance = super().__new__(cls)
        return cls._instance

    def __init__(self):
        super().__init__()

        if hasattr(self, '_initialized'):
            return
        
        self.characters = []
        self.total_labels = []
        self._load_data()
        self._initialized = True
    
    def _load_data(self):
        data_path = os.getenv("CHARACTER_DATA_PATH")
        if os.path.exists(data_path) and os.stat(data_path).st_size > 0:
            try:
                with open(data_path, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    self.total_labels = data.get("labels", [])

                    for character_data in data.get("characters", []):
                        character = Character.from_json(character_data)
                        self.characters.append(character)

            except Exception as e:
                print(f"Error loading character data: {e}")
        else:
            print(f"Failed to found character data")

    def save_data(self):
        data_path = os.getenv("CHARACTER_DATA_PATH")
        
        try:
            data = {"labels": self.total_labels, "characters": [character.to_json() for character in self.characters]}
            with open(data_path, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=4)
        except Exception as e:
            print(f"Error saving game data: {e}")

    def __iter__(self):
        return iter(self.characters)
    
    def add(self, character):
        self.characters.append(character)

    def remove(self, index):
        if 0 <= index < len(self._games):
            self._characters.pop(index)
        else:
            raise IndexError
    
    def get_from_id(self, id):
        return next((cha for cha in self.characters if cha.vndb_id == id), None)
    
    def is_exist(self, id):
        return any(cha.vndb_id == id for cha in self.characters)