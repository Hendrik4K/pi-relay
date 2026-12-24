import { useEffect, useRef, useState } from 'react';
import { Copy, Plug, X, Play, ArrowClockwise, Check, CaretDown, CaretRight, Key, FileText, Sparkle, Pause, FolderSimple, FolderPlus } from '@phosphor-icons/react';
import { language } from './i18n.js';

// The agent view is a short checklist: every part is a section that is open while something is missing
// (with guidance, as automatic as possible) and folds into one line with a check mark once it is set up.
// Pi tools for chats on this PC (MCP) and Claude running on the Pi itself are different things and stay apart.

export function SetupSection({title,done,summary,children}) {
 const [open,setOpen]=useState(!done);
 useEffect(()=>{if(!done)setOpen(true);},[done]);
 return <details className={'setup-section'+(done?' done':'')} open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary><i className="setup-mark">{done&&<Check size={11} weight="bold"/>}</i><span className="setup-title">{title}</span><span className="setup-summary">{summary}</span><CaretDown className="setup-caret" size={14}/></summary>
  <div className="setup-body">{children}</div>
 </details>;
}

// For an agent on this PC, adapted from the README's setup prompt (Pi Relay itself is already installed here).
const PROMPT={
 de:`Hilf mir, für Pi Relay (eine Windows-Tray-App für den Raspberry Pi) einen SSH-Zugang zu meinem Raspberry Pi einzurichten. Pi Relay ist auf diesem Windows-PC schon installiert.
Prüfe zuerst nur und frag mich vor jeder Änderung:
1. Ist der OpenSSH-Client da (\`ssh -V\`)?
2. Finde meinen Pi im Netz (z. B. \`raspberrypi.local\` oder per ARP-Tabelle) oder frag mich nach der IP-Adresse und dem Benutzernamen.
3. Schau in \`~/.ssh/config\`, ob es schon einen Eintrag für den Pi gibt. Wenn nicht, schlag einen vor (\`Host MeinPi\`, \`HostName\`, \`User\`) und leg ihn nach meinem OK an.
4. Prüfe, ob ich einen SSH-Schlüssel habe. Lies niemals private Schlüssel. Erzeuge keinen neuen Schlüssel und kopiere keinen auf den Pi, ohne mich vorher zu fragen (für einen YubiKey: \`ssh-keygen -t ed25519-sk\`).
5. Prüfe per SSH, ob auf dem Pi Python 3 und ein VNC-Server laufen, der nur auf \`127.0.0.1:5900\` lauscht. Führe \`sudo\`-Befehle nur nach meinem OK aus; das Passwort tippe ich selbst.
6. Sag mir am Ende, dass ich in Pi Relay auf den Zugang klicke, um mich zu verbinden.`,
 en:`Help me set up an SSH access to my Raspberry Pi for Pi Relay (a Windows tray app for the Raspberry Pi). Pi Relay is already installed on this Windows PC.
Only check first and ask me before every change:
1. Is the OpenSSH client there (\`ssh -V\`)?
2. Find my Pi on the network (e.g. \`raspberrypi.local\` or via the ARP table) or ask me for its IP address and user name.
3. Look in \`~/.ssh/config\` for an entry for the Pi. If there is none, suggest one (\`Host MyPi\`, \`HostName\`, \`User\`) and add it after my OK.
4. Check whether I have an SSH key. Never read private keys. Don't create a new key or copy one to the Pi without asking me first (for a YubiKey: \`ssh-keygen -t ed25519-sk\`).
5. Check over SSH whether Python 3 and a VNC server listening only on \`127.0.0.1:5900\` run on the Pi. Run \`sudo\` commands only after my OK; I type the password myself.
6. At the end, tell me to click the access in Pi Relay to connect.`,
};

// No SSH access yet: three ways, from most to least automatic.
export function SshGuide({call,navigate}) {
 const [copied,setCopied]=useState(false);
 return <div className="setup-guide">
  <p className="muted-note">Pi Relay hat in deiner SSH-Konfiguration (~/.ssh/config) noch keinen Zugang zum Pi gefunden. So richtest du einen ein:</p>
  <ol>
   <li><strong>Automatisch mit deinem KI-Agenten</strong><span>Den Prompt in Claude Code oder Codex einfügen. Er sucht den Pi im Netz, schlägt den Eintrag vor und fragt vor jeder Änderung.</span><button className="small-button" onClick={()=>{navigator.clipboard?.writeText(PROMPT[language()]||PROMPT.de);setCopied(true);setTimeout(()=>setCopied(false),1600);}}><Sparkle size={16}/>{copied?'Kopiert':'Einrichtungs-Prompt kopieren'}</button></li>
   <li><strong>Selbst eintragen</strong><span>In der SSH-Konfiguration einen Block wie diesen ergänzen und speichern; Pi Relay liest ihn sofort ein:</span><code className="setup-code">{'Host MeinPi\n  HostName 192.168.1.50\n  User pi'}</code><button className="small-button" onClick={()=>call('openConfig')}><FileText size={16}/>SSH-Konfiguration öffnen</button></li>
   <li><strong>Schlüssel prüfen</strong><span>Für die Anmeldung braucht der Pi deinen öffentlichen Schlüssel. Hier siehst du, welche Schlüssel da sind.</span><button className="small-button" onClick={()=>navigate('keys')}><Key size={16}/>Schlüssel ansehen</button></li>
  </ol>
 </div>;
}

// Folder picker made of chips: a click picks a folder, it moves to the front as the selected chip and its
// subfolders fade in; a click on a selected chip goes back up one level. The Pi only lists visible folders in home.
// Folder chips on the Pi: click a folder to open it (its subfolders slide in), click a crumb to go back.
// "+ Neuer Ordner" creates one folder inside the folder shown, only on Enter, and opens it.
export function FolderPicker({alias,connected,value,onPick,suggestions,tree,made,extra=[],call}) {
 const [trail,setTrail]=useState([]);
 const [naming,setNaming]=useState(false),[name,setName]=useState(''),[waiting,setWaiting]=useState(0),[error,setError]=useState('');
 const [leaving,setLeaving]=useState(false);
 const timer=useRef(0);
 useEffect(()=>{if(connected&&alias)call('piFolders',{alias});},[alias,connected]);
 useEffect(()=>{setTrail([]);setNaming(false);},[alias]);
 useEffect(()=>{if(!waiting||made?.id!==waiting)return;setWaiting(0);if(made.error){setError(made.error);return;}setNaming(false);setName('');setError('');open(made.path);},[made]);
 useEffect(()=>()=>clearTimeout(timer.current),[]);
 if(!connected&&extra.length===0)return null;
 const current=trail[trail.length-1];
 const level=current?(tree?.[alias+'|'+current]?.folders):[...extra.map(e=>e.path),...(((connected&&suggestions?.[alias]?.folders)||[]).filter(f=>!extra.some(e=>e.path===f)))];
 const label=f=>extra.find(e=>e.path===f&&!current)?.label||f.split('/').pop();
 function move(next,picked){clearTimeout(timer.current);setLeaving(true);timer.current=setTimeout(()=>{setTrail(next);setLeaving(false);},140);onPick(picked);}
 function open(f){if(connected)call('piFolders',{alias,path:f});move([...trail,f],f);}
 function back(i){setNaming(false);move(trail.slice(0,i),i>0?trail[i-1]:'');}
 const parent=current||suggestions?.[alias]?.home;
 function create(){const n=name.trim();if(!n||waiting)return;const id=Date.now();setWaiting(id);setError('');call('piMkdir',{alias,parent,name:n,id});}
 const newChip=connected&&parent&&level&&(naming?<span className="folder-new">
  <input autoFocus value={name} maxLength={64} placeholder="Name des neuen Ordners" aria-label="Name des neuen Ordners" disabled={Boolean(waiting)} onChange={e=>{setName(e.target.value);setError('');}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();create();}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setNaming(false);setName('');setError('');}}}/>
  <button className="folder-chip" disabled={!name.trim()||Boolean(waiting)} onClick={create} title={'Anlegen in '+parent}>{waiting?'Legt an …':'Anlegen'}</button>
  {error&&<span className="folder-note error" role="alert">{error}</span>}
 </span>:<button className="folder-chip add" title={'Neuen Ordner anlegen in '+parent} onClick={()=>setNaming(true)}><FolderPlus size={13}/>Neuer Ordner</button>);
 return <div className={'folder-picker'+(leaving?' leaving':'')} aria-label="Vorschläge">
  {trail.length>0&&<div className="folder-trail">{trail.map((f,i)=><span key={f} className="folder-crumb-wrap">{i>0&&<CaretRight size={11}/>}<button className="folder-chip selected crumb" title={f+' (Klick: eine Ebene zurück)'} onClick={()=>back(i)}><FolderSimple size={13} weight="fill"/>{i===0?label(f):f.split('/').pop()}</button></span>)}</div>}
  <div className="folder-chips" key={trail.join('/')}>
   {!level?<span className="folder-note">Lädt …</span>:level.length===0?<span className="folder-note">{trail.length?'Keine Unterordner':'Keine Ordner gefunden'}</span>:level.map((f,i)=><button key={f} className={'folder-chip'+(value===f?' selected':'')} style={{animationDelay:Math.min(i,10)*18+'ms'}} title={f} onClick={()=>open(f)}><FolderSimple size={13}/>{label(f)}</button>)}
   {newChip}
  </div>
 </div>;
}

// SSH access, project folder and rights for one agent.
export function AccessSetup({id,draft,setDraft,saved,state,profiles,home,rootBlocked,rootReason,suggestions,folderChildren,folderMade,call,navigate,onGrant}) {
 const done=Boolean(saved.alias&&saved.root);
 const live=['ready','active','busy'].includes(state);
 const profile=profiles.find(p=>p.alias===draft.alias);
 const connected=profile?.state==='connected';
 const summary=done?saved.alias+' · '+saved.root+(live?'':' · Zugriff aus'):'Noch nicht eingerichtet';
 return <SetupSection title="Zugang und Projektordner" done={done} summary={summary}>
  {profiles.length===0?<SshGuide call={call} navigate={navigate}/>:<>
   <p className="dialog-description">Wähle einen SSH-Zugang und einen Unterordner als Projektordner. Ein bereits verbundener Zugang wird mitgenutzt.</p>
   <label className="field">SSH-Zugang<select value={draft.alias} onChange={e=>setDraft(a=>({...a,alias:e.target.value}))}><option value="">Zugang wählen</option>{profiles.map(p=><option key={p.alias} value={p.alias}>{p.alias} · {p.user}@{p.hostname}</option>)}</select></label>
   <label className="field">Projektordner auf dem Pi<input value={draft.root} placeholder={home+'/Projekte'} aria-invalid={rootBlocked} onChange={e=>setDraft(a=>({...a,root:e.target.value}))}/>{rootBlocked&&<small className="field-hint">{rootReason} Bitte einen Unterordner wählen, z. B. {home}/Projekte.</small>}</label>
   {draft.alias&&!connected&&<p className="muted-note setup-inline">Verbinde den Zugang, dann schlägt Pi Relay Ordner auf dem Pi vor. <button className="key-button" onClick={()=>call('connectProfile',{alias:draft.alias})}>Verbinden</button></p>}
   {draft.alias&&<FolderPicker alias={draft.alias} connected={connected} value={draft.root} onPick={f=>setDraft(a=>({...a,root:f}))} suggestions={suggestions} tree={folderChildren} made={folderMade} call={call}/>}
   <label className="permission"><input type="checkbox" checked={draft.allowWrite} onChange={e=>setDraft(a=>({...a,allowWrite:e.target.checked}))}/><span><strong>Dateien ändern erlauben</strong><small>Nur im Projektordner. Versteckte und ausführbare Dateien nur zusammen mit Befehlen.</small></span></label>
   <label className="permission"><input type="checkbox" checked={draft.allowCommands} onChange={e=>setDraft(a=>({...a,allowCommands:e.target.checked}))}/><span><strong>Befehle ausführen erlauben</strong><small>Befehle haben die Rechte des gewählten Pi-Benutzers. Der Projektordner ist dafür keine Sandbox.</small></span></label>
   <div className="dialog-actions"><button className="primary-action compact" disabled={!draft.alias||!draft.root.startsWith('/')||rootBlocked} onClick={onGrant}><Plug size={18}/>{connected?'Zugriff freigeben':'Verbinden & freigeben'}</button><button className="small-button" onClick={()=>call('disconnectAgent',{agent:id})}><Pause size={17}/>Zugriff beenden</button></div>
  </>}
 </SetupSection>;
}

const clientNames = {claude:'Claude Code',codex:'Codex'};

export function McpLink({id,mcp,copied,call}) {
 const client=clientNames[id];
 const text=mcp==='ok'?client+' kennt Pi Relay.':mcp==='stale'?client+' hat einen alten Pi-Relay-Eintrag (anderer Programmpfad).':client+' kennt Pi Relay noch nicht.';
 return <SetupSection title="Pi-Zugriff für Chats auf diesem PC" done={mcp==='ok'} summary={mcp==='ok'?'Eingetragen':mcp==='stale'?'Veraltet':'Nicht eingetragen'}>
  <p className="muted-note">{`Damit Chats in ${client} auf diesem PC den freigegebenen Ordner nutzen können, muss ${client} Pi Relay als MCP-Server kennen. Die MCP-Brücke nutzt den Zugang oben; den separaten SSH-Zugang im Agent-Client deaktiviert lassen.`}</p>
  <div className={'link-state '+(mcp==='ok'?'good':'warn')}><i/>{text}</div>
  <div className="link-actions">
   {id==='claude'&&mcp!=='ok'&&<button className="small-button" onClick={()=>call('mcpRegister')}><Plug size={16}/>In Claude Code eintragen</button>}
   {id==='claude'&&mcp!=='missing'&&<button className="small-button" onClick={()=>call('mcpUnregister')}><X size={16}/>Eintrag entfernen</button>}
   <button className="small-button" onClick={()=>call('copyMcp',{agent:id})}><Copy size={16}/>{copied===id?'Kopiert':'MCP-Konfiguration kopieren'}</button>
  </div>
  {mcp!=='ok'&&<p className="muted-note">{id==='claude'?'Nach dem Eintragen eine neue Claude-Sitzung starten, damit sie den Pi sieht.':'Die kopierte Konfiguration in Codex als lokalen STDIO-Server eintragen.'}</p>}
 </SetupSection>;
}

function piStateText(pi,connected) {
 const s=pi?.status;
 if(pi?.busy)return ['busy','Startet …'];
 if(!connected)return ['idle','Unbekannt, solange der SSH-Zugang nicht verbunden ist.'];
 if(!s)return ['idle','Noch nicht geprüft.'];
 if(s.error)return ['warn','Prüfung fehlgeschlagen: '+s.error];
 if(s.running)return ['good','Läuft. Chats in der Claude-App erreichen die Sitzung über Remote Control.'];
 if(!s.claude)return ['warn','Claude Code ist auf dem Pi nicht installiert. Im Pi-Terminal installieren:','curl -fsSL https://claude.ai/install.sh | bash'];
 if(!s.tmux)return ['warn','tmux fehlt auf dem Pi. Im Pi-Terminal installieren (das Passwort tippst du selbst):','sudo apt install tmux'];
 if(s.remoteControl===false)return ['warn','Die Claude-Version auf dem Pi kennt Remote Control noch nicht. Im Pi-Terminal aktualisieren:','claude update'];
 return ['warn','Aus. Chats in der Claude-App erreichen den Pi-Claude gerade nicht.'];
}

export function PiClaude({pi,root,home,alias,connected,suggestions,folderChildren,folderMade,call}) {
 // The project folder from above is the ready-made choice; the Pi's own folders follow as one-click chips.
 const [draft,setDraft]=useState({folder:pi?.folder||root||'',name:pi?.name||'Raspberry Pi',autostart:Boolean(pi?.autostart)});
 useEffect(()=>{call('piClaudeCheck');},[]);
 const folder=draft.folder.trim()||root;
 const folderBad=draft.folder.trim()!==''&&!draft.folder.trim().startsWith('/');
 const nameBad=!/^[\p{L}\p{N}_ .\-]{1,60}$/u.test(draft.name.trim());
 function save(next){const value={...draft,...next};setDraft(value);if((value.folder.trim()===''||value.folder.trim().startsWith('/'))&&/^[\p{L}\p{N}_ .\-]{1,60}$/u.test(value.name.trim()))call('piClaudeSave',{folder:value.folder.trim(),name:value.name.trim(),autostart:value.autostart});}
 const [tone,text,command]=piStateText(pi,connected);
 const running=Boolean(pi?.status?.running);
 return <SetupSection title="Claude läuft auf dem Pi (Remote Control)" done={running} summary={running?'Läuft · '+(pi?.name||draft.name):pi?.busy?'Startet …':connected?'Aus':'Unbekannt'}>
  <p className="muted-note">Etwas anderes als der Zugriff oben: Hier arbeitet Claude Code direkt auf dem Pi und ist in der Claude-App als eigene Sitzung erreichbar. Pi Relay startet sie nur auf Knopfdruck in einer tmux-Sitzung, die das Trennen übersteht, und ändert nichts an der Einrichtung des Pi.</p>
  <label className="field">Ordner auf dem Pi<input value={draft.folder} placeholder={root||home+'/Projekte'} aria-invalid={folderBad} onChange={e=>setDraft(d=>({...d,folder:e.target.value}))} onBlur={()=>save({})}/>{folderBad&&<small className="field-hint">{`Bitte einen absoluten Pfad angeben, z. B. ${home}/Projekte.`}</small>}</label>
  <FolderPicker alias={alias} connected={connected} value={folder} onPick={f=>save({folder:f})} suggestions={suggestions} tree={folderChildren} made={folderMade} extra={root?[{path:root,label:'Projektordner'}]:[]} call={call}/>
  {alias&&!connected&&<p className="muted-note setup-inline">Verbinde den Zugang, dann schlägt Pi Relay Ordner auf dem Pi vor. <button className="key-button" onClick={()=>call('connectProfile',{alias})}>Verbinden</button></p>}
  <label className="field">Name der Sitzung in der Claude-App<input value={draft.name} aria-invalid={nameBad} onChange={e=>setDraft(d=>({...d,name:e.target.value}))} onBlur={()=>save({})}/></label>
  <label className="permission"><input type="checkbox" checked={draft.autostart} onChange={e=>save({autostart:e.target.checked})}/><span><strong>Beim Verbinden automatisch starten</strong><small>Startet nur, wenn noch keine Sitzung läuft. Ein Autostart nach jedem Pi-Neustart ist Sache der Pi-Einrichtung.</small></span></label>
  <div className={'link-state '+tone}><i/>{text}</div>
  {command&&<CopyCommand text={command}/>}
  <div className="link-actions">
   <button className="small-button" disabled={pi?.busy||running||!folder?.startsWith('/')||folderBad||nameBad} onClick={()=>{save({});call('piClaudeStart');}}><Play size={16}/>Claude auf dem Pi starten</button>
   <button className="small-button" disabled={pi?.busy||!connected} onClick={()=>call('piClaudeCheck')}><ArrowClockwise size={16}/>Status prüfen</button>
  </div>
  <PiVersions status={pi?.status}/>
  <p className="muted-note">Hängt die Sitzung (z. B. Anmeldung oder Ordner-Vertrauen beim ersten Start), im Pi-Terminal diesen Befehl eingeben:</p>
  <CopyCommand text="tmux attach -t pi-relay-claude"/>
 </SetupSection>;
}

// Installed versions on the Pi, read only. Claude Code updates itself; tmux comes with the Pi's own updates
// (Pi Relay starts sessions with "new-session -e", which needs tmux 3.0 or newer).
function PiVersions({status}) {
 if(!status||(!status.claudeVersion&&!status.tmuxVersion))return null;
 const tmuxOld=status.tmuxVersion&&parseInt(status.tmuxVersion,10)<3;
 return <div className="pi-versions">
  <span className="muted-note">{'Auf dem Pi: '+[status.claudeVersion&&'Claude Code '+status.claudeVersion,status.tmuxVersion&&'tmux '+status.tmuxVersion].filter(Boolean).join(' · ')}</span>
  {tmuxOld?<><span className="muted-note">tmux ist zu alt für Pi Relay (mindestens 3.0). Im Pi-Terminal aktualisieren (das Passwort tippst du selbst):</span><CopyCommand text="sudo apt update && sudo apt install tmux"/></>
  :<span className="muted-note">Claude Code aktualisiert sich selbst, tmux kommt mit den normalen Pi-Updates (sudo apt upgrade).</span>}
 </div>;
}

// A command for the Pi terminal, shown as code with a copy button (nothing runs by itself).
function CopyCommand({text}) {
 const [copied,setCopied]=useState(false);
 return <div className="setup-inline copy-command"><code className="setup-code">{text}</code><button className="small-button" onClick={()=>{navigator.clipboard?.writeText(text);setCopied(true);setTimeout(()=>setCopied(false),1600);}}><Copy size={16}/>{copied?'Kopiert':'Kopieren'}</button></div>;
}

// Start page while nothing is set up yet: one card with the next step instead of an empty panel.
export function FirstRunCard({call,navigate}) {
 return <div className="first-run">
  <strong>Willkommen bei Pi Relay</strong>
  <p className="muted-note">Noch ist kein Pi eingerichtet. Ein SSH-Zugang reicht für den Anfang; alles Weitere führt Pi Relay Schritt für Schritt.</p>
  <SshGuide call={call} navigate={navigate}/>
 </div>;
}
