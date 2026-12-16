#!/usr/bin/env python3
"""Merge local artwork into the catalog and omit non-game source templates."""
import json
import hashlib
import re
import subprocess
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
path=ROOT/'catalog.js';raw=path.read_text(encoding='utf8');items=json.loads(raw.split('=',1)[1].strip().rstrip(';'))
art=json.loads((ROOT/'artwork.json').read_text(encoding='utf8'))
previews=json.loads((ROOT/'cover-thumbnails.json').read_text()) if (ROOT/'cover-thumbnails.json').exists() else {}
removed=[x for x in items if '/000_Templates/' in x['source']]
items=[x for x in items if '/000_Templates/' not in x['source']]
helper_tag=re.compile(rb'<script data-turbo-local(?: data-[\w-]+="[^"<>]*")* src="([^"<>]+)"></script>')
emulator_core=re.compile(rb"""\b(?:EJS_core\s*=|core\s*:)\s*["'](\w+)["']""")
file_cores={'nes','snes','gba','mgba','nds','segaMD','parallel_n64','psx'}
helpers={
 b'../../../vendor/games/snes-mouse.js':'snesMouse',
 b'unity-parts.js':'parts',
 b'clickteam-archive.js':'clickteam',
 b'../../vendor/games/construct-paths.js':'construct',
 b'../../vendor/games/playables-host.js':'playables',
 b'../../vendor/games/local-effects.js':'effects',
 b'../../vendor/games/howler/howler.min.js':'howler',
 b'../../vendor/games/jquery/jquery-2.1.1.min.js':'jquery2',
 b'../../vendor/games/jquery/jquery-3.4.1.min.js':'jquery3',
}
missing=[]
for item in items:
 cover=art.get(item['id']) or art.get(item['source'])
 if not cover or not (ROOT/cover['image']).is_file():missing.append(item['id']);continue
 original=ROOT/cover['image'];preview=previews.get(cover['image'])
 valid_preview=preview and (ROOT/preview['image']).is_file() and hashlib.sha256(original.read_bytes()).hexdigest()==preview.get('source_sha256')
 item['image']=preview['image'] if valid_preview else cover['image'];item['imageType']=cover.get('type','source-artwork')
 if cover.get('fit')=='contain':item['imageFit']='contain'
 else:item.pop('imageFit',None)
 source=ROOT/item['source'];size=source.stat().st_size
 if size>2*1024*1024:item['sourceBytes']=size
 else:item.pop('sourceBytes',None)
 # Some small launchers also require a normal HTTP document URL. Only
 # navigate directly when the isolated storage bridge is already installed.
 # A few Construct exports inline their CSS before referencing the library.
 with source.open('rb') as file:header=file.read(32768)
 # Identify the actual support files before launch so the browser can request
 # them alongside the game page, regardless of its age or category.
 core_match=emulator_core.search(header) if item['category']=='emulator' or b'data-turbo-emulator' in header else None
 core=core_match[1].decode('ascii') if core_match else None
 # Never reuse an unavailable launcher or accept a user-provided engine URL.
 # FBNeo requires an exact archive name, even for a local file.
 supported=core in file_cores or (core=='arcade' and b'/simpsons.zip"' in header)
 if item.get('sourceStatus')=='unavailable' and supported:item['fileCore']=core
 else:item.pop('fileCore',None)
 # Detached OpenFL sprites can abort the entire preload on one failed image.
 # Identify these launchers before entering a direct or srcdoc player.
 if b'<base' in header and b'https://cdn.jsdelivr.net/gh/' in header and re.search(rb'\blime\.embed\s*\(',header):item['openFL']=True
 else:item.pop('openFL',None)
 # Isolated Godot exports can opt into saving known user files only.
 for flag,key in [(b'userfs','userFiles'),(b'pad','touchPad')]:
  profile=re.search(rb'<head [^>]*?\bdata-turbo-'+flag+rb'="([a-z0-9-]+)"',header)
  if profile:item[key]=profile[1].decode('ascii')
  else:item.pop(key,None)
 helper=helper_tag.search(header)
 if helper and helper[1] in helpers:
  item['playerAssets']=helpers[helper[1]]
 elif core in ('nds','melonds','desmume','desmume2015'):
  item['playerAssets']='nds'
 elif core in ('arcade','fbneo'):
  item['playerAssets']='cabinet'
 elif (item['source']=='games/'+item['id']+'.html'
       and b'<link rel="stylesheet" href="arcade/arcade.css">' in header
       and b'<script defer src="arcade/arcade.js"></script>' in header
       and ('<script defer src="arcade/'+item['id']+'.js"></script>').encode() in header):
  item['playerAssets']='arcade'
 else:item.pop('playerAssets',None)
 # A few historical HTML entries use the same EmulatorJS runtime. Preserve
 # their categories, addresses and existing saves when sharing the launcher.
 if b'data-turbo-emulator' in header:item['emulatorLauncher']=True
 else:item.pop('emulatorLauncher',None)
 if b'data-turbogames-direct' in header:
  before_base=header.lower().split(b'<base ',1)[0]
  if b'player-compat.js' not in before_base or b'vendor/indexeddb/indexeddb.js' not in before_base:
   raise SystemExit('Missing local save bridge before asset base: '+item['source'])
  item['directLaunch']=True
 else:item.pop('directLaunch',None)
if missing:raise SystemExit('Missing image coverage: '+str(missing[:10]))
# Derive genre hints once at build time instead of repeating every title regex
# during startup on a phone. Explicit hand-authored genres stay authoritative.
node="const m=require('./game-categories.js');let s='';process.stdin.setEncoding('utf8');process.stdin.on('data',x=>s+=x);process.stdin.on('end',()=>process.stdout.write(JSON.stringify(JSON.parse(s).map(x=>m.genresFor(x)))));"
hints=json.loads(subprocess.check_output(['node','-e',node],input=json.dumps(items).encode(),cwd=ROOT))
for item,genres in zip(items,hints):item['genreHints']=genres
path.write_text('window.TURBO_CATALOG = '+json.dumps(items,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf8')
previous_report=ROOT/'reports/catalog-build.json'
previous_omitted=json.loads(previous_report.read_text()).get('omitted_templates',[]) if previous_report.exists() else []
report={'items':len(items),'source_artwork':sum(x['imageType']=='source-artwork' for x in items),'illustrated_covers':sum(x['imageType']!='source-artwork' for x in items),'omitted_templates':sorted(set(previous_omitted+[x['source'] for x in removed]))}
(ROOT/'reports').mkdir(exist_ok=True);(ROOT/'reports/catalog-build.json').write_text(json.dumps(report,indent=2),encoding='utf8')
print(json.dumps({k:v for k,v in report.items() if k!='omitted_templates'}))
