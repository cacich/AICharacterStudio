using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal static class Program
{
    [STAThread]
    private static void Main()
    {
        Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new StudioWindow());
    }
}

internal sealed class StudioWindow : Form
{
    private const string Backend="http://127.0.0.1:8190";
    private const string Lobby=Backend+"/desktop/#/";
    private const string Demo="https://studio-app.example/index.html#/";
    private readonly Panel strip=new(){Dock=DockStyle.Top};
    private readonly Panel pages=new(){Dock=DockStyle.Fill};
    private static readonly string NavigationScript=ReadNavigation();
    private static string ReadNavigation(){
        using var resource=typeof(StudioWindow).Assembly.GetManifestResourceStream("Studio.Navigation")!;
        using var reader=new StreamReader(resource);
        return reader.ReadToEnd();
    }
    private async void ToggleNavigation(){
        if(active?.View.CoreWebView2 is not { } core)return;
        active.View.Focus();
        try{await core.ExecuteScriptAsync(NavigationScript);}
        catch(InvalidOperationException) when(closing || active?.View.IsDisposed!=false){}
    }
    private readonly ToolTip tips=new();
    private readonly List<StudioTab> tabs=new();
    private readonly ChromeButton menuButton,add,min,max,close;
    private CoreWebView2Environment? environment;
    private StudioTab? active;
    private bool dark,closing,flushing,maximized,waitingClose;
    private bool fullScreen, fullScreenKeyDown;
    private Rectangle boundsBeforeFullScreen;
    private FormWindowState stateBeforeFullScreen;
    private readonly HashSet<StudioTab> removing=new();
    // 啟動畫面：服務與瀏覽元件準備好之前由外殼自己畫，第一個分頁的網頁出現後移除
    private BootSplash? splash;
    // 上次使用的深淺色：啟動畫面與分頁列在網頁回報主題之前先照它顯示，深色使用者開啟時不會先閃一下淺色
    private static readonly string ThemeFile=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"AICharacterStudio","host-theme.txt");
    private static bool? savedDark;
    private static bool LoadDark(){
        try{savedDark=File.ReadAllText(ThemeFile).Trim()=="dark";}catch(IOException){savedDark=false;}catch(UnauthorizedAccessException){savedDark=false;}
        return savedDark==true;
    }
    private static void SaveDark(bool value){
        if(savedDark==value)return;savedDark=value;
        try{Directory.CreateDirectory(Path.GetDirectoryName(ThemeFile)!);File.WriteAllText(ThemeFile,value?"dark":"light");}
        catch(IOException){}catch(UnauthorizedAccessException){}
    }
    private void DismissSplash(){
        if(splash is not { } s)return;
        splash=null;pages.Controls.Remove(s);s.Dispose();active?.View.Focus();
    }
    private static async Task Flush(StudioTab tab){
        if(tab.View.CoreWebView2==null || !tab.View.CoreWebView2.Source.StartsWith(Backend+"/desktop/"))return;
        // WebView2 ExecuteScriptAsync does not await a JavaScript promise.
        await tab.View.CoreWebView2.ExecuteScriptAsync("window.chromeFlushResult='pending';Promise.resolve(window.studioFlush?.()).then(()=>window.chromeFlushResult='ok',e=>window.chromeFlushResult=String(e))");
        for(int i=0;i<60;i++){
            string s=await tab.View.CoreWebView2.ExecuteScriptAsync("window.chromeFlushResult");
            if(s=="\"ok\""||s=="null")return;
            if(s!="\"pending\"")throw new IOException(s);
            await Task.Delay(125);
        }
        throw new IOException("儲存尚未完成，請稍後再試。");
    }
    private static readonly Dictionary<string,string> Titles=new(){
        {"characters","角色管理"},{"projects","角色專案"},{"generate","圖片生成"},{"references","參考資源"},
        {"workflows","工作流管理"},{"lora","LoRA 一覽"},{"assets","素材整理"},{"jobs","任務監控"},
        {"gallery","圖片審核"},{"artworks","作品參考庫"},{"training","LoRA 訓練"},{"datasets","資料集"},
        {"library","模型與工作流"},{"compare","版本比較"}};
    private sealed record StudioTab(WebView2 View,ChromeButton Label,ChromeButton Remove)
    { internal bool Dark; internal Color Accent=Color.FromArgb(30,130,169); }
    private int Px(int n)=>(int)Math.Round(n*DeviceDpi/96d);
    [DllImport("user32.dll")] private static extern bool ReleaseCapture();
    [DllImport("user32.dll")] private static extern IntPtr SendMessage(IntPtr h,int msg,IntPtr w,IntPtr l);

    public StudioWindow(){
        Text="AI 產圖工作室";Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Font=new Font("Microsoft JhengHei UI",9);FormBorderStyle=FormBorderStyle.None;
        StartPosition=FormStartPosition.CenterScreen;Size=new Size(1440,920);MinimumSize=new Size(680,470);
        strip.AccessibleName="分頁與視窗控制";strip.MouseDown+=(_,e)=>{
            if(e.Button!=MouseButtons.Left)return;
            if(e.Clicks==2){ToggleMax();return;}
            ReleaseCapture();SendMessage(Handle,0xA1,(IntPtr)2,IntPtr.Zero);
        };
        Controls.Add(pages);Controls.Add(strip);
        dark=LoadDark();
        splash=new BootSplash(dark,"正在啟動工作室…","檢查本機服務","啟動本機服務","準備介面元件","開啟工作室");
        pages.BackColor=splash.Background;pages.Controls.Add(splash);
        menuButton=Button("menu","工作室選單",ToggleNavigation);
        menuButton.Enabled=false;
        add=Button("plus","新增分頁 (Ctrl+T)",()=>_ = OpenTab(Lobby));
        min=Button("min","最小化",()=>WindowState=FormWindowState.Minimized);
        max=Button("max","最大化",ToggleMax);close=Button("close","關閉視窗",Close);
        strip.SizeChanged+=(_,_)=>LayoutStrip();Resize+=(_,_)=>LayoutStrip();DpiChanged+=(_,_)=>BeginInvoke((Action)LayoutStrip);
        Shown+=async (_,_)=>{
            WindowState=FormWindowState.Maximized;
            try{
                // 每一步都回報給啟動畫面：使用者看得到正在做什麼、卡在哪裡
                splash?.Begin(0);bool online=await IsOnline();splash?.Finish(0,online?"已在執行":"尚未啟動");
                splash?.Begin(1);if(!online)await StartService();splash?.Finish(1,online?"不需要":null);
                splash?.Begin(2);
                string profile=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"AICharacterStudio","DesktopWebView");
                environment=await CoreWebView2Environment.CreateAsync(null,profile);splash?.Finish(2);
                splash?.Begin(3);await OpenTab(Lobby);
            }catch(Exception e){splash?.Fail("工作室啟動失敗",e.Message);MessageBox.Show(this,e.Message,"工作室啟動失敗");Close();}
        };
        // 關閉工作室：先存好各分頁，再停止本機服務（Studio 與 ComfyUI）才結束。
        // 還有任務在排隊或執行時，問要不要先關視窗、等任務做完再停止；停止腳本本身也會拒絕在有任務時停止。
        FormClosing+=async (_,e)=>{
            if(closing||e.CloseReason==CloseReason.WindowsShutDown)return;
            e.Cancel=true;if(flushing||waitingClose)return;flushing=true;
            try{await Task.WhenAll(tabs.ToArray().Select(Flush));}
            catch(Exception err){MessageBox.Show(this,err.Message,"儲存工作室");return;}
            finally{flushing=false;}
            int active=await ActiveJobs();
            if(active>0&&MessageBox.Show(this,
                $"還有 {active} 個生成任務在排隊或執行。\n\n按「是」：先關閉視窗，等任務全部完成後自動停止本機服務並結束。等待期間可從系統匣圖示叫回工作室。\n按「否」：回到工作室。",
                "關閉工作室",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
            waitingClose=true;Hide();
            string? error=null;
            while(waitingClose){
                int left=await ActiveJobs();
                if(left>0){ShowWaitingTray(left);await Task.Delay(3000);continue;}
                error=await StopServices();
                // 停止的這一刻又有新任務排入（例如瀏覽器版）：繼續等
                if(error!=null&&await ActiveJobs()>0){error=null;continue;}
                break;
            }
            if(!waitingClose)return; // 等待期間從系統匣叫回了工作室
            if(error!=null)MessageBox.Show(error+"\n\n可稍後執行 Stop.cmd 再停止一次。","停止本機服務");
            closing=true;BeginInvoke((Action)Close);
        };
        FormClosed+=(_,_)=>{tips.Dispose();if(tray!=null){tray.Visible=false;tray.Dispose();}};
        LayoutStrip();
    }
    private ChromeButton Button(string icon,string name,Action action){
        var b=new ChromeButton(icon,name);tips.SetToolTip(b,name);b.Click+=(_,_)=>action();strip.Controls.Add(b);return b;
    }
    private void ToggleMax(){WindowState=WindowState==FormWindowState.Maximized?FormWindowState.Normal:FormWindowState.Maximized;}
    private void ToggleFullScreen(){
        if(fullScreen){
            fullScreen=false;
            Bounds=boundsBeforeFullScreen;
            WindowState=stateBeforeFullScreen;
            strip.Show();
        }else{
            var display=Screen.FromHandle(Handle).Bounds;
            stateBeforeFullScreen=WindowState;
            boundsBeforeFullScreen=WindowState==FormWindowState.Normal ? Bounds : RestoreBounds;
            fullScreen=true;
            strip.Hide();
            WindowState=FormWindowState.Normal;
            Bounds=display;
        }
        LayoutStrip();
        active?.View.Focus();
    }
    protected override bool ProcessCmdKey(ref Message msg, Keys keyData){
        if(keyData!=Keys.F11)return base.ProcessCmdKey(ref msg,keyData);
        if((msg.LParam.ToInt64() & (1L<<30))==0)BeginInvoke((Action)ToggleFullScreen);
        return true;
    }
    protected override void OnDeactivate(EventArgs e){
        fullScreenKeyDown=false;
        base.OnDeactivate(e);
    }
    private void LayoutStrip(){
        if(close==null)return;
        BackColor=strip.BackColor=dark?Color.FromArgb(28,36,49):Color.FromArgb(233,240,249);
        Padding=(fullScreen || maximized)?Padding.Empty:new Padding(Px(4));
        strip.Height=Px(39);int h=strip.Height,w=strip.ClientSize.Width,cap=Px(41);
        close.SetBounds(w-cap,0,cap,h);max.SetBounds(w-cap*2,0,cap,h);min.SetBounds(w-cap*3,0,cap,h);
        max.Glyph=maximized?"restore":"max";max.AccessibleName=maximized?"還原視窗":"最大化";tips.SetToolTip(max,max.AccessibleName);
        menuButton.SetBounds(Px(3),0,Px(36),h);int x=Px(42);
        int space=Math.Max(Px(64),w-cap*3-Px(110));
        int n=Math.Max(1,Math.Min(tabs.Count,space/Px(84)));
        int tabWidth=Math.Min(Px(198),space/n);
        int first=Math.Max(0,tabs.IndexOf(active!)-n+1);
        for(int i=0;i<tabs.Count;i++){
            var tab=tabs[i];bool visible=i>=first&&i<first+n;
            tab.Label.Visible=visible;tab.Remove.Visible=visible&&tabs.Count>1;
            if(!visible)continue;
            tab.Remove.Active=tab==active;tab.Label.Active=tab==active;tab.Label.Accent=tab.Accent;tab.Label.SetBounds(x,1,tabWidth,h-1);
            tab.Remove.SetBounds(x+tabWidth-Px(23),Px(9),Px(19),h-Px(16));
            tab.Remove.BackColor=strip.BackColor;tab.Remove.BringToFront();x+=tabWidth+1;
        }
        add.SetBounds(x+Px(3),0,Px(31),h);
        foreach(Control c in strip.Controls)if(c is ChromeButton b){b.Dark=dark;b.Invalidate();}
    }
    // Keep native resize/snap support, with the tab strip as the only caption.
    protected override CreateParams CreateParams{get{var p=base.CreateParams;p.Style=(p.Style & ~0x00C00000)|0x40000|0x20000|0x10000|0x80000;return p;}}
    [StructLayout(LayoutKind.Sequential)]
    private struct MinMaxInfo {
        public Point Reserved, MaxSize, MaxPosition, MinTrackSize, MaxTrackSize;
    }
    protected override void WndProc(ref Message m){
        if(m.Msg==0x83 || m.Msg==0x85){ // WM_NCCALCSIZE, WM_NCPAINT
            // The proposed window rectangle is also the client rectangle, including during restore.
            m.Result=IntPtr.Zero;return;
        }
        if(m.Msg==0x86){m.Result=(IntPtr)1;return;} // WM_NCACTIVATE: entirely client-drawn
        if(m.Msg==0x05 && m.WParam!=(IntPtr)1)maximized=m.WParam==(IntPtr)2; // WM_SIZE precedes managed Resize
        base.WndProc(ref m);
        if(m.Msg==0x05 && m.WParam!=(IntPtr)1)LayoutStrip();
        if(m.Msg==0x24){ // WM_GETMINMAXINFO: constrain maximization before Windows sizes the window
            var screen=Screen.FromHandle(m.HWnd);
            var work=screen.WorkingArea;
            var limits=Marshal.PtrToStructure<MinMaxInfo>(m.LParam);
            limits.MaxPosition=new Point(work.Left-screen.Bounds.Left,work.Top-screen.Bounds.Top);
            limits.MaxSize=new Point(work.Width,work.Height);
            Marshal.StructureToPtr(limits,m.LParam,false);
        }
        if(m.Msg==0x84&&!fullScreen&&WindowState==FormWindowState.Normal){
            var value=m.LParam.ToInt64();var pt=PointToClient(new Point((short)value,(short)(value>>16)));
            int edge=Px(5);bool l=pt.X<edge,r=pt.X>=ClientSize.Width-edge,t=pt.Y<edge,b=pt.Y>=ClientSize.Height-edge;
            int hit=t?(l?13:r?14:12):b?(l?16:r?17:15):l?10:r?11:0;
            if(hit!=0)m.Result=(IntPtr)hit;
        }
    }
    // 背景任務完成通知：頁面送來 notify:{keys,title,body,error,backgroundOnly}，以 Windows 通知顯示。
    // 多個分頁會偵測到同一件事，用 keys 去重；設定為只在背景時通知，工作室在前景就不跳。
    private NotifyIcon? tray;
    private readonly HashSet<string> noticed=new();
    private readonly Queue<string> noticeOrder=new();
    private static string Clip(string? s,int n)=>string.IsNullOrWhiteSpace(s)?" ":s.Length<=n?s:s[..(n-1)]+"…";
    private void ShowNotice(string json){
        using var doc=JsonDocument.Parse(json);var r=doc.RootElement;
        var keys=r.TryGetProperty("keys",out var k)&&k.ValueKind==JsonValueKind.Array?k.EnumerateArray().Select(x=>x.GetString()??"").Where(x=>x!="").ToList():new List<string>();
        if(keys.Count==0||keys.All(noticed.Contains))return;
        foreach(var key in keys){if(noticed.Add(key))noticeOrder.Enqueue(key);}
        while(noticeOrder.Count>500)noticed.Remove(noticeOrder.Dequeue());
        bool foreground=ActiveForm==this&&WindowState!=FormWindowState.Minimized;
        if(r.TryGetProperty("backgroundOnly",out var b)&&b.ValueKind==JsonValueKind.True&&foreground)return;
        bool error=r.TryGetProperty("error",out var e)&&e.ValueKind==JsonValueKind.True;
        if(tray==null){
            tray=new NotifyIcon{Icon=Icon,Text="AI 產圖工作室",Visible=true};
            tray.BalloonTipClicked+=(_,_)=>RevealWindow();tray.MouseClick+=(_,_)=>RevealWindow();
        }
        tray.ShowBalloonTip(6000,Clip(r.TryGetProperty("title",out var t)?t.GetString():"",63),Clip(r.TryGetProperty("body",out var m)?m.GetString():"",250),error?ToolTipIcon.Warning:ToolTipIcon.None);
    }
    private void ShowWaitingTray(int left){
        if(tray==null){
            tray=new NotifyIcon{Icon=Icon,Visible=true};
            tray.BalloonTipClicked+=(_,_)=>RevealWindow();tray.MouseClick+=(_,_)=>RevealWindow();
        }
        tray.Text=Clip($"AI 產圖工作室：{left} 個任務完成後關閉（點此取消）",63);
    }
    private void RevealWindow(){
        // 正在等任務完成後關閉：叫回工作室就取消這次關閉
        if(waitingClose){waitingClose=false;if(tray!=null)tray.Text="AI 產圖工作室";}
        if(!Visible)Show();
        if(WindowState==FormWindowState.Minimized)WindowState=maximized?FormWindowState.Maximized:FormWindowState.Normal;
        Activate();
    }
    private void SelectTab(StudioTab t){
        active=t;menuButton.Enabled=t.View.CoreWebView2!=null;foreach(var tab in tabs)tab.View.Visible=t==tab;
        t.View.BringToFront();splash?.BringToFront();t.View.Focus();dark=t.Dark;Text=t.Label.Text+" · AI 產圖工作室";LayoutStrip();
    }
    private async void RemoveTab(StudioTab t){
        int index=tabs.IndexOf(t);if(index<0)return;if(tabs.Count==1){Close();return;}
        if(!removing.Add(t))return;
        try{await Flush(t);}catch(Exception e){MessageBox.Show(this,e.Message,"儲存分頁");return;}finally{removing.Remove(t);}
        index=tabs.IndexOf(t);if(index<0)return;
        tabs.RemoveAt(index);t.View.Dispose();t.Label.Dispose();t.Remove.Dispose();SelectTab(t==active?tabs[Math.Min(index,tabs.Count-1)]:active!);
    }
    private static bool Trusted(Uri url)=>url.Scheme=="https"&&url.Host=="studio-app.example"||url.Scheme=="http"&&url.Host=="127.0.0.1"&&url.Port==8190;
    private async Task OpenTab(string url){
        if(environment==null)return;
        // 網頁畫出來之前的底色跟主題走，新分頁不會先閃一片白
        bool startDark=active?.Dark??dark;
        var view=new WebView2(){Dock=DockStyle.Fill,DefaultBackgroundColor=startDark?Color.FromArgb(9,9,11):Color.FromArgb(236,234,228)};var label=new ChromeButton("tab","工作室分頁"){Text="工作室大廳"};
        var remove=new ChromeButton("tab-close","關閉分頁");var tab=new StudioTab(view,label,remove);
        label.Click+=(_,_)=>SelectTab(tab);remove.Click+=(_,_)=>RemoveTab(tab);label.MouseUp+=(_,e)=>{if(e.Button==MouseButtons.Middle)RemoveTab(tab);};
        tab.Dark=startDark;
        strip.Controls.Add(label);strip.Controls.Add(remove);pages.Controls.Add(view);tabs.Add(tab);SelectTab(tab);
        try{
            await view.EnsureCoreWebView2Async(environment);if(view.IsDisposed)return;
            var core=view.CoreWebView2;core.Settings.AreHostObjectsAllowed=false;core.Settings.IsStatusBarEnabled=false;
            core.SetVirtualHostNameToFolderMapping("studio-app.example",Path.Combine(AppContext.BaseDirectory,"web"),CoreWebView2HostResourceAccessKind.DenyCors);
            core.NavigationStarting+=(_,e)=>{if(!Uri.TryCreate(e.Uri,UriKind.Absolute,out var u)||!Trusted(u))e.Cancel=true;};
            core.NewWindowRequested+=(_,e)=>{e.Handled=true;if(Uri.TryCreate(e.Uri,UriKind.Absolute,out var u)&&u.Scheme is "https" or "http"){
                if(Trusted(u))_ = OpenTab(e.Uri);else Process.Start(new ProcessStartInfo(u.AbsoluteUri){UseShellExecute=true});}};
            core.SourceChanged+=(_,_)=>{
                var u=new Uri(core.Source);var route=u.Fragment.TrimStart('#','/').Split('/')[0];
                label.Text=(u.Host=="studio-app.example"?"預覽 · ":"")+(Titles.TryGetValue(route,out var title)?title:"工作室大廳");
                label.AccessibleName=label.Text;tips.SetToolTip(label,label.Text);if(active==tab)Text=label.Text+" · AI 產圖工作室";label.Invalidate();};
            core.WebMessageReceived+=(_,e)=>{
                if(!Uri.TryCreate(e.Source,UriKind.Absolute,out var u)||!Trusted(u)||!tabs.Contains(tab))return;
                string command;try{command=e.TryGetWebMessageAsString();}catch{return;}
                if(command.StartsWith("theme:")){
                    var parts=command.Split(':');tab.Dark=parts.Length>1&&parts[1]=="dark";
                    if(parts.Length==3&&System.Text.RegularExpressions.Regex.IsMatch(parts[2],"^#[0-9a-fA-F]{6}$"))tab.Accent=ColorTranslator.FromHtml(parts[2]);
                    if(active==tab){dark=tab.Dark;SaveDark(dark);LayoutStrip();}return;
                }
                if(command.StartsWith("notify:")){try{ShowNotice(command[7..]);}catch(JsonException){}return;}
                if(active!=tab)return;
                if(command=="fullscreen")ToggleFullScreen();
                else if(command=="new")_ = OpenTab(Lobby);else if(command=="close")RemoveTab(tab);
                else if(command=="next"||command=="previous")SelectTab(tabs[(tabs.IndexOf(tab)+(command=="next"?1:tabs.Count-1))%tabs.Count]);
            };
            await core.AddScriptToExecuteOnDocumentCreatedAsync(@"if(window===top){
            addEventListener('DOMContentLoaded',()=>{const el=document.documentElement;function sync(){chrome.webview.postMessage('theme:'+(el.dataset.theme||'light')+':'+getComputedStyle(el).getPropertyValue('--accent').trim())}new MutationObserver(sync).observe(el,{attributes:true,attributeFilter:['data-theme','style']});sync()});
            addEventListener('keydown',e=>{if(e.key==='F11'&&!e.altKey&&!e.ctrlKey&&!e.shiftKey&&!e.metaKey){e.preventDefault();if(!e.repeat)chrome.webview.postMessage('fullscreen');return}if(!e.ctrlKey||e.altKey)return;const k=e.key.toLowerCase(),cmd=k==='t'?'new':k==='w'?'close':k==='tab'?(e.shiftKey?'previous':'next'):'';if(cmd){e.preventDefault();chrome.webview.postMessage(cmd)}},true)}");
            view.KeyUp+=(_,e)=>{if(e.KeyCode==Keys.F11)fullScreenKeyDown=false;};
            view.KeyDown+=(_,e)=>{
                if(e.KeyData==Keys.F11){
                    e.Handled=true;
                    if(!fullScreenKeyDown){fullScreenKeyDown=true;BeginInvoke((Action)ToggleFullScreen);}
                    return;
                }
                if(!e.Control)return;if(e.KeyCode==Keys.T)_=OpenTab(Lobby);else if(e.KeyCode==Keys.W)RemoveTab(tab);else if(e.KeyCode==Keys.Tab)SelectTab(tabs[(tabs.IndexOf(tab)+(e.Shift?tabs.Count-1:1))%tabs.Count]);else return;e.Handled=true;};
            core.NavigationCompleted+=(_,e)=>{if(active==tab)menuButton.Enabled=e.IsSuccess||menuButton.Enabled;};
            if(splash!=null){
                // 網頁端的啟動畫面寫在 index.html 裡，文件一解析完就看得到；留一小段時間讓它畫出來再收起外殼的畫面。
                // 導覽失敗或遲遲沒有回應時也要收起，讓網頁自己的錯誤畫面露出來。
                bool leaving=false;
                void Leave(int delay){
                    if(leaving||splash==null)return;leaving=true;
                    var timer=new Timer{Interval=delay};
                    timer.Tick+=(_,_)=>{timer.Stop();timer.Dispose();splash?.Finish(3);DismissSplash();};timer.Start();
                }
                core.DOMContentLoaded+=(_,_)=>Leave(160);
                core.NavigationCompleted+=(_,_)=>Leave(60);
                var fallback=new Timer{Interval=12000};
                fallback.Tick+=(_,_)=>{fallback.Stop();fallback.Dispose();Leave(1);};fallback.Start();
            }
            core.Navigate(url);
        }catch(Exception e){if(!view.IsDisposed){MessageBox.Show(this,e.Message,"無法開啟分頁");RemoveTab(tab);}}
    }
    private static async Task<bool> IsOnline(){
        using var client=new HttpClient{Timeout=TimeSpan.FromSeconds(2)};
        try{return (await client.GetStringAsync(Backend+"/api/status")).Contains("AICharacterStudio");}
        catch(HttpRequestException){return false;}catch(TaskCanceledException){return false;}
    }
    private static string Root=>Directory.GetParent(AppContext.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar))!.FullName;
    private static ProcessStartInfo Service(string script,string action){
        var root=Root;
        var info=new ProcessStartInfo(Path.Combine(root,"runtime","comfy-env","Scripts","python.exe")){WorkingDirectory=root,UseShellExecute=false,CreateNoWindow=true};
        info.ArgumentList.Add(Path.Combine(root,"scripts",script));info.ArgumentList.Add(action);
        return info;
    }
    private static async Task StartService(){
        using var child=Process.Start(Service("studio-service.py","start"))??throw new IOException("無法啟動本機服務");await child.WaitForExitAsync();
        if(!await IsOnline())throw new IOException("工作室服務沒有回應，請查看 runtime/studio.log。");
    }
    /// <summary>排隊或執行中的生成任務數；服務沒有回應時當作 0。</summary>
    private static async Task<int> ActiveJobs(){
        using var client=new HttpClient{Timeout=TimeSpan.FromSeconds(2)};
        try{
            using var doc=JsonDocument.Parse(await client.GetStringAsync(Backend+"/api/status"));
            return doc.RootElement.TryGetProperty("active",out var n)&&n.TryGetInt32(out int count)?count:0;
        }
        catch(HttpRequestException){return 0;}catch(TaskCanceledException){return 0;}catch(JsonException){return 0;}
    }
    /// <summary>依序停止 Studio 與 ComfyUI（和 Stop.cmd 相同）；失敗時回傳說明。</summary>
    private static async Task<string?> StopServices(){
        foreach(var script in new[]{"studio-service.py","comfy-service.py"}){
            var info=Service(script,"stop");info.RedirectStandardError=true;
            info.StandardErrorEncoding=System.Text.Encoding.UTF8;info.Environment["PYTHONIOENCODING"]="utf-8";
            try{
                using var child=Process.Start(info);
                if(child==null)return $"無法執行 {script}。";
                var stderr=child.StandardError.ReadToEndAsync();
                var exited=child.WaitForExitAsync();
                if(await Task.WhenAny(exited,Task.Delay(TimeSpan.FromSeconds(60)))!=exited){
                    try{child.Kill(true);}catch(InvalidOperationException){}
                    return $"{script} 停止逾時。";
                }
                if(child.ExitCode!=0){
                    var lines=(await stderr).Trim().Split('\n');
                    return $"{script} 停止失敗：{lines[^1].Trim()}";
                }
            }catch(Exception e) when(e is IOException or System.ComponentModel.Win32Exception){return $"無法執行 {script}：{e.Message}";}
        }
        return null;
    }
}
