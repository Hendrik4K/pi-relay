using System.IO;
using System.Threading.Channels;

namespace PiRelay;

// One integrated-viewer connection: a VNC byte stream inside the alias's shared SSH
// transport. Closing it releases only the tunnel; the SharedSession stays connected.
public sealed class ScreenBridge : IDisposable {
 private readonly Func<Task<SharedSession>> ensure;
 private readonly Action<object> post;
 private readonly Func<byte[],Task>? data;
 private readonly object gate=new();
 private TcpTunnel? tunnel;
 private Channel<byte[]>? outgoing;
 private SharedSession? last;
 private int generation;
 private bool opening,disposed;
 private CancellationTokenSource? waiting;
 public string Alias {get;}
 public string State {get;private set;}="idle";
 // `data` takes the raw screen bytes (the window passes them on as shared memory); without it they go out as base64 messages.
 public ScreenBridge(string alias,Func<Task<SharedSession>> ensure,Action<object> post,Func<byte[],Task>? data=null){Alias=alias;this.ensure=ensure;this.post=post;this.data=data;}

 // An explicit user action, or (`auto`) the viewer reopening after the Pi ended the picture: that
 // only reuses a live SSH transport and never starts a login. A VNC server that is not listening
 // yet is awaited for a while on the existing transport.
 public async Task Open(bool auto=false){
  int current;CancellationTokenSource cancel;
  lock(gate){if(disposed||opening||State=="open")return;opening=true;current=++generation;State="connecting";waiting?.Cancel();waiting=cancel=new();}
  post(new{type="screenState",state="connecting"});
  try{
   var session=auto?(last is {IsReady:true} alive?alive:throw new InvalidOperationException("SSH-Verbindung zum Pi beendet. „Neu verbinden“ meldet den Zugang bei Bedarf neu an.")):await ensure();
   last=session;
   var opened=await session.OpenTunnelWaiting(seconds=>{if(Volatile.Read(ref generation)==current)post(new{type="screenState",state="waiting",seconds});},cancel.Token);
   var queue=Channel.CreateBounded<byte[]>(new BoundedChannelOptions(1024){SingleReader=true,SingleWriter=true});
   lock(gate){if(current!=generation||disposed){_=opened.DisposeAsync().AsTask();return;}tunnel=opened;outgoing=queue;State="open";}
   post(new{type="screenOpened"});
   _=Pump(opened,current);_=Drain(opened,queue,current);
  }catch(OperationCanceledException){}
  catch(Exception e){Finish(current,e.Message,true);}
  finally{lock(gate)opening=false;}
 }

 public void Send(byte[] data){
  Channel<byte[]>? queue;int current;
  lock(gate){queue=outgoing;current=generation;}
  if(queue==null)return;
  if(!queue.Writer.TryWrite(data))Finish(current,"Eingaben stauen sich. Bildschirmverbindung beendet; die SSH-Verbindung bleibt bestehen.",true);
 }

 // Files dropped on the viewer go to the Pi's fixed inbox folder over the same SSH transport.
 public async Task<System.Text.Json.JsonElement> Inbox(string op,object args){var session=await ensure();return await session.Request(op,args);}

 public void Close(string message="Bildschirmverbindung getrennt. Die SSH-Verbindung bleibt bestehen."){int current;lock(gate)current=generation;Finish(current,message,false);}

 private async Task Pump(TcpTunnel source,int current){
  string? failure=null;
  // Everything already waiting goes out as one block (up to 512 KiB): fewer hand-offs to the window. The
  // next read waits until the window has taken the block, so a slow renderer slows the stream down instead
  // of piling it up somewhere unbounded (which would show as a picture that lags further and further).
  try{
   var reader=source.Incoming;var block=new MemoryStream();
   while(await reader.WaitToReadAsync()){
    if(Volatile.Read(ref generation)!=current)return;
    if(!reader.TryRead(out var first))continue;
    var chunk=first;
    if(reader.TryRead(out var next)){block.SetLength(0);block.Write(first);block.Write(next);while(block.Length<524288&&reader.TryRead(out var more))block.Write(more);chunk=block.ToArray();}
    if(data!=null)await data(chunk);else post(new{type="screenData",data=Convert.ToBase64String(chunk)});
   }
  }
  catch(Exception e){failure=e.Message;}
  if(failure==null&&!source.TransportReady)failure="SSH-Verbindung zum Pi beendet. „Neu verbinden“ meldet den Zugang bei Bedarf neu an.";
  Finish(current,failure??"Der Pi hat die Bildschirmverbindung beendet.",failure!=null,source.TransportReady);
 }

 private async Task Drain(TcpTunnel target,Channel<byte[]> queue,int current){
  try{
   var batch=new MemoryStream();
   while(await queue.Reader.WaitToReadAsync()){
    batch.SetLength(0);
    while(batch.Length<32768&&queue.Reader.TryRead(out var part))batch.Write(part);
    await target.Send(batch.ToArray());
   }
  }catch(Exception e){Finish(current,"Senden fehlgeschlagen: "+e.Message,true,target.TransportReady);}
 }

 // `retry`: the stream ended while SSH still stands, so the viewer may reopen it by itself.
 private void Finish(int current,string message,bool error,bool retry=false){
  TcpTunnel? closing;Channel<byte[]>? queue;
  lock(gate){if(current!=generation||State is "idle" or "closed" or "error")return;generation++;closing=tunnel;queue=outgoing;tunnel=null;outgoing=null;State=error?"error":"closed";waiting?.Cancel();}
  queue?.Writer.TryComplete();
  if(closing!=null)_=closing.DisposeAsync().AsTask();
  if(!disposed)post(new{type="screenClosed",error,message,retry});
 }

 public void Dispose(){
  TcpTunnel? closing;Channel<byte[]>? queue;
  lock(gate){if(disposed)return;disposed=true;generation++;closing=tunnel;queue=outgoing;tunnel=null;outgoing=null;State="closed";waiting?.Cancel();}
  queue?.Writer.TryComplete();
  if(closing!=null)_=closing.DisposeAsync().AsTask();
 }
}

// Reopening an alias focuses its existing window instead of creating another connection.
public sealed class SingleInstances<T> where T:class {
 private readonly Dictionary<string,T> items=new(StringComparer.Ordinal);
 public T GetOrCreate(string key,Func<T> create,out bool created){created=!items.TryGetValue(key,out var item);if(created){item=create();items[key]=item;}return item!;}
 public void Release(string key,T item){if(items.TryGetValue(key,out var current)&&ReferenceEquals(current,item))items.Remove(key);}
 public IReadOnlyCollection<string> Keys=>items.Keys;
 public IReadOnlyCollection<T> Values=>items.Values.ToList();
}

// Windows microphone for programs on the Pi: the viewer captures PCM (s16le, 48 kHz, mono) and this
// relay feeds it to the Pi's fixed receiver over the alias's existing SSH transport. At most a few
// 20 ms chunks wait here; older ones are dropped so the delay stays short.
public sealed class MicRelay : IDisposable {
 private readonly Func<Task<SharedSession>> ensure;
 private readonly Action<object> post;
 private readonly object gate=new();
 private SharedSession? session,last;
 private Channel<byte[]>? queue;
 private int generation;
 public bool Active {get{lock(gate)return queue!=null;}}
 public MicRelay(Func<Task<SharedSession>> ensure,Action<object> post){this.ensure=ensure;this.post=post;}

 // `auto`: the viewer restarting the mic after the Pi's receiver stopped. That only reuses the live SSH
 // transport and never starts a login (no repeated security-key prompts).
 public async Task Start(bool auto=false){
  int current;lock(gate)current=++generation;
  await StopFeed();
  var target=auto?(last is {IsReady:true} alive?alive:throw new InvalidOperationException("SSH-Verbindung beendet. Das Mikro startet nach dem Wiederverbinden neu.")):await ensure();
  last=target;
  var status=await target.Request("audio_status");
  if(!status.GetProperty("ready").GetBoolean()){var text=status.GetProperty("message").GetString();throw new InvalidOperationException("Mikrofon-Empfänger auf dem Pi ist nicht bereit"+(string.IsNullOrWhiteSpace(text)?".":": "+text));}
  await target.Request("audio_open");
  var chunks=Channel.CreateBounded<byte[]>(new BoundedChannelOptions(6){FullMode=BoundedChannelFullMode.DropOldest,SingleReader=true});
  lock(gate){if(current!=generation){_=target.Request("audio_close");return;}session=target;queue=chunks;}
  post(new{type="micState",state="on"});
  _=Drain(target,chunks,current);
 }

 public void Send(byte[] pcm){Channel<byte[]>? chunks;lock(gate)chunks=queue;chunks?.Writer.TryWrite(pcm);}

 private async Task Drain(SharedSession target,Channel<byte[]> chunks,int current){
  // Every send waits for the Pi's answer, so on a slower link (one round trip longer than a 20 ms chunk)
  // the chunks that piled up meanwhile go out together instead of being dropped one by one.
  try{
   var reader=chunks.Reader;var block=new MemoryStream();
   while(await reader.WaitToReadAsync()){
    if(!reader.TryRead(out var first))continue;
    var chunk=first;
    if(reader.TryRead(out var next)){block.SetLength(0);block.Write(first);block.Write(next);while(block.Length<32768&&reader.TryRead(out var more))block.Write(more);chunk=block.ToArray();}
    await target.Request("audio_send",new{data=Convert.ToBase64String(chunk)});
   }
  }
  catch(Exception e){
   bool mine;lock(gate){mine=current==generation&&ReferenceEquals(queue,chunks);if(mine){queue=null;session=null;}}
   // The switch stays on. With SSH still standing (`retry`) the viewer restarts the mic by itself; otherwise
   // after its next successful connect.
   if(mine)post(new{type="micState",state="lost",retry=target.IsReady,message=target.IsReady?"Mikrofon unterbrochen: "+e.Message:"SSH-Verbindung beendet. Das Mikro startet nach dem Wiederverbinden neu."});
  }
 }

 public async Task Stop(bool announce=true){lock(gate)generation++;await StopFeed();if(announce)post(new{type="micState",state="off"});}

 private async Task StopFeed(){
  SharedSession? target;Channel<byte[]>? chunks;
  lock(gate){target=session;chunks=queue;session=null;queue=null;}
  chunks?.Writer.TryComplete();
  if(target is {IsReady:true})try{await target.Request("audio_close");}catch{}
 }

 public void Dispose(){_=StopFeed();}
}
