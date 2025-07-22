from PyQt5.QtWidgets import QWidget, QHBoxLayout, QLineEdit, QPushButton, QCalendarWidget, QDialog, QDialogButtonBox, QCompleter, QVBoxLayout
from PyQt5.QtCore import Qt, QDate, QStringListModel, pyqtSignal

class GalManagerDateEditer(QWidget):
    valueChanged = pyqtSignal(object)
    def __init__(self, initial_value=None):
        super().__init__()

        layout = QHBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)

        self.line_edit = QLineEdit()
        self.line_edit.setPlaceholderText("yyyy-MM-dd / unknown / TBA")

        completer = QCompleter(["unknown", "TBA"])
        completer.setCaseSensitivity(Qt.CaseInsensitive)
        self.line_edit.setCompleter(completer)

        self.calendar_btn = QPushButton("📅")
        self.calendar_btn.setMaximumWidth(30)

        layout.addWidget(self.line_edit)
        layout.addWidget(self.calendar_btn)

        self._value = None
        self.setValue(initial_value if initial_value else "unknown")

        self.calendar_btn.clicked.connect(self._show_calendar)
        self.line_edit.editingFinished.connect(self._validate_input)
    
    def setValue(self, value):
        if isinstance(value, QDate):
            self._value = value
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