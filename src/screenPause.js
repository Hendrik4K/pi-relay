// Picture pause while the Pi screen window is minimized: nobody sees it, so the Pi need not encode, send and
// this page decode a single frame. noVNC asks the server for every next picture (or, with continuous updates,
// the server pushes by itself). While paused, those requests are held back and continuous updates are switched
// off; the connection itself stays, so the Pi clipboard, bell and microphone keep working. On resume one request
// brings everything that changed meanwhile, so the picture is current right away.
// This reaches into noVNC's message helpers and a few internal fields (_sock, _fbWidth, _fbHeight,
// _enabledContinuousUpdates, _rfbConnectionState); tests/ui-screen.cjs checks both paths on every build.
import RFB from '@novnc/novnc';

const original = { update: RFB.messages.fbUpdateRequest, continuous: RFB.messages.enableContinuousUpdates };
let held = null;   // { client, request, full, continuous } while paused

RFB.messages.fbUpdateRequest = function (sock, incremental, ...rest) {
 if (held && held.client._sock === sock) { held.request = true; held.full ||= !incremental; return; }
 return original.update.call(this, sock, incremental, ...rest);
};
RFB.messages.enableContinuousUpdates = function (sock, enable, ...rest) {
 if (held && held.client._sock === sock && enable) { held.continuous = true; return; }
 return original.continuous.call(this, sock, enable, ...rest);
};

export function pausePicture(client) {
 if (!client || held?.client === client) return;
 resumePicture();
 held = { client, request: false, full: false, continuous: false };
 if (client._enabledContinuousUpdates) {
  held.continuous = true;
  original.continuous(client._sock, false, 0, 0, client._fbWidth, client._fbHeight);
 }
}

export function resumePicture() {
 const h = held; held = null;
 if (!h || h.client._rfbConnectionState !== 'connected') return;
 const c = h.client;
 if (h.continuous) { c._enabledContinuousUpdates = true; original.continuous(c._sock, true, 0, 0, c._fbWidth, c._fbHeight); }
 original.update(c._sock, !h.full, 0, 0, c._fbWidth, c._fbHeight);
}

export const pictureHeld = () => held !== null;
