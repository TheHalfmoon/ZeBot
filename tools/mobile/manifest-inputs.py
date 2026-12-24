"""Inventory candidate Android manifest inputs offline. Does not merge or authorize a build."""
import sys
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET
import hashlib,json
stage=Path(sys.argv[1]).resolve(strict=True)
cache=Path(sys.argv[2]).resolve(strict=True)/'caches/modules-2/files-2.1'
report={'scope':'All candidate configurations, including test and debug inputs. No manifest merge or app build.','inspected':0,'absent':[],'permissions':{}}
def inspect(label,raw):
    root=ET.fromstring(raw)
    for item in root:
        if item.tag.startswith('uses-permission') and item.get('{http://schemas.android.com/tools}node')!='remove':
            name=item.get('{http://schemas.android.com/apk/res/android}name')
            report['permissions'].setdefault(name,[]).append(label)
xml=ET.parse(stage/'android/gradle/verification-metadata.xml')
for module in xml.findall('.//{*}component'):
    g,n,v=(module.get(k) for k in ('group','name','version'))
    for a in module.findall('{*}artifact'):
        name=a.get('name')
        if not name.endswith('.aar'):continue
        files=list((cache/g/n/v).glob('*/'+name))
        if not files and name.startswith('expo.modules.'):
            files=list((stage/'node_modules').glob('expo*/local-maven-repo/**/'+name))
        if not files:
            report['absent'].append(name)
            continue
        path=files[0]
        with path.open('rb') as f:
            if hashlib.file_digest(f,'sha256').hexdigest()!=a.find('{*}sha256').get('value'): raise ValueError(name)
        with ZipFile(path) as z:
            inspect(name,z.read('AndroidManifest.xml'))
        report['inspected']+=1
for path in sorted((stage/'node_modules').glob('expo*/android/src/main/AndroidManifest.xml')):
    inspect(path.parts[-5],path.read_bytes())
for path in sorted((stage/'android/app/src').glob('*/AndroidManifest.xml')):
    inspect('app/'+path.parent.name,path.read_bytes())
print(json.dumps(report,indent=2))
