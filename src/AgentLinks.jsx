import { useEffect, useState } from 'react';
import { Copy, Plug, X, Play, ArrowClockwise } from '@phosphor-icons/react';

// Two different things that are easy to mix up, so they get their own headed sections:
// 1. Pi tools for chats on this PC: the agent client (Claude Code / Codex) must know Pi Relay's MCP server.
// 2. Claude running on the Pi itself with Remote Control (only for Claude).

const clientNames = {claude:'Claude Code',codex:'Codex'};

export function McpLink({id,mcp,copied,call}) {
 const client=clientNames[id];
 const text=mcp==='ok'?client+' kennt Pi Relay.':mcp==='stale'?client+' hat einen alten Pi-Relay-Eintrag (anderer Programmpfad).':client+' kennt Pi Relay noch nicht.';
 return <section className="link-section">
  <h3>Pi-Zugriff für Chats auf diesem PC</h3>
  <p className="muted-note">{`Damit Chats in ${client} auf diesem PC den freigegebenen Ordner nutzen können, muss ${client} Pi Relay als MCP-Server kennen. Die MCP-Brücke nutzt den Zugang oben; den separaten SSH-Zugang im Agent-Client deaktiviert lassen.`}</p>
  <div className={'link-state '+(mcp==='ok'?'good':'warn')}><i/>{text}</div>
  <div className="link-actions">
   {id==='claude'&&mcp!=='ok'&&<button className="small-button" onClick={()=>call('mcpRegister')}><Plug size={16}/>In Claude Code eintragen</button>}
   {id==='claude'&&mcp!=='missing'&&<button className="small-button" onClick={()=>call('mcpUnregister')}><X size={16}/>Eintrag entfernen</button>}
   <button className="small-button" onClick={()=>call('copyMcp',{agent:id})}><Copy size={16}/>{copied===id?'Kopiert':'MCP-Konfiguration kopieren'}</button>
  </div>
  {mcp!=='ok'&&<p className="muted-note">{id==='claude'?'Nach dem Eintragen eine neue Claude-Sitzung starten, damit sie den Pi sieht.':'Die kopierte Konfiguration in Codex als lokalen STDIO-Server eintragen.'}</p>}
 </section>;
}

function piStateText(pi,connected) {
 const s=pi?.status;
 if(pi?.busy)return ['busy','Startet …'];
 if(!connected)return ['idle','Unbekannt, solange der SSH-Zugang nicht verbunden ist.'];
 if(!s)return ['idle','Noch nicht geprüft.'];
 if(s.error)return ['warn','Prüfung fehlgeschlagen: '+s.error];
 if(s.running)return ['good','Läuft. Chats in der Claude-App erreichen die Sitzung über Remote Control.'];
 if(!s.claude)return ['warn','Claude Code ist auf dem Pi nicht installiert.'];
 if(!s.tmux)return ['warn','tmux fehlt auf dem Pi (sudo apt install tmux).'];
 if(s.remoteControl===false)return ['warn','Die Claude-Version auf dem Pi kennt Remote Control noch nicht (auf dem Pi „claude update“).'];
 return ['warn','Aus. Chats in der Claude-App erreichen den Pi-Claude gerade nicht.'];
}

export function PiClaude({pi,root,home,connected,call}) {
 const [draft,setDraft]=useState({folder:pi?.folder||'',name:pi?.name||'Raspberry Pi',autostart:Boolean(pi?.autostart)});
 useEffect(()=>{call('piClaudeCheck');},[]);
 const folder=draft.folder.trim()||root;
 const folderBad=draft.folder.trim()!==''&&!draft.folder.trim().startsWith('/');
 const nameBad=!/^[\p{L}\p{N}_ .\-]{1,60}$/u.test(draft.name.trim());
 function save(next){const value={...draft,...next};setDraft(value);if((value.folder.trim()===''||value.folder.trim().startsWith('/'))&&/^[\p{L}\p{N}_ .\-]{1,60}$/u.test(value.name.trim()))call('piClaudeSave',{folder:value.folder.trim(),name:value.name.trim(),autostart:value.autostart});}
 const [tone,text]=piStateText(pi,connected);
 return <section className="link-section">
  <h3>Claude läuft auf dem Pi (Remote Control)</h3>
  <p className="muted-note">Etwas anderes als der Zugriff oben: Hier arbeitet Claude Code direkt auf dem Pi und ist in der Claude-App als eigene Sitzung erreichbar. Pi Relay startet sie nur auf Knopfdruck in einer tmux-Sitzung, die das Trennen übersteht, und ändert nichts an der Einrichtung des Pi.</p>
  <label className="field">Ordner auf dem Pi<input value={draft.folder} placeholder={root||home+'/Projekte'} aria-invalid={folderBad} onChange={e=>setDraft(d=>({...d,folder:e.target.value}))} onBlur={()=>save({})}/>{folderBad&&<small className="field-hint">{`Bitte einen absoluten Pfad angeben, z. B. ${home}/Projekte.`}</small>}</label>
  <label className="field">Name der Sitzung in der Claude-App<input value={draft.name} aria-invalid={nameBad} onChange={e=>setDraft(d=>({...d,name:e.target.value}))} onBlur={()=>save({})}/></label>
  <label className="permission"><input type="checkbox" checked={draft.autostart} onChange={e=>save({autostart:e.target.checked})}/><span><strong>Beim Verbinden automatisch starten</strong><small>Startet nur, wenn noch keine Sitzung läuft. Ein Autostart nach jedem Pi-Neustart ist Sache der Pi-Einrichtung.</small></span></label>
  <div className={'link-state '+tone}><i/>{text}</div>
  <div className="link-actions">
   <button className="small-button" disabled={pi?.busy||pi?.status?.running||!folder?.startsWith('/')||folderBad||nameBad} onClick={()=>{save({});call('piClaudeStart');}}><Play size={16}/>Claude auf dem Pi starten</button>
   <button className="small-button" disabled={pi?.busy||!connected} onClick={()=>call('piClaudeCheck')}><ArrowClockwise size={16}/>Status prüfen</button>
  </div>
  <p className="muted-note">Hängt die Sitzung (z. B. Anmeldung oder Ordner-Vertrauen beim ersten Start), im Pi-Terminal „tmux attach -t pi-relay-claude“ eingeben.</p>
 </section>;
}
