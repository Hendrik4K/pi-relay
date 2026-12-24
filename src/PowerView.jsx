import { useEffect, useRef, useState } from 'react';
import { Power, ArrowClockwise, Plug, Warning } from '@phosphor-icons/react';

// Shut down or restart the Pi, opened from the settings footer. Only the two buttons here trigger it. The check
// for running backups belongs to this opening of the view (id) and is repeated while the view is open.
export function PowerView({power,profile,board,connected,connecting,visible,call,onCancel,onDone}) {
 const [id,setId]=useState(()=>Date.now()),mounted=useRef(false);
 const alias=profile?.alias||'';
 const mine=power?.id===id?power:null;
 const [facts,setFacts]=useState(null),[error,setError]=useState('');
 // Reopening the hidden panel starts over: an old "nothing is running" must not be trusted.
 useEffect(()=>{if(!mounted.current){mounted.current=true;return;}if(visible){setId(Date.now());setFacts(null);setError('');}},[visible]);
 useEffect(()=>{if(mine&&('running' in mine||'failed' in mine))setFacts(mine);},[mine]);
 // The refusal stays readable while the check for backups goes on.
 useEffect(()=>{if(mine?.error)setError(mine.error);},[mine]);
 const busy=mine?.busy;
 useEffect(()=>{if(!visible||!connected||busy)return;const check=()=>call('powerCheck',{alias,id});check();const timer=setInterval(check,15000);return()=>clearInterval(timer);},[visible,connected,alias,id,Boolean(busy)]);
 useEffect(()=>{if(mine?.done)onDone();},[mine?.done]);
 if(!connected)return <div className="power-view"><p className="power-target"><strong>{board}</strong>{profile&&<code>{profile.hostname}</code>}</p>
  <p>Der Pi ist nicht verbunden. Zum Herunterfahren braucht Pi Relay die SSH-Verbindung.</p>
  <div className="power-actions"><button className="small-button" onClick={onCancel}>Abbrechen</button><button className="primary-action compact" disabled={!profile||connecting} onClick={()=>call('connectProfile',{alias})}><Plug size={18}/>{connecting?'Verbinden …':'Verbinden'}</button></div></div>;
 const jobs=facts?[...(facts.running||[]).map(name=>name+' läuft.'),...(facts.restClient?['Ein anderes Gerät nutzt gerade den restic-Sicherungsdienst.']:[]),
  ...(facts.writing||[]).slice(0,2).map(w=>'Ein PC schreibt auf die Freigabe „'+w.share+'“: '+w.file),...((facts.writing||[]).length>2?['und '+(facts.writing.length-2)+' weitere offene Dateien']:[])]:[];
 const risky=jobs.length>0,act=action=>{setError('');call('powerPi',{alias,id,power:action,confirm:true});};
 return <div className="power-view">
  <p className="power-target"><strong>{board}</strong><code>{profile.hostname}</code></p>
  <p>Solange der Pi aus ist, fehlen seine Dienste, z. B. Pi-hole, Sicherungen und das Netzlaufwerk. Einschalten geht danach nur am Gerät mit dem Einschaltknopf.</p>
  <div className={'power-check'+(risky?' warn':'')} role="status">
   {error?<p className="power-error">{error}</p>
   :!facts?<p>Prüft, ob gerade eine Sicherung läuft …</p>
   :facts.failed?<p>Ob gerade eine Sicherung läuft, ließ sich nicht prüfen.</p>
   :risky?<><p><Warning size={17} weight="fill"/><strong>Das würde jetzt abbrechen:</strong></p><ul>{jobs.map(job=><li key={job} title={job}>{job}</li>)}</ul></>
   :facts.writing===null?<p>Keine laufende Sicherung auf dem Pi erkannt. Ob ein PC gerade auf eine Freigabe schreibt, ließ sich nicht prüfen.</p>
   :<p className="good"><i/>Keine laufende Sicherung erkannt.</p>}
  </div>
  <div className="power-actions"><button className="small-button" disabled={Boolean(busy)} onClick={onCancel}>Abbrechen</button>
   <button className="small-button power-restart" disabled={!facts||Boolean(busy)} onClick={()=>act('reboot')}><ArrowClockwise size={18}/>{busy==='reboot'?'Startet neu …':'Neu starten'}</button>
   <button className="primary-action compact" disabled={!facts||Boolean(busy)} onClick={()=>act('poweroff')}><Power size={18}/>{busy==='poweroff'?'Fährt herunter …':'Herunterfahren'}</button></div>
 </div>;
}
