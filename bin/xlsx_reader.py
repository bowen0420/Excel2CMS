"""Read local Excel worksheets into the shared batch format. Python 3 standard library."""
import json, sys, zipfile, re, posixpath
from xml.etree import ElementTree as ET
from pathlib import Path
def ns(name):
    return '{*}'+name
def children(node, name):
    return node.iterfind('.//'+ns(name)) if node is not None else []
def string(el):
    return ''.join(t.text or '' for t in children(el,'t'))
def col(ref):
    n=0
    for c in re.match('^[A-Z]+',ref).group(0):
        n=n*26+ord(c)-64
    if not 1<=n<=256:
        raise ValueError('工作表超过 256 列，请缩小范围')
    return n-1
def main():
    path=Path(sys.argv[1])
    if path.stat().st_size>24*1024**2: raise ValueError('请拆分到 24 MB 以内')
    with zipfile.ZipFile(path) as z:
        allfiles=z.infolist()
        if len(allfiles)>3000 or sum(x.file_size for x in allfiles)>90*1024**2 or len(set(z.namelist()))!=len(allfiles) or any(x.flag_bits&1 or x.file_size>24*1024**2 or x.filename.lower().endswith('vbaproject.bin') for x in allfiles):
            raise ValueError('压缩包超限、加密、含宏或重复条目')
        def xml(p):
            if p not in z.namelist():return None
            s=z.read(p).decode('utf-8-sig')
            if re.search(r'<!DOCTYPE|<!ENTITY',s,re.I):raise ValueError('拒绝外部 XML 声明')
            return ET.fromstring(s)
        def rels(p):
            base,name=posixpath.split(p)
            notes={}
            for r in children(xml(posixpath.join(base,'_rels',name+'.rels')),'Relationship'):
                target=r.get('Target','')
                external=r.get('TargetMode')=='External'
                if not external:target=posixpath.normpath(posixpath.join(base,target)).lstrip('/')
                notes[r.get('Id')]=(target,external,r.get('Type','').split('/')[-1])
            return notes
        wb=xml('xl/workbook.xml')
        if wb is None:raise ValueError('不是常规 XLSX 工作簿')
        props=wb.find(ns('workbookPr'))
        epoch=props is not None and props.get('date1904') in ('1','true')
        table=rels('xl/workbook.xml')
        ss=[string(e) for e in children(xml('xl/sharedStrings.xml'),'si')]
        count=0; sheets=[]
        for sh in children(wb,'sheet'):
            rid=next((v for a,v in sh.attrib.items() if a.endswith('}id')),None)
            if sh.get('state') in ('hidden','veryHidden') or rid not in table:continue
            p,external,typ=table[rid]
            if external or typ!='worksheet':continue
            tree=xml(p); rel=rels(p); links={}; notes={}; threaded=False
            for node in children(tree,'hyperlink'):
                id_=next((v for a,v in node.attrib.items() if a.endswith('}id')),None)
                if id_ in rel and rel[id_][1]:links[node.get('ref')]=rel[id_][0]
            for dest,ext,kind in rel.values():
                if not ext and kind=='comments':
                    for e in children(xml(dest),'comment'):notes[e.get('ref')]=string(e)
                if kind=='threadedComment' or kind=='threadedcomment':threaded=True
            rows=[]; lineMap={}
            for row in children(tree,'row'):
                line=int(row.get('r',len(rows)+1));cells=[];flags=[];comments=[];targets={}
                if row.get('hidden') in ('1','true'):flags.append('隐藏行')
                if threaded:flags.append('线程批注需回到 Excel 检查')
                for cell in row.findall(ns('c')):
                    count+=1
                    if count>280000:raise ValueError('超出 28 万个单元格，请拆分')
                    ref=cell.get('r','');k=col(ref) if ref else len(cells)
                    v=cell.findtext(ns('v'),'');kind=cell.get('t','n')
                    if cell.find(ns('f')) is not None:
                        flags.append(ref+' 为公式，请核对后转为值');v=''
                    elif kind=='s':v=ss[int(v)]
                    elif kind=='inlineStr':v=string(cell)
                    elif kind=='b':v='是' if v=='1' else '否'
                    elif kind=='e':flags.append(ref+' 单元格异常');v=''
                    elif kind=='n' and v:v=float(v)
                    if ref in links:targets[k]=links[ref]
                    if ref in notes:comments.append(ref+' '+notes[ref])
                    cells+=['']*(k+1-len(cells));cells[k]=v
                if any(str(x).strip() for x in cells) or comments or targets or any('公式' in s for s in flags):
                    r=dict(line=line,cells=cells,links=targets,flags=flags,notes=comments)
                    rows.append(r);lineMap[line]=r
                if len(rows)>20000:raise ValueError('单表限 2 万行')
            merged=0
            for elem in children(tree,'mergeCell'):
                m=re.fullmatch(r'([A-Z]+)(\d+):([A-Z]+)(\d+)',elem.get('ref',''))
                if m and m[1]==m[3]:
                    start,end=int(m[2]),int(m[4]);merged+=max(0,end-start)
                    if merged>100000:raise ValueError('合并区域过大')
                    for n in range(start+1,end+1):
                        if n in lineMap:lineMap[n]['inherited']={'merged':True}
            sheets.append(dict(name=sh.get('name'),epoch=epoch,rows=rows))
        sys.stdout.buffer.write(json.dumps(sheets,ensure_ascii=False,allow_nan=False).encode('utf-8'))
if __name__=='__main__':
    try: main()
    except Exception as e:
        print('读取 Excel 失败，请检查文件或另存为 UTF-8 CSV。',str(e)[:140],file=sys.stderr);sys.exit(2)

