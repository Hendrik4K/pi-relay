using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Reflection;
using PiRelay;
using Forms=System.Windows.Forms;

// The name at the top of the tray menu: a wave through the letters while hovered, a green glow when up to date,
// nothing moving when animations are off. The menu is only drawn into pictures, never opened.
// Optional argument: folder for a strip of pictures.
internal static class Checks {
 private static void Require(bool ok,string what){if(!ok)throw new Exception("FAIL: "+what);}
 private static void Pump(int ms){var clock=Stopwatch.StartNew();while(clock.ElapsedMilliseconds<ms){Forms.Application.DoEvents();Thread.Sleep(4);}}
 // WinForms raises these from real mouse messages; here the same handlers are called directly.
 private static void Raise(Forms.ToolStripItem item,string method,EventArgs? e=null)=>typeof(Forms.ToolStripItem).GetMethod(method,BindingFlags.Instance|BindingFlags.NonPublic)!.Invoke(item,[e??EventArgs.Empty]);
 private static Bitmap Shot(Forms.ContextMenuStrip menu,Forms.ToolStripItem item){
  using var all=new Bitmap(menu.Width,menu.Height);menu.DrawToBitmap(all,new Rectangle(Point.Empty,menu.Size));
  return all.Clone(Rectangle.Intersect(item.Bounds,new Rectangle(Point.Empty,all.Size)),PixelFormat.Format32bppArgb);
 }
 private static bool Same(Bitmap a,Bitmap b){for(var y=0;y<a.Height;y++)for(var x=0;x<a.Width;x++)if(a.GetPixel(x,y)!=b.GetPixel(x,y))return false;return true;}
 private static int Greenest(Bitmap b){var best=0;for(var y=0;y<b.Height-2;y++)for(var x=0;x<b.Width;x++){var c=b.GetPixel(x,y);best=Math.Max(best,c.G-Math.Max(c.R,c.B));}return best;}
 [STAThread] private static void Main(string[] args){
  // The wave itself: up and down about 2 px, neighbours close together in phase, running along the word.
  var ys=Enumerable.Range(0,200).Select(i=>LetterMotion.Offset(LetterMotion.Style.Dance,3,i*.01,1,1).Y).ToArray();
  Require(ys.Max()is>1.9f and<2.2f&&ys.Min()is< -1.9f and> -2.2f,"Letters rise and sink by about 2 px");
  for(var i=0;i<20;i++){
   var here=LetterMotion.Offset(LetterMotion.Style.Dance,i,1.7,1,1).Y;
   Require(Math.Abs(here-LetterMotion.Offset(LetterMotion.Style.Dance,i+1,1.7,1,1).Y)<1.35,"Neighbours follow each other as a wave");
   Require(Math.Abs(here-LetterMotion.Offset(LetterMotion.Style.Dance,i+1,1.7-.62/8.2,1,1).Y)<.01,"The wave travels from letter to letter");
  }
  Require(LetterMotion.Offset(LetterMotion.Style.Dance,3,1,0,1)==PointF.Empty,"At rest nothing is shifted");

  using var menu=TrayMenu.Create();
  var version=new VersionItem{Font=menu.Font};version.Set("Pi Relay 26.12.24 · noVNC 1.7.0",TrayMenu.Muted,false);menu.Items.Add(version);menu.Items.Add(TrayMenu.Spacer());
  var open=TrayMenu.Item("Pi Relay öffnen",(_,_)=>{});menu.Items.Add(open);var exit=TrayMenu.Exit("Beenden",(_,_)=>{});menu.Items.Add(exit);
  var clicks=0;version.Click+=(_,_)=>clicks++;_=menu.Handle;menu.AutoSize=false;menu.Size=new Size(TrayMenu.Width+2,TrayMenu.EdgeHeight*2+50);menu.PerformLayout();
  Require(typeof(VersionItem).GetField("dance",BindingFlags.Instance|BindingFlags.NonPublic)!.GetValue(version)is LetterMotion motion&&typeof(LetterMotion).GetField("style",BindingFlags.Instance|BindingFlags.NonPublic)!.GetValue(motion)is LetterMotion.Style.Dance,"The name uses the wave");
  Require(exit.Tag is LetterMotion last&&typeof(LetterMotion).GetField("style",BindingFlags.Instance|BindingFlags.NonPublic)!.GetValue(last)is LetterMotion.Style.Shake,"Quit keeps its tremble");
  void Enter(Forms.ToolStripItem item){item.Select();Raise(item,"HandleMouseEnter");}
  void Leave(Forms.ToolStripItem item){open.Select();Raise(item,"HandleMouseLeave");}

  using var rest=Shot(menu,version);var frames=new List<Bitmap>{rest};
  Enter(version);Require(version.Selected,"Hovered");Pump(320);
  for(var i=0;i<5;i++){frames.Add(Shot(menu,version));Pump(110);}
  Require(!Same(rest,frames[1])&&!Same(frames[1],frames[2])&&!Same(frames[2],frames[3]),"The letters move while hovered");
  Leave(version);Pump(900);using(var after=Shot(menu,version))Require(Same(rest,after),"After leaving every letter is back in place");

  Raise(version,"HandleClick");Require(clicks==1,"A click still asks for updates");
  Require(Greenest(rest)<20,"No green at rest");version.Glow();Pump(550);
  using(var glow=Shot(menu,version)){frames.Add((Bitmap)glow.Clone());Require(Greenest(glow)>60,"Up to date glows green");}
  Pump(800);using(var after=Shot(menu,version))Require(Same(rest,after),"The glow ends");

  LetterMotion.Allowed=()=>false;
  Enter(version);Pump(150);var still=Shot(menu,version);Pump(150);
  using(var later=Shot(menu,version))Require(Same(still,later)&&!Same(rest,still),"Animations off: a plain highlight, nothing moves");
  frames.Add(still);Leave(version);Pump(100);using(var after=Shot(menu,version))Require(Same(rest,after),"Highlight ends");
  version.Glow();Pump(550);using(var glow=Shot(menu,version))Require(Greenest(glow)>60,"The green confirmation stays without animations");
  // Switched back on while the menu exists: no rebuild needed.
  Pump(800);LetterMotion.Allowed=()=>true;Enter(version);Pump(320);using(var again=Shot(menu,version))Require(!Same(rest,again)&&!Same(still,again),"The switch applies at once");

  if(args.Length>0){Directory.CreateDirectory(args[0]);
   using var strip=new Bitmap(rest.Width*3,rest.Height*frames.Count*3);using var g=Graphics.FromImage(strip);g.InterpolationMode=System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
   for(var i=0;i<frames.Count;i++)g.DrawImage(frames[i],0,i*rest.Height*3,rest.Width*3,rest.Height*3);
   strip.Save(Path.Combine(args[0],"menue-welle.png"));}
  Console.WriteLine("PASS: wave through the tray menu name while hovered, exact rest position afterwards, click and green confirmation kept, still with animations off.");
 }
}
