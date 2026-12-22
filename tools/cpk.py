"""Read files out of a CRI .cpk pack (TOC parsing, CRILAYLA unpacking)."""
import struct


def _unmask(b):
    m, out = 0x655F, bytearray(b)
    for i in range(len(out)):
        out[i] ^= m & 0xFF
        m = (m * 0x4115) & 0xFFFFFFFF
    return bytes(out)


def _table(b, o):
    if b[o:o + 4] != b'@UTF':
        n = struct.unpack('>I', _unmask(b[o:o + 8])[4:])[0]
        b, o = _unmask(b[o:o + 8 + n]), 0
    assert b[o:o + 4] == b'@UTF', b[o:o + 4]
    base = o + 8
    _, rows, strings, data, _, fields, row_size, count = struct.unpack('>HHIIIHHI', b[o + 8:o + 32])
    formats = dict(enumerate(('>B', '>b', '>H', '>h', '>I', '>i', '>Q', '>q', '>f')))

    def text(off):
        start = base + strings + off
        return b[start:b.index(b'\0', start)].decode('utf8', 'replace')

    def value(kind, p):
        if kind in formats:
            n = struct.calcsize(formats[kind])
            return struct.unpack(formats[kind], b[p:p + n])[0], n
        if kind == 0xA:
            return text(struct.unpack('>I', b[p:p + 4])[0]), 4
        if kind == 0xB:
            a, n = struct.unpack('>II', b[p:p + 8])
            return b[base + data + a:base + data + a + n], 8
        raise ValueError(kind)

    columns, p = [], o + 32
    for _ in range(fields):
        flags, name = b[p], struct.unpack('>I', b[p + 1:p + 5])[0]
        p += 5
        constant = None
        if flags & 0xF0 == 0x30:
            constant, n = value(flags & 0xF, p)
            p += n
        columns.append((text(name), flags & 0xF0, flags & 0xF, constant))
    out = []
    for r in range(count):
        q, row = base + rows + r * row_size, {}
        for name, storage, kind, constant in columns:
            if storage == 0x50:
                row[name], n = value(kind, q)
                q += n
            elif storage == 0x30:
                row[name] = constant
        out.append(row)
    return out


def _unpack(d):
    size, header = struct.unpack('<II', d[8:16])
    res = bytearray(size + 0x100)
    res[:0x100] = d[header + 0x10:header + 0x110]
    ip, pool, left, n, end = len(d) - 0x100 - 1, 0, 0, 0, 0x100 + size - 1

    def bits(k):
        nonlocal ip, pool, left
        v = 0
        while k:
            if not left:
                pool, left, ip = d[ip], 8, ip - 1
            t = min(left, k)
            v = (v << t) | ((pool >> (left - t)) & ((1 << t) - 1))
            left -= t
            k -= t
        return v

    while n < size:
        if not bits(1):
            res[end - n] = bits(8)
            n += 1
            continue
        src, length = end - n + bits(13) + 3, 3
        for width in (2, 3, 5, 8):
            x = bits(width)
            length += x
            if x != (1 << width) - 1:
                break
        else:
            while x == 255:
                x = bits(8)
                length += x
        for i in range(length):
            res[end - n] = res[src - i]
            n += 1
    return bytes(res)


def files(path):
    """Yield (name, load) for every file in the pack; load() reads and returns its bytes."""
    with open(path, 'rb') as f:
        def table(offset):
            f.seek(offset)
            size = struct.unpack('<Q', f.read(16)[8:])[0]
            return _table(f.read(size), 0)

        head = table(0)[0]
        toc = head['TocOffset']
        start = min(toc, head.get('ContentOffset', toc))
        rows = table(toc)

    def loader(offset, size):
        def load():
            with open(path, 'rb') as f:
                f.seek(offset)
                d = f.read(size)
            return _unpack(d) if d[:8] == b'CRILAYLA' else d
        return load

    for r in rows:
        folder = r['DirName'] + '/' if r.get('DirName') else ''
        yield folder + r['FileName'], loader(r['FileOffset'] + start, r['FileSize'])
