"""Build the fictional workbook without Excel or third-party packages."""
from pathlib import Path
from xml.sax.saxutils import escape
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo
import csv
dest=Path(__file__).resolve().parents[1]/'examples'
head=['标题','录入场景','操作类型','目标模块','事项编号','原文链接','栏目名称','正文','附件','备注']
origin='https://library.example.org/'
def post(name,slug,channel,body='',files='',remark=''):
    page=name+'\n来源：星屿图书馆\n'+body+'\n相关阅读' if body else ''
    return [name,'文章','新增文章','图书馆资讯','',origin+slug,channel,page,files,remark]
def ref(name,key,slug):
    return [name,'文章','关联','服务指南',key,origin+slug,'办事指南','','','']
def event(name,slug,channel,location):
    return [name,'表单','新增','活动报名',slug,'',channel,'','',location]
rows=[head,
 post('春日阅读节活动安排','reading-festival','活动预告','各位读者：\n4 月 12 日至 20 日，星屿图书馆将在一楼中庭举办春日阅读节。活动免费开放，欢迎携书参加。\n星屿图书馆\n2027年4月1日\n附录：周末共读书目'),
 post('城市书房开放时间调整','hours','场馆公告','各位读者：\n自 4 月 8 日起，城市书房每日开放时间调整为 9:00 至 21:00，周一上午闭馆整理。\n星屿图书馆'),
 ref('城市书房自助借阅服务','SVC-007','hours'),
 event('亲子绘本共读工作坊','EV-014','少儿活动','请核对参与人数'),
 post('志愿者招募与服务指南','volunteers','志愿服务','各位读者：\n志愿服务岗位包括图书整理、读者引导与活动协助。请下载文末报名表。\n星屿图书馆','报名表.csv'),
 post('四月新书推荐 · 自然观察','books-april','好书推荐','这个春天，从认识身边的一棵树开始。自然主题新书已在二楼专题书架上架。\n欢迎在留言卡上写下你的观察。'),
 post('古籍修复体验课报名通知','workshop','活动预告'),
 ref('夜间自习区域使用说明','SVC-018','hours'),
 event('周末诗歌朗读会','EV-016','读者沙龙',''),
 post('流动图书车四月停靠点','bus','场馆公告','各位读者：\n每周三下午，流动图书车将依次停靠花园广场与河边驿站。\n以下无正文\n星屿图书馆'),
 post('借阅证线上续期指南','renew','办事指南','各位读者：\n请在读者中心打开借阅证，核对有效期后提交续期申请。'),
 event('旧书交换集市摊位登记','EV-020','读者沙龙','')]
forms=[['项目名称','录入场景','目标模块','操作类型','联系电话','联系人电话','地址','活动日期'],
       ['小小馆员','表单','活动报名','新增','000-0001','000-0002','儿童阅览室','2027-04-01'],
       ['自然笔记','表单','活动报名','新增','000-0003','000-0004','花园长廊','2027-04-08']]
samples={'采编清单':rows,'活动表单':forms}
for key,table in [('library',rows),('events',forms)]:
    with (dest/(key+'.csv')).open('w',newline='',encoding='utf-8-sig') as out:
        csv.writer(out).writerows(table)
(dest/'attachments'/'报名表.csv').write_text('报名编号,服务时段\nDEMO-01,周六上午\n',encoding='utf-8-sig')
(dest/'pages'/'S0005.txt').write_text(origin+'workshop\n古籍修复体验课报名通知\n各位读者：\n本期体验课将介绍古籍补纸与装订，欢迎到馆报名。\n相关阅读\n',encoding='utf8')
(dest/'article.txt').write_text('古籍修复体验课报名通知\n各位读者：\n本期体验课将介绍古籍补纸与装订，欢迎到馆报名。\n相关阅读\n',encoding='utf8')
main='http://schemas.openxmlformats.org/spreadsheetml/2006/main'
rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
pkg='http://schemas.openxmlformats.org/package/2006/relationships'
kind='application/vnd.openxmlformats-officedocument.spreadsheetml.'
def archive():
    with ZipFile(dest/'library.xlsx','w') as z:
        def add(name,content):
            entry=ZipInfo(name,(2026,1,1,0,0,0))
            entry.compress_type=ZIP_DEFLATED
            z.writestr(entry,'<?xml version="1.0" encoding="UTF-8"?>'+content)
        def rels(entries):
            return '<Relationships xmlns="'+pkg+'">'+''.join(f'<Relationship Id="rId{i}" Type="{rel}/{t}" Target="{u}"/>' for i,(t,u) in enumerate(entries,1))+'</Relationships>'
        parts=['<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>','<Default Extension="xml" ContentType="application/xml"/>',f'<Override PartName="/xl/workbook.xml" ContentType="{kind}sheet.main+xml"/>']
        add('_rels/.rels',rels([('officeDocument','xl/workbook.xml')]))
        sheets=[]
        for i,(title,table) in enumerate(samples.items(),1):
            parts.append(f'<Override PartName="/xl/worksheets/sheet{i}.xml" ContentType="{kind}worksheet+xml"/>')
            sheets.append(f'<sheet name="{title}" sheetId="{i}" r:id="rId{i}"/>')
            data=''
            for j,row in enumerate(table,1):
                cells=''.join(f'<c r="{chr(65+k)}{j}" t="inlineStr"><is><t xml:space="preserve">{escape(value)}</t></is></c>' for k,value in enumerate(row))
                data+=f'<row r="{j}">{cells}</row>'
            cols=''.join(f'<col min="{k}" max="{k}" width="{width}" customWidth="1"/>' for k,width in enumerate([36,16,18,20,16,46,20,50,22,20],1))
            add(f'xl/worksheets/sheet{i}.xml',f'<worksheet xmlns="{main}"><cols>{cols}</cols><sheetData>{data}</sheetData></worksheet>')
        add('xl/_rels/workbook.xml.rels',rels([('worksheet',f'worksheets/sheet{i}.xml') for i in (1,2)]))
        add('xl/workbook.xml',f'<workbook xmlns="{main}" xmlns:r="{rel}"><sheets>{"".join(sheets)}</sheets></workbook>')
        add('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+''.join(parts)+'</Types>')
archive()
