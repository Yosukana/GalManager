import sys

from dotenv import load_dotenv
from PyQt5.QtWidgets import QApplication

from main import GalManagerMainWindow


if __name__ == "__main__":
    load_dotenv()

    app = QApplication(sys.argv)
    main_window = GalManagerMainWindow()
    main_window.show()
    sys.exit(app.exec_())