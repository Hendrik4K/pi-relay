using System.Diagnostics;
using System.IO;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace PiRelay;

// Whether the agent clients on this PC know Pi Relay's MCP server. Reading is passive; Claude Code's
// configuration only changes when the user clicks "In Claude Code eintragen" (through Claude's own CLI).
public static class AgentClients {
 public const string ServerName="pi-relay";
 static string Home=>Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
 static readonly Dictionary<string,(DateTime stamp,string state)> cache=new();

 // "ok", "missing", or "stale" (an entry exists but points at another or a missing PiRelay.exe).
 public static string Status(string agent){
  var file=agent=="claude"?Path.Combine(Home,".claude.json"):Path.Combine(Home,".codex","config.toml");
  DateTime stamp;try{stamp=File.GetLastWriteTimeUtc(file);}catch{return "missing";}
  lock(cache)if(cache.TryGetValue(agent,out var hit)&&hit.stamp==stamp)return hit.state;
  string state;
  try{state=Evaluate(Commands(agent,file));}catch{state="missing";}
  lock(cache)cache[agent]=(stamp,state);
  return state;
 }
 static string Evaluate(List<string> commands){
  if(commands.Count==0)return "missing";
  var self=Environment.ProcessPath??"";
  return commands.Any(c=>string.Equals(Path.GetFullPath(c),self,StringComparison.OrdinalIgnoreCase))?"ok":"stale";
 }
 // Commands of every entry that starts "--mcp <agent>" (user scope and every project scope).
 static List<string> Commands(string agent,string file){
  var found=new List<string>();
  if(!File.Exists(file))return found;
  if(agent=="claude"){
   using var doc=JsonDocument.Parse(File.ReadAllBytes(file));var root=doc.RootElement;
   void Scan(JsonElement owner){
    if(!owner.TryGetProperty("mcpServers",out var servers)||servers.ValueKind!=JsonValueKind.Object)return;
    foreach(var server in servers.EnumerateObject()){
     var s=server.Value;if(s.ValueKind!=JsonValueKind.Object||!s.TryGetProperty("command",out var command)||command.ValueKind!=JsonValueKind.String)continue;
     var args=s.TryGetProperty("args",out var a)&&a.ValueKind==JsonValueKind.Array?a.EnumerateArray().Select(x=>x.ToString()).ToArray():[];
     if(args.Length>=2&&args[0]=="--mcp"&&args[1]==agent)found.Add(command.GetString()!);
    }
   }
   Scan(root);
   if(root.TryGetProperty("projects",out var projects)&&projects.ValueKind==JsonValueKind.Object)foreach(var p in projects.EnumerateObject())if(p.Value.ValueKind==JsonValueKind.Object)Scan(p.Value);
  }else{
   // Codex: [mcp_servers.x] tables with command = "..." and args = ["--mcp", "codex"].
   var text=File.ReadAllText(file);
   foreach(Match table in Regex.Matches(text,@"^\[mcp_servers\.[^\]]+\]\s*$(?<body>[\s\S]*?)(?=^\[|\z)",RegexOptions.Multiline)){
    var body=table.Groups["body"].Value;
    if(!Regex.IsMatch(body,@"args\s*=\s*\[\s*[""']--mcp[""']\s*,\s*[""']codex[""']"))continue;
    var command=Regex.Match(body,@"^command\s*=\s*(?:""(?<d>(?:[^""\\]|\\.)*)""|'(?<s>[^']*)')",RegexOptions.Multiline);
    if(command.Success)found.Add(command.Groups["d"].Success?Regex.Unescape(command.Groups["d"].Value):command.Groups["s"].Value);
   }
  }
  return found;
 }

 // Claude Code's CLI: on PATH, the copy the Claude desktop app ships (newest version), or the native installer's.
 public static string? FindClaude(){
  foreach(var dir in (Environment.GetEnvironmentVariable("PATH")??"").Split(Path.PathSeparator,StringSplitOptions.RemoveEmptyEntries)){
   try{var exe=Path.Combine(dir.Trim(),"claude.exe");if(File.Exists(exe))return exe;}catch{}
  }
  var local=Path.Combine(Home,".local","bin","claude.exe");if(File.Exists(local))return local;
  var bundled=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),"Claude","claude-code");
  if(Directory.Exists(bundled)){
   var newest=Directory.GetDirectories(bundled).Select(d=>(dir:d,version:Version.TryParse(Path.GetFileName(d),out var v)?v:null)).Where(x=>x.version!=null).OrderByDescending(x=>x.version).FirstOrDefault();
   if(newest.dir!=null){var exe=Directory.EnumerateFiles(newest.dir,"claude.exe",SearchOption.AllDirectories).FirstOrDefault();if(exe!=null)return exe;}
  }
  return null;
 }
 static async Task<(int code,string text)> RunClaude(params string[] args){
  var exe=FindClaude()??throw new InvalidOperationException(Lang.L("Claude Code wurde auf diesem PC nicht gefunden. MCP-Konfiguration kopieren und von Hand eintragen.","Claude Code was not found on this PC. Copy the MCP configuration and add it by hand."));
  using var p=Process.Start(Discovery.StartInfo(exe,args))??throw new IOException("claude konnte nicht starten");
  var output=p.StandardOutput.ReadToEndAsync();var errors=p.StandardError.ReadToEndAsync();
  using var timeout=new CancellationTokenSource(TimeSpan.FromSeconds(30));
  try{await p.WaitForExitAsync(timeout.Token);}catch{try{p.Kill(true);}catch{}throw new IOException(Lang.L("Claude Code hat nicht rechtzeitig geantwortet.","Claude Code did not answer in time."));}
  return (p.ExitCode,((await output)+"\n"+(await errors)).Trim());
 }
 // The user's click is the consent. An older pi-relay entry (other path) is replaced.
 public static async Task Register(){
  await RunClaude("mcp","remove","--scope","user",ServerName);
  var (code,text)=await RunClaude("mcp","add","--scope","user",ServerName,"--",Environment.ProcessPath!,"--mcp","claude");
  lock(cache)cache.Remove("claude");
  if(code!=0)throw new InvalidOperationException(Lang.L("Eintragen fehlgeschlagen: ","Adding failed: ")+(text.Length>300?text[..300]:text));
 }
 public static async Task Unregister(){
  var (code,text)=await RunClaude("mcp","remove","--scope","user",ServerName);
  lock(cache)cache.Remove("claude");
  if(code!=0&&Status("claude")!="missing")throw new InvalidOperationException(Lang.L("Entfernen fehlgeschlagen: ","Removing failed: ")+(text.Length>300?text[..300]:text));
 }
}
