"""Build an idempotent import from the inspected PDF inventory."""
import argparse
import base64
import json
import re
from pathlib import Path

inventory = json.loads(Path('.private/domain-content/verified-inventory.json').read_text(encoding='utf-8'))
providers = [('Forage', 'theforage.com'), ('IBM SkillsBuild', 'skillsbuild.org'),
             ('Infosys Springboard', 'infyspringboard.onwingspan.com'), ('AWS Educate', 'aws.amazon.com'),
             ('Cisco', 'cisco.com'), ('Cisco', 'skillsforall.com'), ('Simplilearn', 'simplilearn.com'),
             ('HP LIFE', 'life-global.org'), ('HubSpot', 'hubspot.com'), ('Google Skillshop', 'skillshop'),
             ('Semrush', 'semrush.com'), ('Kaggle', 'kaggle.com')]
catalog = []
for source in inventory:
    domain = source['domain']
    record = {key: source[key] for key in ('filename', 'domain', 'sha256', 'byte_size', 'weeks')}
    record['key'] = 'handbook:' + domain if domain else 'universal-guidance'
    record['version'] = '2027.01.' + source['sha256'][:8]
    record['options'] = []
    # The Cloud table vertically centers its Week 4 label below the first line.
    # Preserve the verified page 3 row boundary rather than the label baseline.
    if domain == 'cloud-devops':
        record['weeks'][2]['core_work'] = record['weeks'][2]['core_work'].split(' Production-style')[0]
        record['weeks'][2]['evidence'] = record['weeks'][2]['evidence'].split(' Architecture diagram')[0]
        record['weeks'][3]['core_work'] = 'Production-style deployment architecture; ' + record['weeks'][3]['core_work']
        record['weeks'][3]['evidence'] = 'Architecture diagram + notes; ' + record['weeks'][3]['evidence']
    for week in record['weeks']:
        titles = [item.strip() for item in week['core_work'].split(';') if item.strip()]
        proofs = [item.strip() for item in week['evidence'].split(';') if item.strip()]
        week['tasks'] = [{
            'id': 'week-' + str(week['week']) + '-task-' + str(index + 1),
            'title': title,
            'instructions': title + '\nExpected evidence: ' + (proofs[index] if len(proofs) == len(titles) else week['evidence']),
            'expected_evidence': proofs[index] if len(proofs) == len(titles) else week['evidence'],
            'required': True, 'required_fields': [], 'evidence_required': True,
            'allowed_evidence': ['files', 'github', 'demo', 'drive'],
            'source_document_key': record['key'], 'source_page': week['source_page'],
        } for index, title in enumerate(titles)]
    if domain:
        text = ' '.join(re.sub(r'\s+', ' ', page['text']) for page in source['pages'])
        section = text[text.find('Approved External'):]
        markers = list(re.finditer(r'\b0([1-5])\s+', section))[:5]
        if len(markers) != 5:
            raise ValueError('Five credential options were not located: ' + domain)
        for index, marker in enumerate(markers):
            end = markers[index + 1].start() if index < 4 else len(section)
            description = section[marker.end():end]
            for stop in ('Third-party credential notice', 'MAKE THE EXTERNAL', 'A Simple 4-Credential', 'GitHub + LinkedIn'):
                description = description.split(stop)[0]
            if domain == 'mechatronics':
                issuers = ['Autodesk', 'Autodesk', 'MathWorks', 'MathWorks', 'Forage']
                targets = ['fusion360-cad-mechanical-design-cert-prep', '/course/drawing', '/matlab-onramp/', '/simulink-onramp/', 'robotics-controls-aozc']
                issuer = issuers[index]
                link = next(link for link in source['links'] if targets[index] in link['url'])
            else:
                issuer, host = next((issuer, host) for issuer, host in providers if issuer.lower() in description[:100].lower())
                possible = [link for link in source['links'] if host in link['url']]
                if not possible and issuer == 'Cisco':
                    possible = [link for link in source['links'] if 'skillsforall.com' in link['url']]
                link = possible[0]
            record['options'].append({'issuer': issuer, 'url': link['url'], 'source_page': link['page'],
                'title': (['Autodesk Fusion CAD Mechanical Design Certification Prep', 'Autodesk Drawing', 'MATLAB Onramp', 'Simulink Onramp', 'Forage Robotics and Controls'][index] if domain == 'mechatronics' else issuer + ' — ' + domain.replace('-', ' ') + ' credential option'), 'description': description.strip()})
    catalog.append(record)
Path('content').mkdir(exist_ok=True)
Path('content/internship-handbooks-2027.json').write_text(json.dumps(catalog, ensure_ascii=False, indent=2), encoding='utf-8')
encoded = base64.b64encode(json.dumps(catalog, ensure_ascii=False).encode()).decode()
Path('.private/domain-content/catalog-base64.txt').write_text(encoded, encoding='ascii')
parser = argparse.ArgumentParser()
parser.add_argument('--unapplied-migration', type=Path, help='Explicitly update a new, unapplied migration snapshot only')
args = parser.parse_args()
for migration in ([args.unapplied_migration] if args.unapplied_migration else []):
    sql = migration.read_text(encoding='utf-8')
    sql = re.sub(r"decode\('[A-Za-z0-9+/=]+','base64'\)", "decode('" + encoded + "','base64')", sql)
    migration.write_text(sql, encoding='utf-8')
print('Prepared', len(catalog), 'PDF resources,', sum(len(r['weeks']) for r in catalog), 'weekly groups and', sum(len(r['options']) for r in catalog), 'credential options.')
