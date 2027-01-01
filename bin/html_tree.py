"""Read an offline HTML snapshot from stdin. Never resolve URLs or execute page code."""
import json
import sys
from html.parser import HTMLParser


class Tree(HTMLParser):
    VOID = set('area base br col embed hr img input link meta param source track wbr'.split())
    ATTR = set('id class role lang itemprop hidden aria-hidden style rel property content href '
               'alt download type contenteditable'.split())

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.nodes = [{'nodeType': 11, 'childNodes': []}]
        self.count = 0

    def append(self, obj):
        self.count += 1
        if self.count > 50000 or len(self.nodes) > 100:
            raise ValueError('网页结构超限')
        self.nodes[-1]['childNodes'].append(obj)

    def handle_starttag(self, tag, attrs):
        if tag == 'input' and (dict(attrs).get('type') or '').lower() == 'password':
            raise ValueError('登录页面')
        if tag in ('p', 'li', 'tr', 'td', 'th') and self.nodes[-1].get('localName') == tag:
            self.nodes.pop()
        selected = {}
        for key, value in attrs:
            if key in self.ATTR:
                selected.setdefault(key, value or '')
        node = dict(nodeType=1, localName=tag, attrs=selected, childNodes=[])
        self.append(node)
        if tag not in self.VOID:
            self.nodes.append(node)

    def handle_endtag(self, tag):
        for i in range(len(self.nodes)-1, 0, -1):
            if self.nodes[i]['localName'] == tag:
                del self.nodes[i:]
                break

    def handle_data(self, data):
        if data and self.nodes[-1].get('localName') not in ('script', 'style'):
            self.append(dict(nodeType=3, nodeValue=data))


if __name__ == '__main__':
    try:
        tree = Tree()
        tree.feed(sys.stdin.buffer.read().decode('utf-8-sig'))
        tree.close()
        print(json.dumps(tree.nodes[0], ensure_ascii=True, separators=(',', ':')))
    except (ValueError, AssertionError, RecursionError):
        sys.exit(1)
