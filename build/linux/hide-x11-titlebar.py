"""Request no title bar from X11 window managers that advertise the DDE hint."""

import ctypes as c
import sys


def hide_titlebar(window, owner_pid):
    xlib = c.CDLL("libX11.so.6")
    display_t, ulong, integer, pointer = c.c_void_p, c.c_ulong, c.c_int, c.POINTER

    def bind(name, result, *args):
        function = getattr(xlib, name)
        function.restype = result
        function.argtypes = args
        return function

    open_display = bind("XOpenDisplay", display_t, c.c_char_p)
    close_display = bind("XCloseDisplay", integer, display_t)
    root_window = bind("XDefaultRootWindow", ulong, display_t)
    intern_atom = bind("XInternAtom", ulong, display_t, c.c_char_p, integer)
    byte_pointer = pointer(c.c_ubyte)
    get_property = bind(
        "XGetWindowProperty", integer, display_t, ulong, ulong, c.c_long, c.c_long,
        integer, ulong, pointer(ulong), pointer(integer), pointer(ulong), pointer(ulong),
        pointer(byte_pointer),
    )
    change_property = bind(
        "XChangeProperty", integer, display_t, ulong, ulong, ulong, integer, integer,
        byte_pointer, integer,
    )
    free = bind("XFree", integer, c.c_void_p)
    display = open_display(None)
    if not display:
        return

    def atom(name):
        return intern_atom(display, name, 1)

    def property_values(target, name, value_type):
        actual_type, fmt, length, remaining = ulong(), integer(), ulong(), ulong()
        data = byte_pointer()
        key = atom(name)
        if not key:
            return []
        status = get_property(
            display, target, key, 0, 1024, 0, value_type, c.byref(actual_type),
            c.byref(fmt), c.byref(length), c.byref(remaining), c.byref(data),
        )
        try:
            if status == 0 and actual_type.value == value_type and fmt.value == 32 and data:
                return c.cast(data, pointer(ulong))[:length.value]
            return []
        finally:
            if data:
                free(data)

    try:
        hint = atom(b"_DEEPIN_NO_TITLEBAR")
        atom_type, cardinal = 4, 6
        if not hint or hint not in property_values(root_window(display), b"_NET_SUPPORTED", atom_type):
            return
        error_callback = c.CFUNCTYPE(integer, display_t, c.c_void_p)
        ignore_error = error_callback(lambda _display, _event: 0)
        bind("XSetErrorHandler", c.c_void_p, error_callback)(ignore_error)
        # With XWayland running, a native Wayland handle is not an X11 ID.
        if property_values(window, b"_NET_WM_PID", cardinal) != [owner_pid]:
            return
        value = c.c_ubyte(1)
        change_property(display, window, hint, cardinal, 8, 0, c.byref(value), 1)
    finally:
        close_display(display)


if __name__ == "__main__":
    hide_titlebar(int(sys.argv[1]), int(sys.argv[2]))
