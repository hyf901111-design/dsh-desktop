using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Threading;

internal static class FactorySandbox
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct StartupInfo
    {
        public int Size;
        public string Reserved, Desktop, Title;
        public int X, Y, XSize, YSize, XCount, YCount, Fill, Flags;
        public short Show, ReservedSize;
        public IntPtr ReservedData, Input, Output, Error;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct StartupInfoEx
    {
        public StartupInfo Startup;
        public IntPtr Attributes;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct ProcessInfo
    {
        public IntPtr Process, Thread;
        public int Pid, ThreadId;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct BasicJobLimits
    {
        public long ProcessTime, JobTime;
        public uint Flags;
        public UIntPtr MinimumWorkingSet, MaximumWorkingSet;
        public uint ActiveProcesses;
        public UIntPtr Affinity;
        public uint Priority, Scheduling;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct ExtendedJobLimits
    {
        public BasicJobLimits Basic;
        public ulong ReadOps, WriteOps, OtherOps, ReadBytes, WriteBytes, OtherBytes;
        public UIntPtr ProcessMemory, JobMemory, PeakProcessMemory, PeakJobMemory;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct JobAccounting
    {
        public long UserTime, KernelTime, PeriodUserTime, PeriodKernelTime;
        public uint PageFaults, TotalProcesses, ActiveProcesses, TerminatedProcesses;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct SecurityCapabilities
    {
        public IntPtr Sid, Capabilities;
        public int Count, Reserved;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct SidAndAttributes
    {
        public IntPtr Sid;
        public int Attributes;
    }

    [DllImport("userenv.dll", CharSet = CharSet.Unicode)]
    private static extern int DeriveAppContainerSidFromAppContainerName(string name, out IntPtr sid);
    [DllImport("userenv.dll", CharSet = CharSet.Unicode)]
    private static extern int CreateAppContainerProfile(string name, string displayName, string description, IntPtr capabilities, uint count, out IntPtr sid);
    [DllImport("userenv.dll", CharSet = CharSet.Unicode)]
    private static extern int DeleteAppContainerProfile(string name);
    [DllImport("advapi32.dll")]
    private static extern IntPtr FreeSid(IntPtr sid);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool ConvertStringSecurityDescriptorToSecurityDescriptor(string value, uint revision, out IntPtr descriptor, IntPtr size);
    [DllImport("advapi32.dll", SetLastError = true)]
    private static extern bool GetSecurityDescriptorSacl(IntPtr descriptor, out bool present, out IntPtr acl, out bool defaulted);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode)]
    private static extern int SetNamedSecurityInfo(string name, int kind, int info, IntPtr owner, IntPtr group, IntPtr dacl, IntPtr sacl);
    [DllImport("kernel32.dll")]
    private static extern IntPtr LocalFree(IntPtr ptr);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr GetStdHandle(int id);
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern IntPtr CreateFile(string path, uint access, uint sharing, IntPtr security, uint disposition, uint flags, IntPtr template);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool SetHandleInformation(IntPtr handle, uint mask, uint flags);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr GetCurrentProcess();
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool DuplicateHandle(IntPtr process, IntPtr source, IntPtr target, out IntPtr duplicate, uint access, bool inherit, uint options);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool ProcessIdToSessionId(int pid, out uint session);
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern IntPtr CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool SetInformationJobObject(IntPtr job, int information, ref ExtendedJobLimits value, int size);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool QueryInformationJobObject(IntPtr job, int information, out JobAccounting value, int size, IntPtr returned);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool TerminateJobObject(IntPtr job, uint code);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool InitializeProcThreadAttributeList(IntPtr list, int count, int flags, ref IntPtr size);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool UpdateProcThreadAttribute(IntPtr list, uint flags, IntPtr attribute, IntPtr value, IntPtr size, IntPtr old, IntPtr oldSize);
    [DllImport("kernel32.dll")]
    private static extern void DeleteProcThreadAttributeList(IntPtr list);
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool CreateProcess(string executable, StringBuilder command, IntPtr processSecurity, IntPtr threadSecurity, bool inheritHandles, uint flags, IntPtr environment, string cwd, ref StartupInfoEx startup, out ProcessInfo process);
    [DllImport("advapi32.dll", SetLastError = true)]
    private static extern bool OpenProcessToken(IntPtr process, uint access, out IntPtr token);
    [DllImport("advapi32.dll", SetLastError = true)]
    private static extern bool GetTokenInformation(IntPtr token, int information, IntPtr buffer, int size, out int needed);
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode, ExactSpelling = true)]
    private static extern bool GetAppContainerNamedObjectPath(IntPtr token, IntPtr sid, int size, StringBuilder path, out int needed);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool IsProcessInJob(IntPtr process, IntPtr job, out bool result);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern uint ResumeThread(IntPtr thread);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GetExitCodeProcess(IntPtr process, out int code);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern uint WaitForMultipleObjects(uint count, IntPtr[] handles, bool all, uint timeout);

    private static void Require(bool success, string operation)
    {
        if (!success) throw new Win32Exception(Marshal.GetLastWin32Error(), operation);
    }

    private static void CheckSidName(string name)
    {
        if (!System.Text.RegularExpressions.Regex.IsMatch(name, @"^EWork.Factory\.[a-f0-9]{32}$"))
            throw new ArgumentException("Invalid factory sandbox identity.");
    }

    private static void SetDirectoryAccess(IntPtr sid, bool writable, bool revoke, string path)
    {
        FileAttributes attributes = File.GetAttributes(path);
        if ((attributes & FileAttributes.ReparsePoint) != 0 || (attributes & FileAttributes.Directory) == 0)
            throw new IOException("Sandbox grants require a real directory.");
        var access = Directory.GetAccessControl(path, AccessControlSections.Access);
        var rule = new FileSystemAccessRule(new SecurityIdentifier(sid),
            writable ? FileSystemRights.Modify : FileSystemRights.ReadAndExecute,
            InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit, PropagationFlags.None, AccessControlType.Allow);
        if (revoke) access.RemoveAccessRuleSpecific(rule);
        else access.AddAccessRule(rule);
        Directory.SetAccessControl(path, access);
        if (!writable || revoke) return;
        IntPtr descriptor;
        Require(ConvertStringSecurityDescriptorToSecurityDescriptor("S:(ML;OICI;NW;;;LW)", 1, out descriptor, IntPtr.Zero),
            "Create sandbox integrity label");
        try
        {
            bool present, defaulted;
            IntPtr acl;
            Require(GetSecurityDescriptorSacl(descriptor, out present, out acl, out defaulted) && present, "Read sandbox integrity label");
            int error = SetNamedSecurityInfo(path, 1, 0x10, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, acl);
            if (error != 0) throw new Win32Exception(error, "Apply sandbox integrity label");
        }
        finally { LocalFree(descriptor); }
    }

    private static string Quote(string argument)
    {
        return "\"" + System.Text.RegularExpressions.Regex.Replace(argument, "(\\\\*)(\"|$)", match => {
            return match.Groups[1].Value + match.Groups[1].Value + (match.Groups[2].Value.Length != 0 ? "\\\"" : "");
        }) + "\"";
    }

    private static IntPtr CopyStandardHandle(int id)
    {
        IntPtr handle;
        Require(DuplicateHandle(GetCurrentProcess(), GetStdHandle(id), GetCurrentProcess(), out handle, 0, true, 2),
            "Duplicate sandbox standard handle");
        return handle;
    }

    private sealed class Attributes : IDisposable
    {
        public IntPtr List;
        private readonly System.Collections.Generic.List<IntPtr> memory = new System.Collections.Generic.List<IntPtr>();
        public Attributes(int count)
        {
            IntPtr size = IntPtr.Zero;
            InitializeProcThreadAttributeList(IntPtr.Zero, count, 0, ref size);
            List = Marshal.AllocHGlobal(size);
            if (!InitializeProcThreadAttributeList(List, count, 0, ref size))
            {
                int error = Marshal.GetLastWin32Error();
                Marshal.FreeHGlobal(List);
                throw new Win32Exception(error, "Initialize sandbox attributes");
            }
        }
        public IntPtr Allocate<T>(T value) where T : struct
        {
            var address = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(T)));
            memory.Add(address);
            Marshal.StructureToPtr(value, address, false);
            return address;
        }
        public IntPtr PointerArray(params IntPtr[] values)
        {
            var address = Marshal.AllocHGlobal(values.Length * IntPtr.Size);
            memory.Add(address);
            Marshal.Copy(values, 0, address, values.Length);
            return address;
        }
        public void Add(int id, IntPtr value, int size)
        {
            Require(UpdateProcThreadAttribute(List, 0, new IntPtr(id), value, new IntPtr(size), IntPtr.Zero, IntPtr.Zero),
                "Set sandbox attribute " + id.ToString("x"));
        }
        public void Dispose()
        {
            DeleteProcThreadAttributeList(List);
            Marshal.FreeHGlobal(List);
            foreach (var value in memory) Marshal.FreeHGlobal(value);
        }
    }

    private static string VerifyToken(ProcessInfo process, IntPtr sid, string pipe)
    {
        IntPtr token;
        Require(OpenProcessToken(process.Process, 8, out token), "Open sandbox token");
        var buffer = Marshal.AllocHGlobal(1024);
        try
        {
            int needed;
            Require(GetTokenInformation(token, 29, buffer, 1024, out needed) && Marshal.ReadInt32(buffer) == 1,
                "Verify sandbox type");
            Require(GetTokenInformation(token, 31, buffer, 1024, out needed), "Read sandbox identity");
            if (!new SecurityIdentifier(sid).Equals(new SecurityIdentifier(Marshal.ReadIntPtr(buffer))))
                throw new InvalidOperationException("Process identity does not match the sandbox.");
            if (pipe == "-") return null;
            var path = new StringBuilder(1024);
            Require(GetAppContainerNamedObjectPath(token, IntPtr.Zero, path.Capacity, path, out needed), "Locate sandbox named-pipe scope");
            uint session;
            Require(ProcessIdToSessionId(process.Pid, out session), "Read sandbox session");
            return @"\\.\pipe\Sessions\" + session + @"\" + path + @"\" + pipe;
        }
        finally { Marshal.FreeHGlobal(buffer); CloseHandle(token); }
    }

    private static IntPtr ChildEnvironment()
    {
        const string prefix = "EWORK_FACTORY_CHILD_";
        var variables = new System.Collections.Generic.SortedDictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (System.Collections.DictionaryEntry entry in Environment.GetEnvironmentVariables())
        {
            var key = (string)entry.Key;
            if (key.StartsWith(prefix, StringComparison.Ordinal)) variables.Add(key.Substring(prefix.Length), (string)entry.Value);
        }
        var block = new StringBuilder();
        foreach (var entry in variables) block.Append(entry.Key).Append('=').Append(entry.Value).Append('\0');
        block.Append('\0');
        return Marshal.StringToHGlobalUni(block.ToString());
    }

    private static void DrainJob(IntPtr job)
    {
        Require(TerminateJobObject(job, 125), "Stop remaining sandbox workers");
        for (int attempt = 0; attempt < 250; attempt++)
        {
            JobAccounting accounting;
            Require(QueryInformationJobObject(job, 1, out accounting, Marshal.SizeOf(typeof(JobAccounting)), IntPtr.Zero),
                "Check sandbox worker shutdown");
            if (accounting.ActiveProcesses == 0) return;
            Thread.Sleep(20);
        }
        throw new InvalidOperationException("Timed out waiting for sandbox workers to exit.");
    }

    private static int Run(IntPtr sid, bool online, int parentPid, string pipe, string cwd, string[] arguments)
    {
        IntPtr parent = IntPtr.Zero, job = IntPtr.Zero, input = IntPtr.Zero, output = IntPtr.Zero, error = IntPtr.Zero;
        IntPtr capability = IntPtr.Zero, environment = IntPtr.Zero;
        var process = new ProcessInfo();
        try
        {
            parent = OpenProcess(0x100000, false, parentPid); // SYNCHRONIZE only
            Require(parent != IntPtr.Zero, "Watch sandbox owner");
            job = CreateJobObject(IntPtr.Zero, null);
            Require(job != IntPtr.Zero, "Create sandbox job");
            var limits = new ExtendedJobLimits {
                Basic = new BasicJobLimits { Flags = 0x2000 | 0x200 | 0x8, ActiveProcesses = 64 },
                JobMemory = new UIntPtr(4UL * 1024 * 1024 * 1024)
            };
            Require(SetInformationJobObject(job, 9, ref limits, Marshal.SizeOf(limits)), "Limit sandbox process tree");

            // The launcher reads its control pipe synchronously. Sharing that
            // handle with Node would block the child's stdin metadata queries.
            input = CreateFile(@"\\.\NUL", 0x80000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
            Require(input != new IntPtr(-1), "Open empty sandbox stdin");
            Require(SetHandleInformation(input, 1, 1), "Mark sandbox stdin inheritable");
            output = CopyStandardHandle(-11);
            error = CopyStandardHandle(-12);
            using (var attributes = new Attributes(3))
            {
                var capabilities = new SecurityCapabilities { Sid = sid };
                if (online)
                {
                    // Internet Client only. Windows continues to deny loopback and private-network access.
                    var internet = new SecurityIdentifier("S-1-15-3-1");
                    var bytes = new byte[internet.BinaryLength];
                    internet.GetBinaryForm(bytes, 0);
                    capability = Marshal.AllocHGlobal(bytes.Length);
                    Marshal.Copy(bytes, 0, capability, bytes.Length);
                    capabilities.Capabilities = attributes.Allocate(new SidAndAttributes { Sid = capability, Attributes = 4 });
                    capabilities.Count = 1;
                }
                attributes.Add(0x20009, attributes.Allocate(capabilities), Marshal.SizeOf(capabilities)); // SECURITY_CAPABILITIES
                attributes.Add(0x2000d, attributes.PointerArray(job), IntPtr.Size); // JOB_LIST
                attributes.Add(0x20002, attributes.PointerArray(input, output, error), 3 * IntPtr.Size); // HANDLE_LIST
                var startup = new StartupInfoEx {
                    Startup = new StartupInfo { Size = Marshal.SizeOf(typeof(StartupInfoEx)), Flags = 0x100,
                        Input = input, Output = output, Error = error },
                    Attributes = attributes.List
                };
                environment = ChildEnvironment();
                var command = new StringBuilder(string.Join(" ", Array.ConvertAll(arguments, Quote)));
                Require(CreateProcess(arguments[0], command, IntPtr.Zero, IntPtr.Zero, true,
                    0x80000 | 0x8000000 | 0x400 | 0x4, environment, cwd, ref startup, out process), "Create isolated Node process");
                string pipePath = VerifyToken(process, sid, pipe);
                bool assigned;
                Require(IsProcessInJob(process.Process, job, out assigned) && assigned, "Verify sandbox job ownership");
                if (pipePath != null) Console.WriteLine("EWORK_FACTORY_PIPE " + pipePath);
                using (var cancel = new EventWaitHandle(false, EventResetMode.ManualReset))
                {
                    var watcher = new Thread(() => {
                        try { Console.OpenStandardInput().ReadByte(); }
                        catch (IOException) { }
                        try { cancel.Set(); }
                        catch (ObjectDisposedException) { }
                    });
                    watcher.IsBackground = true;
                    watcher.Start();
                    Require(ResumeThread(process.Thread) != uint.MaxValue, "Start isolated Node process");
                    uint ended = WaitForMultipleObjects(3, new[] { process.Process, parent, cancel.SafeWaitHandle.DangerousGetHandle() },
                        false, uint.MaxValue);
                    Require(ended <= 2, "Wait for isolated Node process");
                    int code = 1;
                    if (ended == 0) Require(GetExitCodeProcess(process.Process, out code), "Read isolated process result");
                    DrainJob(job);
                    return code;
                }
            }
        }
        finally
        {
            // The job handle is never inherited. Closing it terminates every remaining worker.
            Close(job); Close(process.Thread); Close(process.Process); Close(parent);
            Close(input); Close(output); Close(error);
            if (capability != IntPtr.Zero) Marshal.FreeHGlobal(capability);
            if (environment != IntPtr.Zero) Marshal.FreeHGlobal(environment);
        }
    }

    private static void Close(IntPtr handle) { if (handle != IntPtr.Zero && handle != new IntPtr(-1)) CloseHandle(handle); }

    public static int Main(string[] args)
    {
        try
        {
            if (args.Length < 2) throw new ArgumentException("Missing sandbox command.");
            CheckSidName(args[1]);
            IntPtr sid;
            Marshal.ThrowExceptionForHR(DeriveAppContainerSidFromAppContainerName(args[1], out sid));
            try
            {
                if ((args[0] == "grant" || args[0] == "revoke") && args.Length == 4 && (args[2] == "read" || args[2] == "write"))
                {
                    SetDirectoryAccess(sid, args[2] == "write", args[0] == "revoke", args[3]);
                    return 0;
                }
                if (args[0] == "run" && args.Length >= 7 && (args[2] == "offline" || args[2] == "install"))
                {
                    if (args[4] != "-" && !System.Text.RegularExpressions.Regex.IsMatch(args[4], @"^EWork-Next-[a-f0-9]{32}$"))
                        throw new ArgumentException("Invalid sandbox pipe name.");
                    var command = new string[args.Length - 6];
                    Array.Copy(args, 6, command, 0, command.Length);
                    IntPtr profileSid;
                    Marshal.ThrowExceptionForHR(CreateAppContainerProfile(args[1], "EWork App Factory", "Temporary app build or preview", IntPtr.Zero, 0, out profileSid));
                    try { return Run(profileSid, args[2] == "install", int.Parse(args[3]), args[4], args[5], command); }
                    finally { FreeSid(profileSid); DeleteAppContainerProfile(args[1]); }
                }
                throw new ArgumentException("Invalid sandbox command.");
            }
            finally { FreeSid(sid); }
        }
        catch (Exception error)
        {
            var windows = error as Win32Exception;
            Console.Error.WriteLine("EWork AppContainer: " + error.Message + (windows == null ? "" : " (" + windows.NativeErrorCode + ")"));
            return 125;
        }
    }
}
