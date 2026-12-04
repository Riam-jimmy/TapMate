using System;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace TapMateInputHook
{
    internal static class Program
    {
        private const int WH_KEYBOARD_LL = 13;
        private const int WH_MOUSE_LL = 14;

        private const int WM_QUIT = 0x0012;
        private const int WM_KEYDOWN = 0x0100;
        private const int WM_KEYUP = 0x0101;
        private const int WM_SYSKEYDOWN = 0x0104;
        private const int WM_SYSKEYUP = 0x0105;

        private const int WM_MOUSEMOVE = 0x0200;
        private const int WM_LBUTTONDOWN = 0x0201;
        private const int WM_LBUTTONUP = 0x0202;
        private const int WM_RBUTTONDOWN = 0x0204;
        private const int WM_RBUTTONUP = 0x0205;
        private const int WM_MBUTTONDOWN = 0x0207;
        private const int WM_MBUTTONUP = 0x0208;
        private const int WM_MOUSEWHEEL = 0x020A;

        private const int SM_XVIRTUALSCREEN = 76;
        private const int SM_YVIRTUALSCREEN = 77;
        private const int SM_CXVIRTUALSCREEN = 78;
        private const int SM_CYVIRTUALSCREEN = 79;

        private delegate IntPtr HookProc(int nCode, IntPtr wParam, IntPtr lParam);

        [StructLayout(LayoutKind.Sequential)]
        private struct POINT
        {
            public int x;
            public int y;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct MSLLHOOKSTRUCT
        {
            public POINT pt;
            public uint mouseData;
            public uint flags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct KBDLLHOOKSTRUCT
        {
            public uint vkCode;
            public uint scanCode;
            public uint flags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct MSG
        {
            public IntPtr hwnd;
            public uint message;
            public IntPtr wParam;
            public IntPtr lParam;
            public uint time;
            public POINT pt;
        }

        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr SetWindowsHookExW(int idHook, HookProc lpfn, IntPtr hMod, uint dwThreadId);

        [DllImport("user32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool UnhookWindowsHookEx(IntPtr hhk);

        [DllImport("user32.dll")]
        private static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr GetModuleHandleW(string lpModuleName);

        [DllImport("user32.dll")]
        private static extern int GetMessageW(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool TranslateMessage(ref MSG lpMsg);

        [DllImport("user32.dll")]
        private static extern IntPtr DispatchMessageW(ref MSG lpMsg);

        [DllImport("user32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool PostThreadMessageW(uint idThread, uint Msg, IntPtr wParam, IntPtr lParam);

        [DllImport("kernel32.dll")]
        private static extern uint GetCurrentThreadId();

        [DllImport("user32.dll")]
        private static extern int GetSystemMetrics(int nIndex);

        // 静态持有委托引用，防止被 GC 回收导致回调崩溃
        private static HookProc _kbProc;
        private static HookProc _msProc;
        private static IntPtr _kbHook = IntPtr.Zero;
        private static IntPtr _msHook = IntPtr.Zero;

        private static readonly bool[] _keyState = new bool[256];
        private static readonly ConcurrentQueue<string> _queue = new ConcurrentQueue<string>();
        private static readonly AutoResetEvent _signal = new AutoResetEvent(false);
        private static readonly Stopwatch _mouseMoveTimer = Stopwatch.StartNew();
        private static long _lastMoveMs = -100;
        private static volatile bool _running = true;
        private static uint _mainThreadId;

        [STAThread]
        private static int Main()
        {
            Console.OutputEncoding = new UTF8Encoding(false);
            _mainThreadId = GetCurrentThreadId();

            Thread writerThread = new Thread(WriterLoop) { IsBackground = true };
            writerThread.Start();

            Thread stdinWatchThread = new Thread(WatchStdinLoop) { IsBackground = true };
            stdinWatchThread.Start();

            _kbProc = KeyboardHookCallback;
            _msProc = MouseHookCallback;

            using (Process curProcess = Process.GetCurrentProcess())
            using (ProcessModule curModule = curProcess.MainModule)
            {
                IntPtr hMod = GetModuleHandleW(curModule != null ? curModule.ModuleName : null);
                _kbHook = SetWindowsHookExW(WH_KEYBOARD_LL, _kbProc, hMod, 0);
                _msHook = SetWindowsHookExW(WH_MOUSE_LL, _msProc, hMod, 0);
            }

            if (_kbHook == IntPtr.Zero || _msHook == IntPtr.Zero)
            {
                CleanupHooks();
                return 1;
            }

            MSG msg;
            while (GetMessageW(out msg, IntPtr.Zero, 0, 0) > 0)
            {
                TranslateMessage(ref msg);
                DispatchMessageW(ref msg);
            }

            _running = false;
            _signal.Set();
            CleanupHooks();
            return 0;
        }

        private static void CleanupHooks()
        {
            if (_kbHook != IntPtr.Zero)
            {
                UnhookWindowsHookEx(_kbHook);
                _kbHook = IntPtr.Zero;
            }
            if (_msHook != IntPtr.Zero)
            {
                UnhookWindowsHookEx(_msHook);
                _msHook = IntPtr.Zero;
            }
        }

        private static void WatchStdinLoop()
        {
            try
            {
                while (Console.In.ReadLine() != null)
                {
                    // 仅监听 EOF 以在父进程退出时自动结束
                }
            }
            catch
            {
                // 忽略流读取异常并准备退出
            }

            _running = false;
            PostThreadMessageW(_mainThreadId, WM_QUIT, IntPtr.Zero, IntPtr.Zero);
        }

        private static void WriterLoop()
        {
            while (_running || !_queue.IsEmpty)
            {
                string line;
                if (_queue.TryDequeue(out line))
                {
                    try
                    {
                        Console.Out.WriteLine(line);
                        if (_queue.IsEmpty)
                        {
                            Console.Out.Flush();
                        }
                    }
                    catch
                    {
                        _running = false;
                        break;
                    }
                }
                else
                {
                    _signal.WaitOne(50);
                }
            }
        }

        private static void Enqueue(string jsonLine)
        {
            if (!_running) return;
            _queue.Enqueue(jsonLine);
            _signal.Set();
        }

        private static IntPtr KeyboardHookCallback(int nCode, IntPtr wParam, IntPtr lParam)
        {
            if (nCode >= 0)
            {
                int msg = wParam.ToInt32();
                KBDLLHOOKSTRUCT kb = (KBDLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(KBDLLHOOKSTRUCT));
                int vk = (int)(kb.vkCode & 0xFF);

                if (msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN)
                {
                    if (!_keyState[vk])
                    {
                        _keyState[vk] = true;
                        Enqueue("{\"t\":\"kd\",\"k\":" + vk.ToString(CultureInfo.InvariantCulture) + "}");
                    }
                }
                else if (msg == WM_KEYUP || msg == WM_SYSKEYUP)
                {
                    _keyState[vk] = false;
                    Enqueue("{\"t\":\"ku\",\"k\":" + vk.ToString(CultureInfo.InvariantCulture) + "}");
                }
            }

            return CallNextHookEx(_kbHook, nCode, wParam, lParam);
        }

        private static IntPtr MouseHookCallback(int nCode, IntPtr wParam, IntPtr lParam)
        {
            if (nCode >= 0)
            {
                int msg = wParam.ToInt32();
                MSLLHOOKSTRUCT ms = (MSLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(MSLLHOOKSTRUCT));

                switch (msg)
                {
                    case WM_MOUSEMOVE:
                    {
                        long now = _mouseMoveTimer.ElapsedMilliseconds;
                        if (now - _lastMoveMs >= 16)
                        {
                            _lastMoveMs = now;
                            int vx = GetSystemMetrics(SM_XVIRTUALSCREEN);
                            int vy = GetSystemMetrics(SM_YVIRTUALSCREEN);
                            int vw = Math.Max(1, GetSystemMetrics(SM_CXVIRTUALSCREEN));
                            int vh = Math.Max(1, GetSystemMetrics(SM_CYVIRTUALSCREEN));

                            double nx = (ms.pt.x - vx) / (double)vw;
                            double ny = (ms.pt.y - vy) / (double)vh;
                            if (nx < 0.0) nx = 0.0; else if (nx > 1.0) nx = 1.0;
                            if (ny < 0.0) ny = 0.0; else if (ny > 1.0) ny = 1.0;

                            Enqueue(string.Format(
                                CultureInfo.InvariantCulture,
                                "{{\"t\":\"mm\",\"x\":{0:0.000},\"y\":{1:0.000}}}",
                                nx,
                                ny
                            ));
                        }
                        break;
                    }
                    case WM_LBUTTONDOWN:
                        Enqueue("{\"t\":\"md\",\"b\":\"l\"}");
                        break;
                    case WM_LBUTTONUP:
                        Enqueue("{\"t\":\"mu\",\"b\":\"l\"}");
                        break;
                    case WM_RBUTTONDOWN:
                        Enqueue("{\"t\":\"md\",\"b\":\"r\"}");
                        break;
                    case WM_RBUTTONUP:
                        Enqueue("{\"t\":\"mu\",\"b\":\"r\"}");
                        break;
                    case WM_MBUTTONDOWN:
                        Enqueue("{\"t\":\"md\",\"b\":\"m\"}");
                        break;
                    case WM_MBUTTONUP:
                        Enqueue("{\"t\":\"mu\",\"b\":\"m\"}");
                        break;
                    case WM_MOUSEWHEEL:
                    {
                        short delta = (short)((ms.mouseData >> 16) & 0xFFFF);
                        int dir = delta >= 0 ? 1 : -1;
                        Enqueue("{\"t\":\"mw\",\"d\":" + dir.ToString(CultureInfo.InvariantCulture) + "}");
                        break;
                    }
                }
            }

            return CallNextHookEx(_msHook, nCode, wParam, lParam);
        }
    }
}
