from PyQt5.QtCore import pyqtSignal, QRunnable, QObject, QThreadPool, QMutex, QMutexLocker
import threading

class WorkerSignals(QObject):
    finished = pyqtSignal()
    result = pyqtSignal(object)
    error = pyqtSignal(Exception)

class TaskWorker(QRunnable):
    def __init__(self, task_id, task):
        super().__init__()
        self.task_id = task_id
        self.task = task
        self.signals = WorkerSignals()
        self.is_cancelled = False
        self.setAutoDelete(True)

    def run(self):
        try:
            if self.is_cancelled:
                return
            result = self.task()
            if self.is_cancelled:
                return
            self.signals.result.emit(result)
            
        except Exception as e:
            if not self.is_cancelled:
                self.signals.error.emit(e)
        finally:
            if not self.is_cancelled:
                self.signals.finished.emit()
    
    def cancel(self):
        self.is_cancelled = True
    
class TaskController(QObject):
    all_tasks_completed = pyqtSignal()
    
    def __init__(self):          
        super().__init__()
        self._initialized = True
        self.workers = {}
        self.mutex = QMutex()
        self.thread_pool = QThreadPool.globalInstance()
        self.thread_pool.setMaxThreadCount(max(10, QThreadPool.globalInstance().maxThreadCount()))


    def submit(self, task, task_id=None, on_result=None, on_error=None, on_finished=None):
        with QMutexLocker(self.mutex):
            if task_id in self.workers:
                return False
                
            worker = TaskWorker(task_id, task)
            self.workers[task_id] = worker
            
            # 连接信号
            if on_result:
                worker.signals.result.connect(on_result)
                
            if on_error:
                worker.signals.error.connect(on_error)
                
            if on_finished:
                worker.signals.finished.connect(on_finished)
                
            # 连接内部管理信号
            worker.signals.finished.connect(lambda: self._remove_worker(task_id))
            
            self.thread_pool.start(worker)
            return True
    
    def _remove_worker(self, task_id: str):
        with QMutexLocker(self.mutex):
            if task_id in self.workers:
                del self.workers[task_id]
                
                # 检查是否所有任务都已完成
                if not self.workers:
                    self.all_tasks_completed.emit()
    
    def cancel_task(self, task_id: str) -> bool:
        with QMutexLocker(self.mutex):
            if task_id in self.workers:
                self.workers[task_id].cancel()
                return True
        return False
    
    def cancel_all(self):
        with QMutexLocker(self.mutex):
            for task_id, worker in list(self.workers.items()):
                worker.cancel()
                del self.workers[task_id]
    
    def has_task(self, task_id: str) -> bool:
        with QMutexLocker(self.mutex):
            return task_id in self.workers
    
    def active_task_count(self) -> int:
        with QMutexLocker(self.mutex):
            return len(self.workers)
