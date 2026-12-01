using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using System.Windows.Forms;

/// <summary>
/// 應用程式啟動時的畫面：檢查與啟動本機服務、建立瀏覽元件的這段時間，網頁還沒載入，由外殼自己畫。
/// 版面、顏色與步驟清單的樣子對齊網頁端的啟動畫面（desktop/ui/index.html 的 #boot），網頁接手時畫面不會跳。
/// </summary>
internal sealed class BootSplash : Control
{
    internal enum StepState { Pending, Active, Done, Failed }

    private readonly string[] labels;
    private readonly StepState[] states;
    private readonly string?[] notes;
    private readonly Timer timer = new() { Interval = 33 };
    private readonly Stopwatch clock = Stopwatch.StartNew();
    private readonly bool animated = AnimationsEnabled();
    private readonly bool dark;
    /// <summary>網頁端啟動畫面（index.html 的 .boot__steps）的步驟列數，用來對齊兩個畫面的位置。</summary>
    private const int WebRows = 8;
    private string status;
    private string? failure;

    // 顏色對齊 index.html 的 --boot-* 與 style.css 的 token
    private Color Bg => dark ? Color.FromArgb(9, 9, 11) : Color.FromArgb(236, 234, 228);
    private Color Ink => dark ? Color.FromArgb(243, 242, 238) : Color.FromArgb(19, 19, 21);
    private Color Ink2 => dark ? Color.FromArgb(166, 165, 161) : Color.FromArgb(86, 86, 91);
    private Color Ink3 => dark ? Color.FromArgb(132, 131, 127) : Color.FromArgb(106, 105, 102);
    private Color Line => dark ? Color.FromArgb(23, 255, 255, 255) : Color.FromArgb(33, 18, 18, 22);
    private Color LineStrong => dark ? Color.FromArgb(56, 255, 255, 255) : Color.FromArgb(87, 18, 18, 22);
    private Color Accent => dark ? Color.FromArgb(63, 213, 242) : Color.FromArgb(10, 127, 159);
    private Color Bad => dark ? Color.FromArgb(255, 107, 107) : Color.FromArgb(210, 58, 58);
    internal Color Background => Bg;

    internal BootSplash(bool dark, string status, params string[] steps)
    {
        this.dark = dark;
        this.status = status;
        labels = steps;
        states = new StepState[steps.Length];
        notes = new string?[steps.Length];
        SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);
        Dock = DockStyle.Fill;
        BackColor = Bg;
        AccessibleName = "正在啟動 AI 產圖工作室";
        timer.Tick += (_, _) => Invalidate();
        if (animated) timer.Start();
    }

    /// <summary>開始第 index 步：標成進行中，上方的狀態文字換成「正在…」。</summary>
    internal void Begin(int index)
    {
        states[index] = StepState.Active;
        status = "正在" + labels[index] + "…";
        AccessibleDescription = status;
        Invalidate();
    }

    /// <summary>第 index 步完成；note 是顯示在右側的補充（例如「已在執行」）。</summary>
    internal void Finish(int index, string? note = null)
    {
        states[index] = StepState.Done;
        notes[index] = note;
        Invalidate();
    }

    /// <summary>卡住：把進行中的步驟標成失敗，狀態文字換成失敗標題，下方顯示原因。</summary>
    internal void Fail(string title, string message)
    {
        for (int i = 0; i < states.Length; i++) if (states[i] == StepState.Active) states[i] = StepState.Failed;
        status = title;
        failure = message;
        timer.Stop();
        Invalidate();
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) timer.Dispose();
        base.Dispose(disposing);
    }

    private float Ratio => DeviceDpi / 96f;
    private int Px(float n) => (int)Math.Round(n * Ratio);
    private Font Sized(float px, FontStyle style = FontStyle.Regular, string family = "Microsoft JhengHei UI") =>
        new(family, Math.Max(1f, px * Ratio), style, GraphicsUnit.Pixel);

    /// <summary>斜切 10 度的平行四邊形（左下、右下不動，上緣往右推）。</summary>
    private static PointF[] Slanted(float x, float y, float w, float h)
    {
        float lean = h * 0.1763f; // tan(10°)
        return new[] { new PointF(x + lean, y), new PointF(x + w + lean, y), new PointF(x + w, y + h), new PointF(x, y + h) };
    }

    /// <summary>0→1→0 來回的節拍，period 是單程的秒數。</summary>
    private float Pulse(double period)
    {
        if (!animated) return 0.6f;
        double t = clock.Elapsed.TotalSeconds / period % 2;
        double x = t <= 1 ? t : 2 - t;
        return (float)(x * x * (3 - 2 * x));
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.Clear(Bg);
        g.SmoothingMode = SmoothingMode.AntiAlias;

        int width = Math.Min(Px(460), Math.Max(Px(200), ClientSize.Width - Px(48)));
        int rowH = Px(21), rowGap = Px(5);
        int listH = labels.Length * rowH + (labels.Length - 1) * rowGap;
        using var titleFont = Sized(20, FontStyle.Bold);
        using var bodyFont = Sized(14);
        int statusH = failure == null ? Px(22) : Px(28);
        int failH = 0;
        if (failure != null)
            failH = Px(14) + TextRenderer.MeasureText(g, failure, bodyFont, new Size(width, 0), TextFormatFlags.WordBreak | TextFormatFlags.NoPadding).Height;
        // 垂直位置比照網頁端啟動畫面的高度（它有 WebRows 列步驟）來置中：網頁接手時品牌與進度條停在同一個位置，只有清單換內容
        int webList = WebRows * rowH + (WebRows - 1) * rowGap;
        int total = Px(31) + Px(26) + Px(5) + Px(12) + Px(22) + Px(18) + 1 + Px(14) + Math.Max(listH + failH, webList);
        int x = (ClientSize.Width - width) / 2;
        int y = Math.Max(Px(16), (ClientSize.Height - total) / 2);

        // 品牌：兩格斜切的標誌（讀取時空心那一格來回亮起）與名稱
        using (var accent = new SolidBrush(Accent))
        using (var outline = new Pen(Ink, 1f))
        {
            float markH = Px(24), markW = Px(9), markY = y + (Px(31) - markH) / 2f;
            g.FillPolygon(accent, Slanted(x, markY, markW, markH));
            var second = Slanted(x + markW + Px(3), markY, markW, markH);
            if (failure == null)
                using (var glow = new SolidBrush(Color.FromArgb((int)(153 * Pulse(1.1)), Accent))) g.FillPolygon(glow, second);
            g.DrawPolygon(outline, second);
        }
        int textX = x + Px(9 + 3 + 9) + Px(18);
        using (var nameFont = Sized(16, FontStyle.Bold))
        using (var subFont = Sized(10, FontStyle.Bold, "Segoe UI"))
        {
            TextRenderer.DrawText(g, "AI 產圖工作室", nameFont, new Rectangle(textX, y, width, Px(20)), Ink, TextFormatFlags.NoPadding | TextFormatFlags.Left | TextFormatFlags.VerticalCenter);
            TextRenderer.DrawText(g, "A I   I M A G E   S T U D I O", subFont, new Rectangle(textX, y + Px(19), width, Px(13)), Ink3, TextFormatFlags.NoPadding | TextFormatFlags.Left | TextFormatFlags.VerticalCenter);
        }
        y += Px(31) + Px(26);

        // 進度條：還不知道總長，一段主色來回掃過；失敗時停住變紅
        var track = new Rectangle(x, y, width, Px(5));
        using (var trackBrush = new SolidBrush(Line)) g.FillRectangle(trackBrush, track);
        var clip = g.Save();
        g.SetClip(track);
        if (failure != null)
        {
            using var bad = new SolidBrush(Bad);
            g.FillRectangle(bad, x, y, width * 0.15f, track.Height);
        }
        else
        {
            float seg = width * 0.38f;
            double t = animated ? clock.Elapsed.TotalSeconds / 1.3 % 1 : 0.36;
            double eased = t * t * (3 - 2 * t);
            using var accent = new SolidBrush(Accent);
            g.FillRectangle(accent, x - seg + (float)(eased * (width + seg)), y, seg, track.Height);
        }
        g.Restore(clip);
        y += Px(5) + Px(12);

        // 目前在做什麼
        if (failure == null)
            TextRenderer.DrawText(g, status, bodyFont, new Rectangle(x, y, width, statusH), Ink2, TextFormatFlags.NoPadding | TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis);
        else
            TextRenderer.DrawText(g, status, titleFont, new Rectangle(x, y, width, statusH), Ink, TextFormatFlags.NoPadding | TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis);
        y += statusH + Px(18);
        using (var rule = new Pen(Line, 1f)) g.DrawLine(rule, x, y, x + width, y);
        y += 1 + Px(14);

        // 步驟清單：做完的實心、進行中的閃動、還沒做的空心
        using var stepFont = Sized(13);
        using var noteFont = Sized(12, FontStyle.Regular, "Segoe UI");
        for (int i = 0; i < labels.Length; i++)
        {
            var state = states[i];
            float box = Px(10), boxY = y + (rowH - box) / 2f;
            var marker = Slanted(x, boxY, box, box);
            Color edge = state switch { StepState.Pending => LineStrong, StepState.Failed => Bad, _ => Accent };
            int fill = state switch { StepState.Done => 255, StepState.Failed => 255, StepState.Active => (int)(255 * Pulse(0.9)), _ => 0 };
            if (fill > 0) using (var brush = new SolidBrush(Color.FromArgb(fill, state == StepState.Failed ? Bad : Accent))) g.FillPolygon(brush, marker);
            using (var pen = new Pen(edge, 1f)) g.DrawPolygon(pen, marker);

            Color ink = state switch { StepState.Active => Ink, StepState.Done => Ink2, StepState.Failed => Bad, _ => Ink3 };
            var row = new Rectangle(x + Px(24), y, width - Px(24), rowH);
            TextRenderer.DrawText(g, labels[i], stepFont, row, ink, TextFormatFlags.NoPadding | TextFormatFlags.Left | TextFormatFlags.VerticalCenter);
            if (notes[i] != null)
                TextRenderer.DrawText(g, notes[i], noteFont, row, Ink3, TextFormatFlags.NoPadding | TextFormatFlags.Right | TextFormatFlags.VerticalCenter);
            y += rowH + rowGap;
        }

        if (failure != null)
            TextRenderer.DrawText(g, failure, bodyFont, new Rectangle(x, y - rowGap + Px(14), width, failH), Ink2, TextFormatFlags.WordBreak | TextFormatFlags.NoPadding);
    }

    [DllImport("user32.dll")] private static extern bool SystemParametersInfo(uint action, uint param, ref bool value, uint flags);

    /// <summary>Windows「動畫效果」關閉時不播動畫，和網頁端的精簡動態一致。</summary>
    private static bool AnimationsEnabled()
    {
        bool enabled = true;
        try { SystemParametersInfo(0x1042 /* SPI_GETCLIENTAREAANIMATION */, 0, ref enabled, 0); } catch (EntryPointNotFoundException) { }
        return enabled;
    }
}
