"""Excel2CMS tools. No web access, uploads, or CMS actions."""
import sys, json, html, argparse, re
from pathlib import Path
from urllib.parse import urlsplit, parse_qsl

def must(ok, msg):
    if not ok:
        raise ValueError(msg)

def string(x):
    return isinstance(x, str) and bool(x.strip())

def public_url(s):
    if not string(s) or re.search(r'[\s\\<>"\x00-\x1f]',s):
        return False
    u=urlsplit(s)
    blocked=r'token|session|cookie|signature|credential|passwor|secret|auth|api.?key|pagekey'
    return (u.scheme=='https' and bool(u.hostname) and u.username is None and u.password is None
            and not any(re.search(blocked,k,re.I) for k,v in parse_qsl(u.query,keep_blank_values=True)))

def load(path):
    p=Path(path)
    must(p.is_file() and not p.is_symlink() and p.stat().st_size<=8000000,'请使用 8 MB 内的普通本地 JSON')
    a=json.loads(p.read_text(encoding='utf-8-sig'))
    must(isinstance(a,dict),'快照须为对象')
    for k in ('unit','channel','title'):
        must(string(a.get(k)),k+' 不能为空')
    must(isinstance(a.get('serial'),str),'无文号时 serial 填空字符串')
    for k in ('paragraphs','images','tables','links','files'):
        must(isinstance(a.get(k),list),k+' 缺失或待核')
    must(a['paragraphs'] and all(string(x) for x in a['paragraphs']),'正文缺失或存在非文字段落')
    must(all(string(v) for v in a['images']),'图片标识待核')
    for t in a['tables']:
        must(isinstance(t,list) and t and all(isinstance(r,list) and r and all(isinstance(c,str) for c in r) for r in t),'表格单元格待核')
    for k in ('links','files'):
        for f in a[k]:
            must(isinstance(f,dict) and string(f.get('name')) and public_url(f.get('url')),k+' 的名称或公开 HTTPS 地址无效')
    return a

def render(a):
    must(not any(a.get(k) for k in ('images','tables','links','rich')),'含图片、表格、正文链接或特殊格式，须单独保留并核对')
    must(not any(x.strip()==a['title'].strip() or (a['serial'] and x.strip()==a['serial'].strip()) for x in a['paragraphs']),'正文重复包含标题或文号')
    meta=a.get('style',['normal']*len(a['paragraphs']))
    styles={'normal':'text-indent:0','indent':'text-indent:2em','right':'text-indent:0;text-align:right','center':'text-indent:0;text-align:center'}
    must(isinstance(meta,list) and len(meta)==len(a['paragraphs']) and all(isinstance(x,str) and x in styles for x in meta),'逐段样式数量或类型不正确')
    esc=html.escape
    rows=[]
    if a['serial']:
        rows.append('<p style="text-align:center;text-indent:0">'+esc(a['serial'])+'</p>')
    for style,line in zip(meta,a['paragraphs']):
        rows.append('<p style="'+styles[style]+'">'+esc(line).replace('\n','<br>')+'</p>')
    seen=set()
    for i,file in enumerate(a['files'],1):
        u=file['url']
        must(u not in seen and u not in ''.join(a['paragraphs']),'附件重复，需复核')
        seen.add(u)
        label='附件'+(str(i) if len(a['files'])>1 else '')
        css='text-align:left;text-indent:0;'
        if i==1:
            css+='margin-top:24px;padding-top:12px;border-top:1px solid #ddd;'
        rows.append('<p style="'+css+'"><strong>'+label+'</strong>　<a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer" style="color:#165a9c;text-decoration:underline">'+esc(file['name'])+'</a></p>')
    return '\n'.join(rows)

def compare(a,b):
    delta=[k for k in ('title','serial','images','tables','unit','channel') if a[k]!=b[k]]
    for k in ('links','files'):
        if [(v['name'],v['url']) for v in a[k]]!=[(v['name'],v['url']) for v in b[k]]:
            delta.append(k)
    if any(f.get('position')!='end' or f.get('opened') is not True for f in b['files']):
        delta.append('附件未置于全文之后或尚未核实可打开')
    if len({f['url'] for f in b['files']})!=len(b['files']):
        delta.append('附件重复')
    x,y=a['paragraphs'],b['paragraphs']
    if x!=y:
        delta.append('paragraphs')
    diff=[n+1 for n in range(max(len(x),len(y))) if n>=len(x) or n>=len(y) or x[n]!=y[n]]
    return {'段数':len(y),'字符数':sum(map(len,y)),'差异段落':diff,'差异或待核':delta}

def main():
    parser=argparse.ArgumentParser(description='离线排版与核对，不连接后台')
    cmds=parser.add_subparsers(dest='cmd',required=True)
    render_cmd=cmds.add_parser('render')
    render_cmd.add_argument('source')
    render_cmd.add_argument('out')
    check_cmd=cmds.add_parser('check')
    check_cmd.add_argument('paths',nargs='+')
    a=parser.parse_args()
    if a.cmd=='render':
        body=render(load(a.source))
        must(Path(a.out).suffix=='.html','输出须为新的 .html 文件')
        with open(a.out,'x',encoding='utf8') as fp:
            fp.write(body)
        print('已生成编辑器正文片段，尚未录入或发布。')
        return 0
    paths=[Path(p).resolve() for p in a.paths]
    must(len(paths) in (2,3) and len(set(paths))==len(paths),'请指定不同的原文、预览和可选的正式页快照')
    pages=list(map(load,paths))
    out={'原文与预览':compare(pages[0],pages[1])}
    if len(pages)==3:
        out['原文与正式页']=compare(pages[0],pages[2])
        out['预览与正式页']=compare(pages[1],pages[2])
    print(json.dumps(out,ensure_ascii=False,indent=2))
    return 2 if any(r['差异或待核'] for r in out.values()) else 0

if __name__=='__main__':
    try:
        sys.exit(main())
    except (ValueError,OSError) as exc:
        print('检查停止，'+str(exc),file=sys.stderr)
        sys.exit(1)
