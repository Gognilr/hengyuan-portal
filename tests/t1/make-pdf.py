"""Create a synthetic two-page source document and expected UTF-8 text, never production data."""
import sys
from pathlib import Path
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
out = Path(sys.argv[1])
pdfmetrics.registerFont(TTFont('Spec', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'))
c = Canvas(str(out/'source.pdf'), invariant=1)
lines = []
for index in range(70):
    if index == 35: c.showPage()
    c.setFont('Spec', 10)
    line = f'R{index+1:02}   ≥5 μm   −{index+1} ℃   ±0.01 %'
    c.drawString(50, 780 - (index%35)*20, line)
    lines.append(' '.join(line.split()))
c.save()
(out/'expected.txt').write_text('\n'.join(lines)+'\n', encoding='utf8')
