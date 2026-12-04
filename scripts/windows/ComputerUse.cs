using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows.Automation;

internal sealed class ComputerUse
{
    private const int MaxImageDimension = 1920;
    private const int ObservationLifetimeSeconds = 60;
    private const uint MaxHandle = UInt32.MaxValue;
    private static readonly HashSet<string> RestrictedApplications = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
    {
        "consent", "credentialuibroker", "lockapp", "logonui", "winlogon", "taskmgr", "systemsettings",
        "cmd", "powershell", "pwsh", "conhost", "windowsterminal", "openconsole", "wt",
        "regedit", "mmc", "securityhealthsystray", "sechealthui", "runas"
    };
    private readonly uint hostPid;
    private readonly uint session;
    private readonly SecurityIdentifier owner;
    private readonly bool standardProcess;
    private readonly Dictionary<IntPtr, Window> discovered = new Dictionary<IntPtr, Window>();
    private Observation observation;

    private sealed class Rejected : Exception { internal Rejected(string code) : base(code) {} }

    private sealed class Window
    {
        internal IntPtr Handle;
        internal uint Pid;
        internal long ProcessCreation;
        internal string Application;
        internal bool Matches(Window other)
        {
            return other != null && Handle == other.Handle && Pid == other.Pid && ProcessCreation == other.ProcessCreation;
        }
    }

    private sealed class Observation
    {
        internal string Id;
        internal Window Target;
        internal Native.Rect Bounds;
        internal IntPtr Focus;
        internal int Width, Height;
        internal Stopwatch Age;
    }

    private ComputerUse(uint hostPid)
    {
        this.hostPid = hostPid;
        using (WindowsIdentity identity = WindowsIdentity.GetCurrent()) owner = identity.User;
        using (Process self = Process.GetCurrentProcess())
        {
            session = (uint)self.SessionId;
            standardProcess = IsStandardOwner(self.Handle);
        }
    }

    [MTAThread]
    private static int Main(string[] argv)
    {
        uint pid;
        if (argv.Length != 1 || !UInt32.TryParse(argv[0], out pid) || pid == 0) return 2;
        Console.InputEncoding = new UTF8Encoding(false);
        Console.OutputEncoding = new UTF8Encoding(false);
        var controller = new ComputerUse(pid);
        var json = new JavaScriptSerializer { MaxJsonLength = 10000000, RecursionLimit = 12 };
        string line;
        while ((line = Console.ReadLine()) != null)
        {
            int id = 0;
            try
            {
                if (line.Length > 20000) throw new Rejected("arguments");
                var request = json.Deserialize<Dictionary<string, object>>(line);
                id = (int)Integer(request, "id", 1, Int32.MaxValue);
                var input = request["args"] as Dictionary<string, object>;
                if (input == null) throw new Rejected("arguments");
                string image;
                object data = controller.Dispatch(Text(request, "name", 24), input, out image);
                Console.WriteLine(json.Serialize(new { id = id, data = data, image = image }));
            }
            catch (Rejected error)
            {
                Console.WriteLine(json.Serialize(new { id = id, error = error.Message }));
            }
            catch
            {
                // Exceptions from system libraries can contain private application data.
                Console.WriteLine(json.Serialize(new { id = id, error = "unavailable" }));
            }
        }
        return 0;
    }

    private object Dispatch(string name, Dictionary<string, object> args, out string image)
    {
        image = null;
        if (!OnInputDesktop())
        {
            observation = null;
            discovered.Clear();
            throw new Rejected("desktop");
        }
        switch (name)
        {
            case "probe": return new { protocol = 1 };
            case "list_windows": return ListWindows();
            case "bring_to_front":
                observation = null;
                var activation = SelectedWindow(args);
                if (Native.IsIconic(activation.Handle)) Native.ShowWindowAsync(activation.Handle, 9); // SW_RESTORE
                Native.SetForegroundWindow(activation.Handle);
                if (Native.GetForegroundWindow() != activation.Handle) throw new Rejected("foreground");
                return new { pid = activation.Pid, window_id = activation.Handle.ToInt64(), is_foreground = true };
            case "get_window_state":
                observation = null;
                return Observe(SelectedWindow(args), out image);
            case "click":
            case "type_text":
            case "press_key":
            case "scroll":
                return Send(name, args);
            default: throw new Rejected("arguments");
        }
    }

    private bool OnInputDesktop()
    {
        if (!standardProcess || session == 0) return false;
        IntPtr state;
        int size;
        if (!Native.WTSQuerySessionInformation(IntPtr.Zero, session, 8, out state, out size)) return false; // WTSConnectState
        try { if (size < 4 || Marshal.ReadInt32(state) != 0) return false; } // WTSActive
        finally { Native.WTSFreeMemory(state); }

        var input = Native.OpenInputDesktop(0, false, 1); // DESKTOP_READOBJECTS
        if (input == IntPtr.Zero) return false;
        try
        {
            return String.Equals(DesktopName(input), "Default", StringComparison.OrdinalIgnoreCase)
                && String.Equals(DesktopName(Native.GetThreadDesktop(Native.GetCurrentThreadId())), "Default", StringComparison.OrdinalIgnoreCase);
        }
        finally { Native.CloseDesktop(input); }
    }

    private static string DesktopName(IntPtr desktop)
    {
        var name = new StringBuilder(256);
        int bytes;
        return Native.GetUserObjectInformation(desktop, 2, name, name.Capacity * 2, out bytes) ? name.ToString() : "";
    }

    private object ListWindows()
    {
        observation = null;
        discovered.Clear();
        var windows = new List<object>();
        var foreground = Native.GetForegroundWindow();
        Native.EnumWindows((window, _) =>
        {
            var title = new StringBuilder(301);
            if (Native.GetWindowText(window, title, title.Capacity) == 0) return true;
            var target = InspectWindow(window);
            if (target == null) return true;
            discovered[window] = target;
            windows.Add(new { pid = target.Pid, window_id = window.ToInt64(), title = title.ToString(),
                app = target.Application, is_foreground = window == foreground, is_minimized = Native.IsIconic(window) });
            return windows.Count < 100;
        }, IntPtr.Zero);
        return new { windows = windows };
    }

    private Window InspectWindow(IntPtr window)
    {
        if (window.ToInt64() <= 0 || window.ToInt64() > MaxHandle
            || !Native.IsWindowVisible(window) || Native.GetAncestor(window, 2) != window
            || Native.IsHungAppWindow(window)) return null;
        uint cloak;
        if (Native.DwmGetWindowAttribute(window, 14, out cloak, 4) == 0 && cloak != 0) return null; // DWMWA_CLOAKED
        var className = new StringBuilder(128);
        Native.GetClassName(window, className, className.Capacity);
        if (className.ToString() == "Shell_TrayWnd" || className.ToString() == "Shell_SecondaryTrayWnd"
            || className.ToString() == "Progman" || className.ToString() == "WorkerW"
            || className.ToString() == "ConsoleWindowClass" || className.ToString() == "CASCADIA_HOSTING_WINDOW_CLASS") return null;
        uint affinity;
        if (Native.GetWindowDisplayAffinity(window, out affinity) && affinity != 0) return null;
        uint pid, targetSession;
        if (Native.GetWindowThreadProcessId(window, out pid) == 0 || pid == hostPid
            || !Native.ProcessIdToSessionId(pid, out targetSession) || targetSession != session) return null;
        var process = Native.OpenProcess(0x1000, false, pid); // PROCESS_QUERY_LIMITED_INFORMATION
        if (process == IntPtr.Zero) return null;
        try
        {
            int length = 2048;
            var path = new StringBuilder(length);
            if (!Native.QueryFullProcessImageName(process, 0, path, ref length)) return null;
            string app = Path.GetFileNameWithoutExtension(path.ToString());
            long creation, exit, kernel, user;
            if (RestrictedApplications.Contains(app) || !IsStandardOwner(process)
                || !Native.GetProcessTimes(process, out creation, out exit, out kernel, out user)) return null;
            return new Window { Handle = window, Pid = pid, ProcessCreation = creation, Application = app };
        }
        finally { Native.CloseHandle(process); }
    }

    private bool IsStandardOwner(IntPtr process)
    {
        IntPtr token;
        if (!Native.OpenProcessToken(process, 8, out token)) return false; // TOKEN_QUERY
        try
        {
            var user = ReadToken(token, 1); // TokenUser
            var integrity = ReadToken(token, 25); // TokenIntegrityLevel
            try
            {
                if (user == IntPtr.Zero || integrity == IntPtr.Zero) return false;
                var userSid = new SecurityIdentifier(Marshal.ReadIntPtr(user));
                IntPtr level = Marshal.ReadIntPtr(integrity);
                uint count = Marshal.ReadByte(Native.GetSidSubAuthorityCount(level));
                return count > 0 && Marshal.ReadInt32(Native.GetSidSubAuthority(level, count - 1)) <= 0x2000
                    && owner.Equals(userSid); // SECURITY_MANDATORY_MEDIUM_RID
            }
            finally { Marshal.FreeHGlobal(user); Marshal.FreeHGlobal(integrity); }
        }
        finally { Native.CloseHandle(token); }
    }

    private static IntPtr ReadToken(IntPtr token, int type)
    {
        int size;
        Native.GetTokenInformation(token, type, IntPtr.Zero, 0, out size);
        if (size <= 0 || size > 4096) return IntPtr.Zero;
        var data = Marshal.AllocHGlobal(size);
        if (Native.GetTokenInformation(token, type, data, size, out size)) return data;
        Marshal.FreeHGlobal(data);
        return IntPtr.Zero;
    }

    private Window SelectedWindow(Dictionary<string, object> args)
    {
        uint pid = Integer(args, "pid", 1, UInt32.MaxValue);
        var handle = new IntPtr(Integer(args, "window_id", 1, MaxHandle));
        Window known;
        if (!discovered.TryGetValue(handle, out known) || known.Pid != pid) throw new Rejected("target");
        var target = InspectWindow(handle);
        if (!known.Matches(target)) throw new Rejected("target");
        return target;
    }

    private static void RequireForeground(Window target)
    {
        if (Native.IsIconic(target.Handle) || Native.GetForegroundWindow() != target.Handle)
            throw new Rejected("foreground");
    }

    private static IntPtr Focused(Window target, bool keyboard)
    {
        uint pid;
        uint thread = Native.GetWindowThreadProcessId(target.Handle, out pid);
        var info = new Native.GuiThreadInfo { Size = (uint)Marshal.SizeOf(typeof(Native.GuiThreadInfo)) };
        if (pid != target.Pid || !Native.GetGUIThreadInfo(thread, ref info) || Native.GetAncestor(info.Focus, 2) != target.Handle
            || (keyboard && (info.Flags & 0x1E) != 0)) return IntPtr.Zero; // menu, move/size and popup modes
        return info.Focus;
    }

    private object Observe(Window target, out string image)
    {
        RequireForeground(target);
        Native.Rect rect;
        if (!Native.GetWindowRect(target.Handle, out rect) || rect.Width < 24 || rect.Height < 24
            || rect.Width > 8192 || rect.Height > 8192 || (long)rect.Width * rect.Height > 25000000)
            throw new Rejected("screenshot");

        double scale = Math.Min(1, (double)MaxImageDimension / Math.Max(rect.Width, rect.Height));
        int width = Math.Max(1, (int)Math.Round(rect.Width * scale));
        int height = Math.Max(1, (int)Math.Round(rect.Height * scale));
        var focus = Focused(target, false);
        using (var source = new Bitmap(rect.Width, rect.Height, PixelFormat.Format24bppRgb))
        {
            // Capture only the exact window. An unavailable frame never falls back to desktop pixels.
            using (var canvas = Graphics.FromImage(source))
            {
                var dc = canvas.GetHdc();
                try
                {
                    const uint renderFullContent = 2;
                    if (!Native.PrintWindow(target.Handle, dc, renderFullContent)) throw new Rejected("screenshot");
                }
                finally { canvas.ReleaseHdc(dc); }
            }
            if (!HasImageContent(source)) throw new Rejected("screenshot");
            using (var capture = new Bitmap(source, width, height))
            using (var stream = new MemoryStream())
            {
                capture.Save(stream, ImageFormat.Jpeg);
                image = Convert.ToBase64String(stream.ToArray());
            }
        }
        Native.Rect current;
        if (!OnInputDesktop()) throw new Rejected("desktop");
        RequireForeground(target);
        if (!target.Matches(InspectWindow(target.Handle)) || !Native.GetWindowRect(target.Handle, out current)
            || !rect.SameAs(current) || focus != Focused(target, false)) throw new Rejected("stale");
        observation = new Observation { Target = target, Id = Guid.NewGuid().ToString(), Bounds = rect,
            Focus = focus, Width = width, Height = height, Age = Stopwatch.StartNew() };
        return new { pid = target.Pid, window_id = target.Handle.ToInt64(), capture_id = observation.Id,
            screenshot_width = width, screenshot_height = height, screenshot_frame_valid = true };
    }

    private static bool HasImageContent(Bitmap image)
    {
        int baseline = image.GetPixel(0, 0).ToArgb();
        for (int y = 0; y < image.Height; y += Math.Max(1, image.Height / 24))
            for (int x = 0; x < image.Width; x += Math.Max(1, image.Width / 24))
                if (image.GetPixel(x, y).ToArgb() != baseline) return true;
        return false;
    }

    private object Send(string name, Dictionary<string, object> args)
    {
        var old = observation;
        observation = null; // Consume before any mutation, even if the target then fails validation.
        var target = SelectedWindow(args);
        if (old == null || !old.Target.Matches(target) || old.Age.Elapsed.TotalSeconds > ObservationLifetimeSeconds
            || !String.Equals(old.Id, Text(args, "capture_id", 36), StringComparison.Ordinal))
            throw new Rejected("stale");

        var inputs = new List<Native.Input>();
        bool keyboard = name == "press_key" || name == "type_text";
        var point = new Native.Point();
        if (name == "click" || name == "scroll")
        {
            uint relativeX = Integer(args, "x", 0, (uint)old.Width - 1), relativeY = Integer(args, "y", 0, (uint)old.Height - 1);
            point = new Native.Point(
                old.Bounds.Left + Math.Min(old.Bounds.Width - 1, (int)((relativeX + 0.5) * old.Bounds.Width / old.Width)),
                old.Bounds.Top + Math.Min(old.Bounds.Height - 1, (int)((relativeY + 0.5) * old.Bounds.Height / old.Height)));
            inputs.Add(MouseMove(point));
            if (name == "click")
            {
                string button = OptionalText(args, "button", 8) ?? "left";
                if (button != "left" && button != "right") throw new Rejected("arguments");
                uint count = args.ContainsKey("count") ? Integer(args, "count", 1, 2) : 1;
                for (int i = 0; i < count; i++)
                {
                    inputs.Add(Mouse(button == "left" ? 0x0002u : 0x0008u, 0));
                    inputs.Add(Mouse(button == "left" ? 0x0004u : 0x0010u, 0));
                }
            }
            else
            {
                string direction = Text(args, "direction", 8);
                int steps = (int)Integer(args, "steps", 1, 8);
                if (direction != "up" && direction != "down" && direction != "left" && direction != "right")
                    throw new Rejected("arguments");
                bool horizontal = direction == "left" || direction == "right";
                int delta = 120 * (direction == "up" || direction == "right" ? steps : -steps);
                inputs.Add(Mouse(horizontal ? 0x1000u : 0x0800u, unchecked((uint)delta)));
            }
        }
        else if (name == "type_text")
        {
            string text = Text(args, "text", 1024);
            if (text.Any(Char.IsControl)) throw new Rejected("arguments");
            foreach (char character in text)
            {
                inputs.Add(Key(0, character, 4)); // KEYEVENTF_UNICODE, in UTF-16 code units
                inputs.Add(Key(0, character, 6));
            }
        }
        else
        {
            ushort key = VirtualKey(Text(args, "key", 16));
            string modifier = OptionalText(args, "modifier", 16);
            if (modifier != null && modifier != "control" && modifier != "shift" && modifier != "control+shift")
                throw new Rejected("arguments");
            bool control = modifier == "control" || modifier == "control+shift";
            bool shift = modifier == "shift" || modifier == "control+shift";
            if (control && key == 0x1B) throw new Rejected("protected"); // Shell and Task Manager shortcuts
            if (control) inputs.Add(Key(0x11, 0, 0));
            if (shift) inputs.Add(Key(0x10, 0, 0));
            uint extended = key >= 0x21 && key <= 0x28 || key == 0x2D || key == 0x2E ? 1u : 0u;
            inputs.Add(Key(key, 0, extended));
            inputs.Add(Key(key, 0, extended | 2));
            if (shift) inputs.Add(Key(0x10, 0, 2));
            if (control) inputs.Add(Key(0x11, 0, 2));
        }
        RequireForeground(target);
        if (keyboard)
        {
            if (old.Focus == IntPtr.Zero || Focused(target, true) != old.Focus) throw new Rejected("focus");
            CheckSensitiveFocus(old.Focus);
        }

        // Recheck after building the input batch and potentially asking the accessibility provider.
        if (!OnInputDesktop()) throw new Rejected("desktop");
        RequireForeground(target);
        Native.Rect current;
        if (!Native.GetWindowRect(target.Handle, out current) || !current.SameAs(old.Bounds)) throw new Rejected("position");
        if (keyboard && Focused(target, true) != old.Focus) throw new Rejected("focus");
        if (!keyboard && (Native.MonitorFromPoint(point, 0) == IntPtr.Zero
            || Native.GetAncestor(Native.WindowFromPoint(point), 2) != target.Handle))
            throw new Rejected("position");
        if (new[] { 0x01, 0x02, 0x04, 0x10, 0x11, 0x12, 0x5B, 0x5C }.Any(key => Native.GetAsyncKeyState(key) < 0))
            throw new Rejected("user_input");
        if (Native.GetForegroundWindow() != target.Handle) throw new Rejected("foreground");

        uint sent = Native.SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf(typeof(Native.Input)));
        if (sent == 0) throw new Rejected("rejected");
        if (sent != inputs.Count || Native.GetForegroundWindow() != target.Handle) throw new Rejected("unverified");
        return new { mutation_dispatched = true, pid = target.Pid, window_id = target.Handle.ToInt64() };
    }

    private static void CheckSensitiveFocus(IntPtr focus)
    {
        var className = new StringBuilder(128);
        Native.GetClassName(focus, className, className.Capacity);
        if (className.ToString().IndexOf("Edit", StringComparison.OrdinalIgnoreCase) >= 0
            && (Native.GetWindowLongPtr(focus, -16).ToInt64() & 0x20) != 0) throw new Rejected("protected"); // ES_PASSWORD
        try
        {
            var element = AutomationElement.FocusedElement;
            if (element == null) throw new Rejected("focus");
            if (element.Current.IsPassword) throw new Rejected("protected");
        }
        catch (ElementNotAvailableException) { throw new Rejected("focus"); }
        catch (COMException) { throw new Rejected("focus"); }
    }

    private static Native.Input MouseMove(Native.Point coord)
    {
        const uint flags = 0x0001 | 0x4000 | 0x8000; // MOVE | VIRTUALDESK | ABSOLUTE
        int width = Native.GetSystemMetrics(78), height = Native.GetSystemMetrics(79);
        int left = Native.GetSystemMetrics(76), top = Native.GetSystemMetrics(77);
        if (width < 1 || height < 1 || coord.X < left || coord.Y < top
            || coord.X >= left + width || coord.Y >= top + height) throw new Rejected("position");
        var move = Mouse(flags, 0);
        move.Data.Mouse.X = (int)(((coord.X - left) * 65536L + 32768) / width);
        move.Data.Mouse.Y = (int)(((coord.Y - top) * 65536L + 32768) / height);
        return move;
    }

    private static Native.Input Mouse(uint flags, uint data)
    {
        return new Native.Input { Data = new Native.InputData { Mouse = new Native.MouseInput { Flags = flags, Data = data } } };
    }

    private static Native.Input Key(ushort key, ushort scan, uint flags)
    {
        return new Native.Input { Type = 1, Data = new Native.InputData
            { Keyboard = new Native.KeyboardInput { VirtualKey = key, ScanCode = scan, Flags = flags } } };
    }

    private static readonly Dictionary<string, ushort> NamedKeys = new Dictionary<string, ushort>(StringComparer.OrdinalIgnoreCase)
    {
        { "Space", 0x20 }, { "Enter", 0x0D }, { "Escape", 0x1B }, { "Tab", 0x09 }, { "Backspace", 0x08 },
        { "Left", 0x25 }, { "Up", 0x26 }, { "Right", 0x27 }, { "Down", 0x28 },
        { "Home", 0x24 }, { "End", 0x23 }, { "PageUp", 0x21 }, { "PageDown", 0x22 },
        { "Delete", 0x2E }, { "Insert", 0x2D }
    };

    private static ushort VirtualKey(string name)
    {
        ushort code;
        if (NamedKeys.TryGetValue(name, out code)) return code;
        string upper = name.ToUpperInvariant();
        if (upper.Length == 1 && (upper[0] >= 'A' && upper[0] <= 'Z' || upper[0] >= '0' && upper[0] <= '9')) return upper[0];
        ushort number;
        if (upper.StartsWith("F", StringComparison.Ordinal) && UInt16.TryParse(upper.Substring(1), out number)
            && number >= 1 && number <= 11) return (ushort)(0x6F + number);
        throw new Rejected("arguments");
    }

    private static uint Integer(Dictionary<string, object> args, string key, uint minimum, uint maximum)
    {
        object value;
        if (!args.TryGetValue(key, out value) || !(value is int || value is long)) throw new Rejected("arguments");
        long number = Convert.ToInt64(value);
        if (number < minimum || number > maximum) throw new Rejected("arguments");
        return (uint)number;
    }

    private static string Text(Dictionary<string, object> args, string key, int limit)
    {
        object value;
        if (!args.TryGetValue(key, out value)) throw new Rejected("arguments");
        string text = value as string;
        if (String.IsNullOrEmpty(text) || text.Length > limit) throw new Rejected("arguments");
        return text;
    }

    private static string OptionalText(Dictionary<string, object> args, string key, int limit)
    {
        return args.ContainsKey(key) ? Text(args, key, limit) : null;
    }
}
