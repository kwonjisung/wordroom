import re, json, sys, os, glob
usfm_dir, bible_json, out = sys.argv[1:4]
B = json.load(open(bible_json))['books']
CODES = ['GEN','EXO','LEV','NUM','DEU','JOS','JDG','RUT','1SA','2SA','1KI','2KI','1CH','2CH','EZR','NEH','EST','JOB','PSA','PRO','ECC','SNG','ISA','JER','LAM','EZK','DAN','HOS','JOL','AMO','OBA','JON','MIC','NAM','HAB','ZEP','HAG','ZEC','MAL',
 'MAT','MRK','LUK','JHN','ACT','ROM','1CO','2CO','GAL','EPH','PHP','COL','1TH','2TH','1TI','2TI','TIT','PHM','HEB','JAS','1PE','2PE','1JN','2JN','3JN','JUD','REV']
files = {}
for f in glob.glob(os.path.join(usfm_dir, '*')):
    with open(f, encoding='utf-8-sig') as fh: first = fh.readline()
    m = re.match(r'\\id\s+(\w+)', first)
    if m: files[m.group(1)] = f
PARA = {'p','pi','pi1','pi2','pc','po'}
SEC = re.compile(r'^(s\d?|ms\d?|d)$')
out_books = []; stats = [0, 0]; mismatch = []
for bi, code in enumerate(CODES):
    kchs = B[bi]['c']
    chap = [dict(p=[], s=[]) for _ in kchs]
    c = 0; pend = None; seen_text = False
    for line in open(files[code], encoding='utf-8-sig'):
        for tok in re.finditer(r'\\(\w+)\*?\s*([^\\]*)', line):
            mk, rest = tok.group(1), tok.group(2)
            if mk == 'c': c = int(rest.split()[0]); pend = 'p'; continue
            if mk == 'v':
                v = int(re.match(r'\d+', rest).group())
                if pend == 'b': pend = None
                if c and c <= len(kchs) and v <= len(kchs[c-1]) and (pend or v == 1):
                    chap[c-1]['p'].append(v)
                    if pend == 's': chap[c-1]['s'].append(v)
                pend = None; continue
            if SEC.match(mk): pend = 's'; continue
            if mk == 'b': pend = pend or 'b'; continue
            if mk.startswith('q') and pend == 'b': pend = 'p'; continue
            if mk in PARA and pend != 's': pend = 'p'; continue
            if pend == 'b' and mk not in ('f','fr','ft','fq','x','xo','xt','r','m','pmo','pm','nb','li','li1','li2'): pass
    for ci, ch in enumerate(chap):
        if 1 not in ch['p']: ch['p'].insert(0, 1)
        ch['p'] = sorted(set(ch['p'])); ch['s'] = sorted(set(ch['s']) - {1})
        stats[0] += len(ch['p']); stats[1] += 1
    if len(kchs) != len(chap): mismatch.append(code)
    out_books.append([[ch['p'], ch['s']] for ch in chap])
json.dump({'source': 'Berean Standard Bible (public domain) — paragraph/section breaks mapped to 개역한글 verses',
           'format': 'books[b][c-1] = [paragraphStartVerses, sectionStartVerses]', 'books': out_books},
          open(out, 'w'), ensure_ascii=False, separators=(',', ':'))
print('paragraphs', stats[0], 'chapters', stats[1], 'avg/ch', round(stats[0]/stats[1], 1), 'mismatch', mismatch)
