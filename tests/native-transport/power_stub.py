"""Stands in for the Pi worker in the shutdown checks: it only writes the requested action to a log file."""
import json, os, sys
mode, log = sys.argv[1], sys.argv[2]
def say(value): print(json.dumps(value), flush=True)
say({'ready': True, 'protocol': 3})
for line in sys.stdin:
    request = json.loads(line)
    if request['op'] == 'pi_power_check':
        say({'id': request['id'], 'ok': True, 'result': {'running': ['restic check'], 'writing': None, 'restClient': True}}); continue
    with open(log, 'a', encoding='utf-8') as f: f.write(request['args']['action'] + '\n')
    if mode == 'drop': os._exit(0)
    if mode == 'refuse': say({'id': request['id'], 'ok': False, 'error': 'Dieser Pi-Benutzer darf den Pi nicht ohne Passwort ausschalten.'})
    else: say({'id': request['id'], 'ok': True, 'result': {'accepted': request['args']['action']}})
