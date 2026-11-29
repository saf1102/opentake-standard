"""Bounded retries for Windows file sharing violations; no third-party modules."""
import errno
import math
import os
import sys
import time

OCCUPIED_MESSAGE = '文件被其他程序占用（常见是杀毒软件扫描），请稍后重试'
_RETRY_ERRNOS = {errno.EBUSY, errno.EPERM, errno.EACCES, errno.ENOTEMPTY}
_RETRY_WINERRORS = {5, 32, 33, 145}


def _occupied(error):
    # Keep the original exception object, errno, winerror and both paths.
    if OCCUPIED_MESSAGE not in str(error):
        if error.strerror is not None:
            error.strerror += '；' + OCCUPIED_MESSAGE
        else:
            error.args = (str(error) + '；' + OCCUPIED_MESSAGE,) + error.args[1:]
    return error


def retry_file_operation(operation, *, platform=None, timeout=30.0, interval=0.25,
                         now=None, sleep=None):
    """Retry only Windows sharing/access failures, within one monotonic budget."""
    if platform is None:
        platform = sys.platform
    if platform != 'win32':
        return operation()
    if not math.isfinite(timeout) or not math.isfinite(interval) or timeout < 0 or interval <= 0:
        raise ValueError('文件重试时间参数无效')
    now = now or time.monotonic
    sleep = sleep or time.sleep
    deadline = now() + timeout
    first_error = None
    while True:
        try:
            return operation()
        except OSError as error:
            if not (isinstance(error, PermissionError) or
                    getattr(error, 'winerror', None) in _RETRY_WINERRORS or
                    error.errno in _RETRY_ERRNOS):
                raise
            if first_error is None:
                first_error = error
            remaining = deadline - now()
            if remaining <= 0:
                raise _occupied(first_error)
            sleep(min(interval, remaining))
            # Do not start another syscall after the total waiting budget expires.
            if now() >= deadline:
                raise _occupied(first_error)


def replace_with_retry(source, target, *, before_attempt=None, **options):
    def operation():
        if before_attempt is not None:
            before_attempt()
        return os.replace(source, target)
    return retry_file_operation(operation, **options)


def rename_with_retry(source, target, *, before_attempt=None, **options):
    def operation():
        if before_attempt is not None:
            before_attempt()
        return os.rename(source, target)
    return retry_file_operation(operation, **options)
