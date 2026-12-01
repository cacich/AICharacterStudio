"""Exercise the WinForms title bar of an isolated desktop test process."""
import ctypes
from ctypes import wintypes as win
import time


class NativeTitleBar:
    def __init__(self, pid):
        self.user = ctypes.WinDLL("user32", use_last_error=True)
        self.user.SetThreadDpiAwarenessContext.restype = win.HANDLE
        self.user.ChildWindowFromPointEx.argtypes = [win.HWND, win.POINT, win.UINT]
        self.user.ChildWindowFromPointEx.restype = win.HWND
        self.previous_dpi = self.user.SetThreadDpiAwarenessContext(ctypes.c_void_p(-4))
        self.hwnd = next(hwnd for hwnd in self.windows() if self.pid(hwnd) == pid
                         and self.class_name(hwnd).startswith("WindowsForms10.Window")
                         and any(self.is_button(child) for child in self.windows(hwnd)))

    def finish(self):
        self.user.SetThreadDpiAwarenessContext(ctypes.c_void_p(self.previous_dpi))

    def windows(self, parent=None):
        handles = []
        @ctypes.WINFUNCTYPE(win.BOOL, win.HWND, win.LPARAM)
        def visit(hwnd, _):
            handles.append(hwnd)
            return True
        if parent is None:
            self.user.EnumWindows(visit, 0)
        else:
            self.user.EnumChildWindows(parent, visit, 0)
        return handles

    def pid(self, hwnd):
        value = win.DWORD()
        self.user.GetWindowThreadProcessId(hwnd, ctypes.byref(value))
        return value.value

    def class_name(self, hwnd):
        name = ctypes.create_unicode_buffer(128)
        self.user.GetClassNameW(hwnd, name, len(name))
        return name.value

    def is_button(self, hwnd):
        return self.class_name(hwnd).lower().startswith("windowsforms10.button")

    def bounds(self, hwnd):
        rect = win.RECT()
        assert self.user.GetWindowRect(hwnd, ctypes.byref(rect))
        return rect

    def click(self, index, *, release_outside=False):
        buttons = sorted((h for h in self.windows(self.hwnd) if self.user.IsWindowVisible(h)
                          and self.is_button(h)),
                         key=lambda h: self.bounds(h).left)
        assert len(buttons) >= 6, buttons
        button = buttons[index]
        # The menu button stays disabled until the page finishes loading, which is later than its URL appearing.
        deadline = time.monotonic() + 5
        while not self.user.IsWindowEnabled(button) and time.monotonic() < deadline:
            time.sleep(.02)
        rect = self.bounds(button)
        point = win.POINT((rect.left + rect.right) // 2, (rect.top + rect.bottom) // 2)
        target = self.hwnd
        while target != button:
            local = win.POINT(point.x, point.y)
            assert self.user.ScreenToClient(target, ctypes.byref(local))
            child = self.user.ChildWindowFromPointEx(target, local, 3)  # skip hidden and disabled
            assert child and child != target, (index, point.x, point.y, self.class_name(target))
            target = child
        assert self.user.ScreenToClient(button, ctypes.byref(point))
        coords = (point.y << 16) | point.x
        assert self.user.PostMessageW(button, 0x0201, 1, coords)  # WM_LBUTTONDOWN
        release = -1 if release_outside else coords
        assert self.user.PostMessageW(button, 0x0202, 0, release)  # WM_LBUTTONUP

    def wait_state(self, check, expected):
        deadline = time.monotonic() + 5
        while bool(check(self.hwnd)) != expected:
            assert time.monotonic() < deadline, (check.__name__, expected)
            time.sleep(.02)

    def check_window_buttons(self):
        maximized = bool(self.user.IsZoomed(self.hwnd))
        self.click(-2)
        self.wait_state(self.user.IsZoomed, not maximized)
        self.click(-2)
        self.wait_state(self.user.IsZoomed, maximized)
        self.click(-3)
        self.wait_state(self.user.IsIconic, True)
        self.user.ShowWindow(self.hwnd, 9)
        self.wait_state(self.user.IsIconic, False)
