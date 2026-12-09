import re, pathlib, sys
src = pathlib.Path(__file__).parent
body = (src/'body.html').read_text()
logo = (src/'logo.svg').read_text()
logo = logo.replace('fill="#1F3A2E"', 'fill="#0c0b09"', 1)
logo = re.sub(r'<svg ', '<svg role="img" aria-label="Ginger Gold logo" ', logo, count=1)
def make(preview):
    return body.replace('{{LOGO}}', logo).replace('{{PREVIEW}}', 'true' if preview else 'false')
site = '<!doctype html>\n<html lang="nl">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n'
b = make(False)
head_end = b.index('<main')
site += b[:head_end] + '</head>\n<body>\n' + b[head_end:] + '\n</body>\n</html>\n'
pathlib.Path(sys.argv[1]).write_text(site)
pathlib.Path(sys.argv[2]).write_text(make(True))
