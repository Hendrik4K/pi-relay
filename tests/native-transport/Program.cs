using System.Diagnostics;
using System.Text.Json;
using PiRelay;

var python=args[0];var root=Path.GetFullPath(args[1]);int launches=0;
Directory.CreateDirectory(root);
var session=new SharedSession("MeinPi",()=>{},_=>{
 Interlocked.Increment(ref launches);
 var start=Discovery.StartInfo(python,"-u",Path.GetFullPath("native/remote_worker.py"));start.RedirectStandardInput=true;return start;
});
void Require(bool value,string message){if(!value)throw new Exception(message);}
JsonElement Arg(object value)=>JsonDocument.Parse(Json.Encode(value)).RootElement.Clone();
try{
 await Task.WhenAll(session.Connect(),session.Connect());
 Require(launches==1&&session.IsReady,"Concurrent connects must reuse one transport");
 var writable=new AgentConfig{Alias="MeinPi",Root=root,AllowCommands=true,AllowWrite=true};
 var readonlyConfig=new AgentConfig{Alias="MeinPi",Root=root};
 var codex=new AgentSession(()=>{});var claude=new AgentSession(()=>{});
 codex.Bind(session,writable);claude.Bind(session,readonlyConfig);
 var first=codex.Call("run",Arg(new{command="echo alpha"}));var second=codex.Call("run",Arg(new{command="echo beta"}));
 var results=await Task.WhenAll(first,second);
 Require(((JsonElement)results[0]!).GetProperty("stdout").GetString()!.Contains("alpha"),"First response must match request ID");
 Require(((JsonElement)results[1]!).GetProperty("stdout").GetString()!.Contains("beta"),"Second response must match request ID");
 bool denied=false;try{await claude.Call("write",Arg(new{path="denied.txt",content="no"}));}catch(InvalidOperationException){denied=true;}
 Require(denied&&!File.Exists(Path.Combine(root,"denied.txt")),"Sharing must preserve per-agent permissions");
 codex.Dispose();Require(session.IsReady,"Detaching an agent must preserve the SSH transport");
 await claude.Call("list",Arg(new{path="."}));
 Require(launches==1,"Terminal/agent requests must never reconnect implicitly");
 session.Dispose();denied=false;try{await claude.Call("list",Arg(new{path="."}));}catch(InvalidOperationException){denied=true;}
 Require(denied&&launches==1,"Disconnected tools must not initiate authentication");
 // Shut down / restart against a stand-in worker; no real command exists behind it.
 var fake=Path.GetFullPath("tests/native-transport/power_stub.py");
 async Task<(Exception? error,SharedSession session)> Power(string mode,string action){
  var log=Path.Combine(root,"power-"+mode+".log");File.Delete(log);
  var s=new SharedSession("MeinPi",()=>{},_=>{var start=Discovery.StartInfo(python,"-I","-u",fake,mode,log);start.RedirectStandardInput=true;return start;});
  await s.Connect();
  if(mode=="gone"){s.Dispose();}
  Exception? error=null;try{await PiPower.Run(s,action);}catch(Exception e){error=e;}
  var asked=File.Exists(log)?File.ReadAllText(log).Trim():"";
  Require(asked==(mode=="gone"||!PiPower.Known(action)?"":action),mode+": the Pi got '"+asked+"'");
  return (error,s);
 }
 foreach(var action in new[]{"poweroff","reboot"}){
  var answered=await Power("answer",action);Require(answered.error==null,"Accepted command must succeed: "+answered.error);answered.session.Dispose();
  var dropped=await Power("drop",action);Require(dropped.error==null&&!dropped.session.IsReady,"A connection lost after the command is no error: "+dropped.error);dropped.session.Dispose();
 }
 var refused=await Power("refuse","poweroff");Require(refused.error is InvalidOperationException&&refused.error.Message.Contains("ohne Passwort")&&refused.session.IsReady,"A refusal is reported and keeps the connection");
 Require((await Power("answer","halt")).error is InvalidOperationException,"Only shutdown and restart are known");
 Require((await Power("gone","poweroff")).error is InvalidOperationException,"Without a connection nothing is sent");
 var check=await PiPower.Check(refused.session);Require(check.Running.SequenceEqual(new[]{"restic check"})&&check.Writing==null&&check.RestClient,"Check result is read");refused.session.Dispose();
 // Agents: no MCP tool, and the pipe maps none, so only the panel's click can trigger it.
 Require(Mcp.Tools.Select(t=>(string)t.GetType().GetProperty("name")!.GetValue(t)!).SequenceEqual(new[]{"pi_status","pi_list_files","pi_read_file","pi_write_file","pi_run_command"}),"MCP offers no power tool");
 Console.WriteLine("PASS: shutdown/restart accepted, lost connection after the command is no error, refusal reported, nothing sent without connection, no MCP tool.");
 Console.WriteLine("PASS: one transport, concurrent response routing, agent permissions, detach preserves transport, no implicit authentication.");
}finally{session.Dispose();}
