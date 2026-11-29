using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;

internal sealed class ChromeButton : Button
{
    internal string Glyph { get; set; } = "";
    internal bool Active { get; set; }
    internal bool Dark { get; set; }
    internal Color Accent { get; set; } = Color.FromArgb(29,112,150);
    internal bool IsTab => Glyph == "tab";
    internal bool IsTabClose => Glyph == "tab-close";
    private bool over;
    private bool leftPressed;

    protected override void WndProc(ref Message m)
    {
        // Track the native press and release together when focus moves out of WebView2.
        const int LeftDown = 0x0201, LeftUp = 0x0202, LeftDoubleClick = 0x0203;
        if (m.Msg == LeftDown || m.Msg == LeftDoubleClick)
        {
            Focus();
            Capture = true;
            leftPressed = Capture;
            return;
        }
        if (m.Msg == LeftUp && leftPressed)
        {
            var coords = m.LParam.ToInt64();
            var released = new Point((short)coords, (short)(coords >> 16));
            bool activate = Capture && ClientRectangle.Contains(released);
            leftPressed = false;
            Capture = false;
            if (activate) PerformClick();
            return;
        }
        if (m.Msg == 0x001F && leftPressed) // WM_CANCELMODE
        {
            leftPressed = false;
            Capture = false;
        }
        base.WndProc(ref m);
    }

    protected override void OnMouseCaptureChanged(EventArgs e)
    {
        if (!Capture) leftPressed = false;
        base.OnMouseCaptureChanged(e);
    }

    internal ChromeButton(string glyph, string name)
    {
        Glyph = glyph;
        AccessibleName = name;
        TabStop = true;
        FlatStyle = FlatStyle.Flat;
        FlatAppearance.BorderSize = 0;
        Margin = Padding.Empty;
        SetStyle(ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);
    }
    protected override void OnMouseEnter(EventArgs e) { over = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { over = false; Invalidate(); base.OnMouseLeave(e); }
    private static GraphicsPath Rounded(RectangleF r,float radius)
    {
        var p=new GraphicsPath();float d=radius*2;
        p.AddArc(r.Left,r.Top,d,d,180,90);p.AddArc(r.Right-d,r.Top,d,d,270,90);
        p.AddArc(r.Right-d,r.Bottom-d,d,d,0,90);p.AddArc(r.Left,r.Bottom-d,d,d,90,90);p.CloseFigure();return p;
    }
    protected override void OnPaint(PaintEventArgs e)
    {
        var g=e.Graphics;g.SmoothingMode=SmoothingMode.AntiAlias;
        var scale=DeviceDpi/96f;
        g.Clear(IsTabClose&&Active?(Dark?Color.FromArgb(47,57,72):Color.FromArgb(252,253,255)):(Parent?.BackColor ?? SystemColors.Control));
        g.ScaleTransform(scale,scale);
        float w=Width/scale,h=Height/scale, x=(int)(w/2)+.5f,y=(int)(h/2)+.5f;
        Color ink=Dark?Color.FromArgb(227,235,245):Color.FromArgb(44,57,76);
        Color surface=Dark?Color.FromArgb(47,57,72):Color.FromArgb(252,253,255);
        Color hover=Dark?Color.FromArgb(54,65,81):Color.FromArgb(217,227,240);
        if(IsTab){
            if(Active||over){
                using var p=Rounded(new RectangleF(0,3,w,h+8),8);
                using var b=new SolidBrush(Active?surface:hover);g.FillPath(b,p);
            }else{using var divider=new Pen(Color.FromArgb(70,130,143,160));g.DrawLine(divider,w-1,10,w-1,h-9);}
            using var mark=new Pen(Accent,1.8f);g.DrawRectangle(mark,13,y-6,12,12);
            g.DrawLines(mark,new[]{new PointF(15,y+4),new PointF(18,y),new PointF(20,y+2),new PointF(23,y-2)});
            g.ResetTransform();
            TextRenderer.DrawText(g,Text,Font,new Rectangle((int)(34*scale),0,Math.Max(1,Width-(int)(47*scale)),Height),
               ink,TextFormatFlags.VerticalCenter|TextFormatFlags.EndEllipsis|TextFormatFlags.NoPrefix|TextFormatFlags.SingleLine);
        }else{
            if(over){using var b=new SolidBrush(Glyph=="close"?Color.FromArgb(205,54,69):hover);
                using var p=Rounded(new RectangleF(2,3,w-4,h-6),4);g.FillPath(b,p);}
            using var pen=new Pen(over&&Glyph=="close"?Color.White:ink,1.15f);
            switch(Glyph){
                case "menu":
                    g.DrawRectangle(pen,x-7,y-6,14,12);g.DrawLine(pen,x-3,y-6,x-3,y+6);g.DrawLine(pen,x,y-2,x+4,y-2);break;
                case "plus":g.DrawLine(pen,x-5,y,x+5,y);g.DrawLine(pen,x,y-5,x,y+5);break;
                case "min":g.DrawLine(pen,x-5,y,x+5,y);break;
                case "max":g.DrawRectangle(pen,x-4.5f,y-4.5f,9,9);break;
                case "restore":g.DrawRectangle(pen,x-5,y-2.5f,8,7.5f);g.DrawLines(pen,new[]{new PointF(x-3,y-4.5f),new PointF(x+5,y-4.5f),new PointF(x+5,y+3)});break;
                default:
                    float d=IsTabClose?3:4.5f;g.DrawLine(pen,x-d,y-d,x+d,y+d);g.DrawLine(pen,x-d,y+d,x+d,y-d);break;
            }
            g.ResetTransform();
        }
        if(Focused&&ShowFocusCues)ControlPaint.DrawFocusRectangle(g,Rectangle.Inflate(ClientRectangle,-4,-4),ink,BackColor);
    }
}

