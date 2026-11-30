"""Hold logind inhibitors until Electron closes the inherited stdin pipe."""

import ctypes as c
import errno
import os
import select
import sys


def logind_inhibitor(bus, library, what, interactive):
    request, reply = c.c_void_p(), c.c_void_p()
    target = b"org.freedesktop.login1"
    try:
        check(library.sd_bus_message_new_method_call(
            bus, c.byref(request), target, b"/org/freedesktop/login1",
            b"org.freedesktop.login1.Manager", b"Inhibit"
        ))
        check(library.sd_bus_message_set_allow_interactive_authorization(request, interactive))
        check(library.sd_bus_message_append(
            request, b"ssss", c.c_char_p(what), c.c_char_p(b"EWork Odyssey"),
            c.c_char_p(b"Keep running when the lid is closed"), c.c_char_p(b"block")
        ))
        check(library.sd_bus_call(bus, request, 28_000_000 if interactive else 4_000_000, None, c.byref(reply)))
        descriptor = c.c_int()
        if library.sd_bus_message_read(reply, b"h", c.byref(descriptor)) <= 0:
            raise OSError(errno.EBADMSG, "No logind inhibitor file descriptor")
        return os.dup(descriptor.value)
    finally:
        library.sd_bus_message_unref(reply)
        library.sd_bus_message_unref(request)


def check(result):
    if result < 0:
        raise OSError(-result, os.strerror(-result))


def main(interactive):
    try:
        library = c.CDLL("libsystemd.so.0")
    except OSError:
        print("helper-unavailable", flush=True)
        return 2
    bus = c.c_void_p()
    pointer, output, string, integer = c.c_void_p, c.POINTER(c.c_void_p), c.c_char_p, c.c_int
    library.sd_bus_open_system.argtypes = [output]
    library.sd_bus_message_new_method_call.argtypes = [pointer, output, string, string, string, string]
    library.sd_bus_message_set_allow_interactive_authorization.argtypes = [pointer, integer]
    library.sd_bus_message_append.argtypes = [pointer, string]
    library.sd_bus_call.argtypes = [pointer, pointer, c.c_uint64, pointer, output]
    library.sd_bus_message_read.argtypes = [pointer, string]
    library.sd_bus_unref.argtypes = library.sd_bus_message_unref.argtypes = [pointer]
    library.sd_bus_unref.restype = library.sd_bus_message_unref.restype = pointer

    descriptors = []
    try:
        check(library.sd_bus_open_system(c.byref(bus)))
        # The lid-switch lock covers logind. The sleep lock also covers desktop
        # power managers that ask logind to suspend after handling the lid.
        for operation in (b"handle-lid-switch", b"sleep"):
            descriptors.append(logind_inhibitor(bus, library, operation, interactive))
        print("active", flush=True)

        poll = select.poll()
        poll.register(0, select.POLLIN | select.POLLHUP)
        for descriptor in descriptors:
            poll.register(descriptor, select.POLLERR | select.POLLHUP)
        while True:
            for descriptor, _event in poll.poll():
                if descriptor != 0:
                    return 3
                if not os.read(0, 4096):
                    return 0
    except OSError as error:
        if error.errno in (errno.EACCES, errno.EPERM, errno.ECANCELED, errno.EINTR):
            status = "authorization-cancelled"
        elif error.errno in (errno.ENOSYS, errno.ENOENT, errno.ENXIO, errno.ECONNREFUSED, errno.EHOSTUNREACH):
            status = "helper-unavailable"
        else:
            status = "lid-unavailable"
        print(status, flush=True)
        return 2
    finally:
        for descriptor in descriptors:
            os.close(descriptor)
        library.sd_bus_unref(bus)


if __name__ == "__main__":
    sys.exit(main(len(sys.argv) == 2 and sys.argv[1] == "interactive"))
