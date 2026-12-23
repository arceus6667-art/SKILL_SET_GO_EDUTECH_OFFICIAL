"""Extract source-faithful handbook inventory. No external URLs are inferred."""
import argparse
import hashlib
import json
import re
from pathlib import Path
import pymupdf

DOMAIN_PARTS = {
    'AI_ML': 'ai-machine-learning', 'App_Development': 'mobile-app-development',
    'Blockchain_Web3': 'blockchain-web3', 'Cloud_DevOps': 'cloud-devops',
    'Cybersecurity': 'cybersecurity', 'Data_Science': 'data-science',
    'Digital_Marketing_SEO': 'digital-marketing-seo',
    'Financial_Engineering': 'financial-engineering', 'Mechatronics': 'mechatronics',
    'Python_Development': 'python-programming', 'UI_UX_Design': 'ui-ux-design',
    'Web_Development': 'web-development',
}

def compact(text):
    return re.sub(r'\s+', ' ', text).strip()

def inspect_pdf(file, domain):
    document = pymupdf.open(file)
    record = {'filename': file.name, 'domain': domain, 'sha256': hashlib.sha256(file.read_bytes()).hexdigest(),
              'byte_size': file.stat().st_size, 'pages': [], 'links': [], 'weeks': []}
    for index, page in enumerate(document):
        text = page.get_text()
        record['pages'].append({'page': index + 1, 'text': text})
        record['links'].extend({'page': index + 1, 'url': link['uri']} for link in page.get_links() if link.get('uri'))
        if 'ROADMAP' not in text:
            continue
        words = page.get_text('words')
        starts = []
        for word_index, word in enumerate(words[:-1]):
            if word[4] == 'Week' and word[0] < 160 and words[word_index + 1][4] in ('1', '2', '3', '4'):
                starts.append((int(words[word_index + 1][4]), word[1]))
        if len(starts) != 4:
            continue
        for position, (week, top) in enumerate(starts):
            bottom = starts[position + 1][1] - 7 if position < 3 else min(
                [word[1] for word in words if word[4] in ('Important', 'Your') and word[1] > top] or [top + 45])
            columns = [compact(' '.join(word[4] for word in words
                       if left <= (word[0] + word[2]) / 2 < right
                       and top - 7 <= (word[1] + word[3]) / 2 < bottom))
                       for left, right in ((45, 160), (160, 378), (378, page.rect.width - 40))]
            record['weeks'].append({'week': week, 'title': columns[0], 'core_work': columns[1],
                                    'evidence': columns[2], 'source_page': index + 1})
    return record

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('folder', type=Path)
    parser.add_argument('universal', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    records = []
    for part, domain in DOMAIN_PARTS.items():
        matches = list(args.folder.glob('*' + part + '*Final.pdf'))
        if len(matches) != 1:
            raise ValueError('Expected one primary handbook for ' + domain)
        records.append(inspect_pdf(matches[0], domain))
    records.append(inspect_pdf(args.universal, None))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(records, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps([{'domain': r['domain'], 'pages': len(r['pages']), 'weeks': len(r['weeks'])} for r in records]))

if __name__ == '__main__':
    main()
