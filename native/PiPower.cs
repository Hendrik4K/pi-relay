using System.IO;
using System.Text.Json;

namespace PiRelay;

public sealed record ShareWrite(string Share,string File);
public sealed record PowerCheck(string[] Running,ShareWrite[]? Writing,bool RestClient);

// Shut down or restart the Pi over the existing shared SSH session. Only the panel's confirmation calls this;
// the MCP pipe maps no tool to it, and the worker refuses it for agent requests.
public static class PiPower {
 public static bool Known(string? action)=>action is "poweroff" or "reboot";
 // What a shutdown would cut off right now (read-only). Writing is null when the shares cannot be checked.
 public static async Task<PowerCheck> Check(SharedSession session){
  var info=await session.Request("pi_power_check");
  var writing=info.GetProperty("writing");
  return new(info.GetProperty("running").EnumerateArray().Take(8).Select(x=>Plain.Short(x.GetString(),60)).ToArray(),
   writing.ValueKind!=JsonValueKind.Array?null:writing.EnumerateArray().Take(20).Select(x=>new ShareWrite(Plain.Short(x.GetProperty("share").GetString(),60),Plain.Short(x.GetProperty("file").GetString(),120))).ToArray(),
   info.GetProperty("restClient").ValueKind==JsonValueKind.True);
 }
 // Returns once the Pi accepted the command. The Pi may close SSH before its answer arrives: after the command
 // was sent, a lost connection is the expected result and no error. A refusal or a timeout still is one.
 public static async Task Run(SharedSession session,string? action){
  if(!Known(action))throw new InvalidOperationException("Unbekannte Aktion");
  var sent=false;
  try{await session.Request("pi_power",new{action},null,()=>sent=true);}
  catch(IOException) when(sent&&!session.IsReady){}
 }
}
