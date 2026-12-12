"""Build the static coffee comparison table from the two downloadable menus."""
from datetime import date
from html import escape
import json
from pathlib import Path
import re
import unicodedata

ROOT = Path(__file__).resolve().parents[1] / 'tools/coffee'
pickup = json.loads((ROOT / 'menu-data.json').read_text())
direct = json.loads((ROOT / 'compare/prices.json').read_text())
menus = {menu['id']: menu for menu in pickup['menus']}
sources = direct['sources']
cafes = {s['cafe']: s['cafeName'] for s in sources.values()}
dd = {(k, i['name'].lower()): i for k, m in menus.items() for i in m['items']}
prices = {(i['cafe'], i['menuName'].lower()): i for i in direct['items']}
keys = dd.keys() | prices.keys()
assert len(dd) == sum(len(m['items']) for m in menus.values())
assert len(prices) == len(direct['items'])


def plain(text):
    return unicodedata.normalize('NFKD', text).encode('ascii', 'ignore').decode().lower()


def display_name(name):
    # Normalize capitalization for display only.
    if name.isupper() or name.startswith('ICED '):
        name = name.title().replace("'S ", "'s ").replace('Gf ', 'GF ').replace('W/', 'w/')
        name = name.replace(' And ', ' and ').replace(' Oz', ' oz').replace(' ,', ',')
    name = re.sub('^HOT ', 'Hot ', name)
    name = name.replace('Banh Mi(', 'Banh Mi (')
    name = re.sub(r'(?<=\d)Oz\b', ' oz', name)
    name = name.replace('(1 LB)', '(1 lb)')
    return name[0].upper() + name[1:]


def attr(value):
    return '' if value is None else f'{value:g}'


def money(value, plus=False):
    return f"${value:.2f}" + ('+' if plus else '')


def price_cell(item, cafe, is_dd):
    if not item:
        return '<td class="price missing"><span title="Price unverified">—</span></td>'
    if is_dd:
        menu = menus[cafe]
        label = 'DoorDash pickup'
        link = menu['url']
        note = 'Pickup · ' + date.fromisoformat(menu['capturedDate']).strftime('%b %d')
        hint = 'DoorDash pickup at ' + menu['address']
        price = item['displayPrice']
    else:
        source = sources[item['sourceId']]
        label = 'Direct'
        link = item['sourceUrl']
        note = source['label']
        hint = source['basis'] + ' ' + source['dateLabel']
        price = money(item['directPrice'], item['startingPrice'])
    options = item.get('variants') or item.get('options') or []
    if options:
        assert options[0]['price'] == item['basePrice' if is_dd else 'directPrice']
    details = ''.join(
        f'<span>{escape(v.get("size") or v["name"])} <b>{money(v["price"])}</b></span>'
        for v in options
    )
    availability = ''
    if item.get('outOfStockAtCapture'):
        note += ' · Sold out when checked'
        availability = '<small class="sold-out" title="Sold out when checked">Sold out</small>'
    size = item.get('size', '')
    return (
        f'<td class="price" data-size="{escape(size)}">'
        f'<a href="{escape(link)}" target="_blank" rel="noopener" title="{escape(hint)}" '
        f'aria-label="{label} {escape(price)}, {escape(cafes[cafe])}">{price}</a>'
        f'{availability}<small class="price-source">{escape(note)}</small>'
        + (f'<small class="options">{details}</small>' if details else '')
        + '</td>'
    )


slugs = set()


def row(key):
    cafe, lower = key
    dash, shop = dd.get(key), prices.get(key)
    main = dash or shop
    name = dash['name'] if dash else shop['menuName']
    alternate = shop.get('directMenuName', '') if shop else ''
    alias = f' data-alias="{escape(alternate)}"' if alternate and alternate.lower() != lower else ''
    slug = re.sub('[^a-z0-9]+', '-', plain(f'{cafe}-{lower}')).strip('-')
    assert slug not in slugs, slug
    slugs.add(slug)
    dd_price = dash and dash['basePrice']
    shop_price = shop and shop['directPrice']
    channel = sources[shop['sourceId']]['channel'] if shop else ''
    dd_size, shop_size = (i.get('size', '') if i else '' for i in (dash, shop))
    size = dd_size or shop_size
    if dd_size and shop_size and dd_size != shop_size:
        size = 'Varies'
    elif size and dash and shop and not (dd_size and shop_size):
        size += ' DD' if dd_size else ' café'
    sizes = {v['size'] for i in (dash, shop) if i for v in i.get('variants', [])}
    if not size and sizes:
        size = f'{len(sizes)} sizes'
    count = f'<span class="more">+{len(sizes)-1}</span>' if len(sizes) > 1 and (dd_size or shop_size) else ''
    delta = None
    markup_attr = ''
    diff = "—"
    # A size match is a stricter filter than having two listed prices.
    if shop and shop['sizeMatched']:
        assert shop['sourceId'] != 'philz-storefront'
        assert dd_size and dd_size == shop_size and channel == 'online', key
        markup_attr = ' data-size-matched'
    if dash and shop:
        assert shop['doorDashPrice'] == dd_price, key
        direct_cents = round(shop_price * 100)
        difference_cents = round(dd_price * 100) - direct_cents
        delta = difference_cents / 100
        sign = '+' if delta > 0 else '−' if delta < 0 else ''
        amount = sign + money(abs(delta))
        diff = f'<span class="amount">{amount}</span>'
        if direct_cents > 0:
            # Sort by the full percentage, rounding only the visible label.
            markup = 100 * difference_cents / direct_cents
            markup_attr += f' data-markup="{markup}"'
            percent = f'{sign}{abs(markup):.1f}%'
            hint = f'DoorDash pickup vs. direct for {dd_size}.'
            if not shop['sizeMatched']:
                percent += '<sup aria-hidden="true">*</sup><span class="sr-only"> estimated</span>'
                hint = 'Estimated from the listed prices. Matching sizes could not be verified.'
                if shop['sourceId'] == 'philz-storefront':
                    hint = 'Both menus use DoorDash. This compares online prices only.'
            diff = (f'<span class="markup" title="{escape(hint)}">'
                    f'{diff} <span class="delta">{percent}</span></span>')
    return (
        f'<tr data-cafe="{cafe}" data-kind="{main["kind"]}" data-source="{channel}" '
        f'data-name="{escape(name)}"{alias} data-category="{escape(main["category"])}" data-item="{slug}" '
        f'data-dd="{attr(dd_price)}" data-direct="{attr(shop_price)}" data-diff="{attr(delta)}"{markup_attr}>'
        f'<th scope="row"><a class="item-link" href="?item={slug}" aria-expanded="false">{escape(display_name(name))}</a></th>'
        f'<td class="cafe-col"><span class="cafe"><svg aria-hidden="true"><use href="#mark-{cafe}"/></svg>{escape(cafes[cafe])}</span></td>'
        f'<td class="size-col">{escape(size) or "—"}{count}</td>'
        + price_cell(dash, cafe, True) + price_cell(shop, cafe, False)
        + f'<td class="price difference">{diff}</td>'
        '<td class="expander"><svg class="icon" aria-hidden="true"><use href="#chevron"/></svg></td></tr>'
    )


rows = '\n'.join(row(key) for key in sorted(keys, key=lambda k: (plain(k[1]), k[0])))
page = (ROOT / 'index.html').read_text()
before, table = page.split('<tbody>')
_, after = table.split('</tbody>')
page = before + '<tbody>\n' + rows + '\n</tbody>' + after
page = re.sub(r'\d+ items · \d+ with both prices',
              f'{len(keys)} items · {len(dd.keys() & prices.keys())} with both prices', page)
updated = date.fromisoformat(max(pickup['capturedDate'], direct['capturedDate']))
page = re.sub(r'<time datetime=".*?</time>', f'<time datetime="{updated}">{updated:%b %d, %Y}</time>', page)
(ROOT / 'index.html').write_text(page)
print(f'Built {len(keys)} items with {len(dd)} DoorDash and {len(prices)} direct prices.')
